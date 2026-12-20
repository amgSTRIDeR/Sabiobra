import { useRef, useState } from 'react';
import type { LibraryFile } from '@sabiobra/contracts';
import {
  applyTidy,
  extractFacts,
  type ProposedFact,
  type TidyChange,
  type TidyKind,
  tidyBackground,
} from '@sabiobra/text-writer';
import { MAX_PDF_BYTES, readPdfText } from '@sabiobra/documents';
import { browserPdfJs } from '@sabiobra/documents/browser';
import { factsFromText, factsToAdd, textFromFacts, textFromMarkdown } from '@/utils/fact-list';
import { loadFormCard } from '@/utils/form-card';
import { libraryFileText } from '@/utils/library-text';
import { MAX_SITE_PAGES, readSitePage, type SitePage, SiteReadError, siteAddress } from '@/utils/site-pages';
import { type GithubProfile, GithubReadError, githubLogin, githubText, readGithub } from '@/utils/github-profile';
import { addLink, addStoredLink, captureText, linkLabel } from '@/utils/profile-links';
import { PageReadError, readActivePage } from '../read-page';
import type { DocumentLibraryState } from './use-document-library';
import { type BackgroundModel, failureText, useBackgroundModel } from './use-background-model';

/** A text file larger than this is surely not a list of facts. */
const MAX_FILE_BYTES = 200_000;

const KIND_LABEL: Record<TidyKind, string> = { merge: 'Merge', shorten: 'Shorten', split: 'Split' };

type Tool =
  | { name: 'none' }
  /** Pasted or loaded text, shown before it is added. */
  | { name: 'text'; text: string }
  | { name: 'library' }
  /** A link to read: a GitHub profile, or a site. `allowed`: the sites allowed before, null while loading. */
  | { name: 'link'; input: string; problem: string | null; allowed: string[] | null }
  /** A site's first page read, its sections offered; `ticked` holds the pages to read, the first one included. */
  | { name: 'site'; home: URL; page: SitePage; ticked: string[]; release: () => void }
  | { name: 'running'; what: string; controller: AbortController }
  | { name: 'failed'; message: string }
  /** Facts the model read from a file or a pasted text (`source` names it), each ticked or not. */
  | {
      name: 'proposed';
      source: string;
      facts: ProposedFact[];
      ticked: boolean[];
      /** The page each fact came from, when they came from several. */
      from?: string[];
      /** Pages read without text, such as ones drawn by a script. */
      skipped?: string[];
      /** The page's address when it is not among the profile's links yet; null otherwise. */
      link: string | null;
      keepLink: boolean;
    }
  /** Changes the model proposed for Background as it was asked about, each accepted or not. */
  | { name: 'tidy'; asked: string; changes: TidyChange[]; accepted: boolean[] };

/** A change that drops or brings a number or a name changes a fact: the user must choose it. */
const changesFact = (change: TidyChange) => change.lost.length > 0 || change.added.length > 0;

const factsOf = (text: string) => factsFromText(text).filter((fact) => fact.trim() !== '');

/**
 * Background's tools above its list (canvas page "Workspace"): add facts from a text, a .txt or .md
 * file, or a library file the model reads; tidy up with the model. Nothing changes Background until
 * the user adds or applies what is shown, and code leaves out what Background already says.
 */
export function BackgroundTools(props: {
  value: string;
  maxLength: number;
  onChange: (value: string) => void;
  library: DocumentLibraryState;
}) {
  const { value, maxLength, onChange, library } = props;
  const model = useBackgroundModel();
  const [tool, setTool] = useState<Tool>({ name: 'none' });
  const file = useRef<HTMLInputElement>(null);
  const kept = factsOf(value);
  const busy = tool.name === 'running';

  const load = async (picked: File) => {
    // A PDF goes to the model: its text by lines in any layout, without the CV import's checks.
    if (picked.type === 'application/pdf' || /\.pdf$/i.test(picked.name)) {
      if (model === undefined || 'missing' in model) {
        setTool({
          name: 'failed',
          message: `The model reads a PDF. ${model === undefined ? 'The settings are still loading.' : model.missing}`,
        });
        return;
      }
      if (picked.size > MAX_PDF_BYTES) {
        setTool({ name: 'failed', message: `${picked.name} is too large: at most 5 MB.` });
        return;
      }
      const read = await readPdfText(new Uint8Array(await picked.arrayBuffer()), browserPdfJs);
      if (!read.ok) setTool({ name: 'failed', message: `${picked.name}: ${read.reason}` });
      else void readFacts(picked.name, read.text);
      return;
    }
    if (picked.size > MAX_FILE_BYTES) {
      setTool({ name: 'failed', message: `${picked.name} is too large for a list of facts.` });
      return;
    }
    const content = await picked.text();
    setTool({ name: 'text', text: /\.(md|markdown)$/i.test(picked.name) ? textFromMarkdown(content) : content });
  };

  const run = async (what: string, work: (ready: BackgroundModel, signal: AbortSignal) => Promise<Tool>) => {
    if (model === undefined || 'missing' in model) return;
    const controller = new AbortController();
    setTool({ name: 'running', what, controller });
    try {
      await model.checkAccess();
      setTool(await work(model, controller.signal));
    } catch (error) {
      const message = failureText(error);
      setTool(message === null ? { name: 'none' } : { name: 'failed', message });
    }
  };

  /** The model proposes facts from a document; `source` names it, `url` is where it was read. */
  const propose = async (
    ready: BackgroundModel,
    signal: AbortSignal,
    source: string,
    document: string,
    url?: string,
    read?: ProposedFact[],
  ) => {
    const facts = read ?? (await extractFacts(ready.generate, { document, aboutMe: value }, ready.model, signal));
    // Code ticks only what is new and what the document holds; the rest waits for the user.
    const ticked = facts.map((fact) => fact.unsupported.length === 0 && factsToAdd(kept, fact.text).add.length > 0);
    const card = url === undefined ? null : await loadFormCard(browser.storage.local);
    const link = url !== undefined && card?.status === 'loaded' && addLink(card.card.links, url) !== card.card.links ? url : null;
    return { name: 'proposed', source, facts, ticked, link, keepLink: link !== null } as const;
  };

  const readFacts = (source: string, document: string) =>
    run(`Reading facts from ${source}…`, (ready, signal) => propose(ready, signal, source, document));

  const readLink = (input: string) => {
    const login = githubLogin(input);
    if (login === null) return readSite(input);
    return run(`Reading GitHub profile ${login}…`, async (ready, signal): Promise<Tool> => {
      let profile: GithubProfile;
      try {
        profile = await readGithub(login, fetch, signal);
      } catch (error) {
        if (!(error instanceof GithubReadError)) throw error;
        return { name: 'failed', message: error.message };
      }
      return propose(ready, signal, `GitHub ${login}`, githubText(profile), profile.user.html_url);
    });
  };

  /**
   * A site: access to its exact origin is asked for in the click (Chrome needs the gesture), the first
   * page read, its sections offered. Access the user had not given before is removed when done.
   */
  const readSite = (input: string) => {
    if (tool.name !== 'link' || tool.allowed === null) return;
    const home = siteAddress(input);
    if (home === null) {
      setTool({ ...tool, input, problem: 'Enter a GitHub profile or an https site, such as your-name.art.' });
      return;
    }
    // With and without "www.": many sites send one to the other.
    const host = home.hostname.replace(/^www\./, '');
    const origins = [`https://${host}/*`, `https://www.${host}/*`];
    const given = origins.filter((origin) => !tool.allowed?.includes(origin));
    const release = () => {
      if (given.length > 0) void browser.permissions.remove({ origins: given });
    };
    const asked = browser.permissions.request({ origins });
    // Kept while the sections are offered; released on any other end, a failed model check included.
    let offered = false;
    return run(`Reading ${home.host}…`, async (_ready, signal): Promise<Tool> => {
      if (!(await asked)) return { name: 'failed', message: `Sabiobra needs access to ${home.host} to read it.` };
      try {
        const page = await readSitePage(home, fetch, signal);
        if (page.text === '' && page.sections.length === 0) return { name: 'failed', message: NO_SITE_TEXT(home.host) };
        offered = true;
        return { name: 'site', home, page, ticked: page.text === '' ? [] : [home.href], release };
      } catch (error) {
        if (!(error instanceof SiteReadError)) throw error;
        return { name: 'failed', message: error.message };
      }
    }).finally(() => {
      if (!offered) release();
    });
  };

  /** Reads the ticked pages of a site, the model proposing facts from each page with text. */
  const readSitePages = (site: Extract<Tool, { name: 'site' }>) =>
    run(
      `Reading ${site.ticked.length} ${site.ticked.length === 1 ? 'page' : 'pages'} of ${site.home.host}…`,
      async (ready, signal) => {
        try {
          const facts: ProposedFact[] = [];
          const from: string[] = [];
          const skipped: string[] = [];
          for (const url of site.ticked) {
            let page: SitePage;
            try {
              page = url === site.home.href ? site.page : await readSitePage(new URL(url), fetch, signal);
            } catch (error) {
              if (!(error instanceof SiteReadError)) throw error;
              skipped.push(`${url} (${error.message})`);
              continue;
            }
            if (page.text === '') {
              skipped.push(url);
              continue;
            }
            const document = `${page.title}\n${url}\n\n${page.text}`;
            for (const fact of await extractFacts(ready.generate, { document, aboutMe: value }, ready.model, signal)) {
              if (facts.some((each) => each.text === fact.text)) continue;
              facts.push(fact);
              from.push(page.title || new URL(url).pathname);
            }
          }
          const proposed = await propose(ready, signal, site.home.host, '', site.home.href, facts);
          return { ...proposed, from, skipped };
        } finally {
          site.release();
        }
      },
    );

  /** The open tab, read as a skill reads it: also a page behind a login, with the access the tab has. */
  const readThisPage = () =>
    run('Reading facts from this page…', async (ready, signal): Promise<Tool> => {
      let page: Awaited<ReturnType<typeof readActivePage>>;
      try {
        page = await readActivePage('page');
      } catch (error) {
        if (!(error instanceof PageReadError)) throw error;
        return { name: 'failed', message: error.message };
      }
      const { capture } = page;
      if (capture.blocks.length === 0) return { name: 'failed', message: 'This page has no text to read.' };
      return propose(ready, signal, capture.title || 'this page', captureText(capture), capture.url);
    });

  const readFile = (picked: LibraryFile) => readFacts(picked.fileName, libraryFileText(picked));

  const tidy = () =>
    run(`Tidying up ${kept.length} facts…`, async (ready, signal) => {
      const changes = await tidyBackground(ready.generate, value, ready.model, signal);
      return { name: 'tidy', asked: value, changes, accepted: changes.map((change) => !changesFact(change)) };
    });

  const noModel = model === undefined ? 'Reading the settings…' : 'missing' in model ? model.missing : null;
  const files = library.status === 'loaded' ? library.library.files : [];

  return (
    <div className="background-tools">
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => setTool({ name: 'text', text: '' })}>
          Add from text
        </button>
        <button
          type="button"
          disabled={busy}
          title="A .txt or .md file adds its lines; the model reads a PDF and proposes facts, you pick which."
          onClick={() => file.current?.click()}
        >
          Add from file
        </button>
        <button
          type="button"
          disabled={busy || noModel !== null}
          title={noModel ?? 'The model reads a file of your library and proposes facts; you pick which to add.'}
          onClick={() => setTool({ name: 'library' })}
        >
          From library
        </button>
        <button
          type="button"
          disabled={busy || noModel !== null}
          title={
            noModel ??
            'The model reads the open tab, also a page you are signed in to, such as LinkedIn, and proposes facts; you pick which to add.'
          }
          onClick={() => void readThisPage()}
        >
          From this page
        </button>
        <button
          type="button"
          disabled={busy || noModel !== null}
          title={
            noModel ??
            'A public GitHub profile, or a site and the sections you tick, read by code; the model proposes facts, you pick which to add.'
          }
          onClick={() => {
            setTool({ name: 'link', input: '', problem: null, allowed: null });
            void browser.permissions
              .getAll()
              .then(({ origins = [] }) =>
                setTool((current) => (current.name === 'link' ? { ...current, allowed: origins } : current)),
              );
          }}
        >
          From a link
        </button>
        <button
          type="button"
          disabled={busy || noModel !== null || kept.length < 2}
          title={
            noModel ??
            (kept.length < 2
              ? 'Add a few facts first.'
              : 'The model proposes merges, shorter wording and splits; you accept each.')
          }
          onClick={() => void tidy()}
        >
          Tidy up
        </button>
        <input
          ref={file}
          type="file"
          hidden
          accept="text/plain,.txt,text/markdown,.md,.markdown,application/pdf,.pdf"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            event.target.value = '';
            if (picked) {
              void load(picked).catch(() => setTool({ name: 'failed', message: `${picked.name} could not be read.` }));
            }
          }}
        />
      </div>

      {tool.name === 'text' && (
        <AddText
          text={tool.text}
          kept={kept}
          maxLength={maxLength}
          onText={(text) => setTool({ name: 'text', text })}
          readBlocked={noModel}
          onRead={(text) => void readFacts('the pasted text', text)}
          onAdd={(next) => {
            onChange(next);
            setTool({ name: 'none' });
          }}
          onCancel={() => setTool({ name: 'none' })}
        />
      )}

      {tool.name === 'library' && (
        <div className="tool-box">
          <p className="tool-title">Read facts from a library file</p>
          {files.length === 0 ? (
            <p className="legend-hint">Your library is empty: add a CV or notes in Library.</p>
          ) : (
            <div className="actions">
              {files.map((each) => (
                <button key={each.id} type="button" onClick={() => void readFile(each)}>
                  {each.fileName}
                </button>
              ))}
            </div>
          )}
          <small>The file's text goes to the model; you pick which facts to add.</small>
          <div className="actions">
            <button type="button" className="quiet" onClick={() => setTool({ name: 'none' })}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {tool.name === 'link' && (
        <form
          className="tool-box"
          onSubmit={(event) => {
            event.preventDefault();
            void readLink(tool.input);
          }}
        >
          <label className="tool-title" htmlFor="background-link">
            Read facts from a link
          </label>
          <input
            id="background-link"
            type="text"
            value={tool.input}
            placeholder="github.com/your-name or your-name.art"
            onChange={(event) => setTool({ ...tool, input: event.target.value, problem: null })}
          />
          {tool.problem !== null && <small role="alert">{tool.problem}</small>}
          <small>
            A GitHub profile is read without signing in. For a site, Chrome asks for access to it; you then tick its sections, and
            access you had not given before is removed when done. For a page you sign in to, such as LinkedIn, open it and use
            "From this page".
          </small>
          <div className="actions">
            <button type="submit" className="primary" disabled={tool.input.trim() === '' || tool.allowed === null}>
              Read
            </button>
            <button type="button" className="quiet" onClick={() => setTool({ name: 'none' })}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {tool.name === 'site' && (
        <SiteSections
          site={tool}
          onTick={(ticked) => setTool({ ...tool, ticked })}
          onRead={() => void readSitePages(tool)}
          onCancel={() => {
            tool.release();
            setTool({ name: 'none' });
          }}
        />
      )}

      {tool.name === 'running' && (
        <p role="status" className="tool-status">
          {tool.what}{' '}
          <button type="button" className="link" onClick={() => tool.controller.abort()}>
            Cancel
          </button>
        </p>
      )}

      {tool.name === 'failed' && (
        <p role="alert">
          {tool.message}{' '}
          <button type="button" className="link" onClick={() => setTool({ name: 'none' })}>
            Close
          </button>
        </p>
      )}

      {tool.name === 'proposed' && (
        <ProposedFacts
          tool={tool}
          kept={kept}
          maxLength={maxLength}
          onTick={(index, tick) =>
            setTool({ ...tool, ticked: tool.ticked.map((each, position) => (position === index ? tick : each)) })
          }
          onKeepLink={(keepLink) => setTool({ ...tool, keepLink })}
          onAdd={(next) => {
            onChange(next);
            setTool({ name: 'none' });
            if (tool.link !== null && tool.keepLink) {
              addStoredLink(browser.storage.local, tool.link).catch((error: unknown) =>
                setTool({ name: 'failed', message: error instanceof Error ? error.message : 'The link was not saved.' }),
              );
            }
          }}
          onCancel={() => setTool({ name: 'none' })}
        />
      )}

      {tool.name === 'tidy' && (
        <TidyReview
          tool={tool}
          current={value}
          onToggle={(index, accept) =>
            setTool({ ...tool, accepted: tool.accepted.map((each, position) => (position === index ? accept : each)) })
          }
          onApply={(next) => {
            onChange(next);
            setTool({ name: 'none' });
          }}
          onCancel={() => setTool({ name: 'none' })}
        />
      )}
    </div>
  );
}

/** What adding some facts says and gives: the new text, or why it cannot be added. */
function addition(kept: string[], text: string, maxLength: number) {
  const { add, known } = factsToAdd(kept, text);
  const next = textFromFacts([...kept, ...add]);
  return { add, known, next, over: next.length - maxLength };
}

function AddText(props: {
  text: string;
  kept: string[];
  maxLength: number;
  onText: (text: string) => void;
  /** Why the model cannot read the text now; null when it can. */
  readBlocked: string | null;
  /** The model reads the text, a bio or a profile page, and proposes facts. */
  onRead: (text: string) => void;
  onAdd: (next: string) => void;
  onCancel: () => void;
}) {
  const { text, kept, maxLength, onText, readBlocked, onRead, onAdd, onCancel } = props;
  const { add, known, next, over } = addition(kept, text, maxLength);
  return (
    <div className="tool-box">
      <label className="tool-title" htmlFor="add-facts-text">
        Facts to add, a line each
      </label>
      <textarea
        id="add-facts-text"
        className="auto-grow"
        value={text}
        onChange={(event) => onText(event.target.value)}
        placeholder={'Scrum Master certified (PSM I)\nBuilt a test platform used by 40 engineers'}
      />
      <small role="status">
        {add.length === 0 ? 'Nothing new to add yet.' : `Adds ${add.length} ${add.length === 1 ? 'fact' : 'facts'}.`}
        {known > 0 && ` ${known} already in your background ${known === 1 ? 'is' : 'are'} left out.`}
        {over > 0 && ` That is ${over} characters over the ${maxLength.toLocaleString('en')} limit: shorten the text.`}
      </small>
      <div className="actions">
        <button type="button" className="primary" disabled={add.length === 0 || over > 0} onClick={() => onAdd(next)}>
          {add.length > 1 ? `Add ${add.length} facts` : 'Add'}
        </button>
        <button
          type="button"
          disabled={readBlocked !== null || text.trim() === ''}
          title={readBlocked ?? 'For prose, such as a bio: the model proposes facts, you pick which to add.'}
          onClick={() => onRead(text)}
        >
          Read with the model
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function ProposedFacts(props: {
  tool: Extract<Tool, { name: 'proposed' }>;
  kept: string[];
  maxLength: number;
  onTick: (index: number, tick: boolean) => void;
  onKeepLink: (keep: boolean) => void;
  onAdd: (next: string) => void;
  onCancel: () => void;
}) {
  const { tool, kept, maxLength, onTick, onKeepLink, onAdd, onCancel } = props;
  const chosen = tool.facts.filter((_, index) => tool.ticked[index]).map((fact) => fact.text);
  const { add, known, next, over } = addition(kept, chosen.join('\n'), maxLength);
  return (
    <section className="tool-box" aria-label={`Facts from ${tool.source}`}>
      <p className="tool-title">
        {tool.facts.length === 0 ? `No new facts found in ${tool.source}.` : `Facts from ${tool.source}: tick the ones to add`}
      </p>
      {tool.facts.map((fact, index) => {
        const repeat = factsToAdd(kept, fact.text).add.length === 0;
        return (
          <label key={fact.text} className="proposed-fact">
            <input type="checkbox" checked={tool.ticked[index]} onChange={(event) => onTick(index, event.target.checked)} />
            <span>
              {fact.text}
              {tool.from?.[index] && <small className="proposed-note"> · {tool.from[index]}</small>}
              {repeat && <small className="proposed-note"> · already in your background</small>}
              {fact.unsupported.length > 0 && (
                <small className="tidy-warning"> · not in the source: {fact.unsupported.join(', ')}</small>
              )}
            </span>
          </label>
        );
      })}
      {(known > 0 || over > 0) && (
        <small role="status">
          {known > 0 && `${known} already in your background ${known === 1 ? 'is' : 'are'} left out.`}
          {over > 0 && ` That is ${over} characters over the ${maxLength.toLocaleString('en')} limit: tick fewer.`}
        </small>
      )}
      {tool.skipped !== undefined && tool.skipped.length > 0 && (
        <small className="tidy-warning">
          No text read from {tool.skipped.join(', ')}. A page drawn by a script has none here: open it and use "From this page".
        </small>
      )}
      {tool.link !== null && (
        <label className="proposed-fact">
          <input type="checkbox" checked={tool.keepLink} onChange={(event) => onKeepLink(event.target.checked)} />
          <span>
            Also keep the link in your form details: {linkLabel(tool.link)}
            <small className="proposed-note"> · saved when you add</small>
          </span>
        </label>
      )}
      <div className="actions">
        <button type="button" className="primary" disabled={add.length === 0 || over > 0} onClick={() => onAdd(next)}>
          {add.length > 1 ? `Add ${add.length} facts` : 'Add'}
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}

function TidyReview(props: {
  tool: Extract<Tool, { name: 'tidy' }>;
  current: string;
  onToggle: (index: number, accept: boolean) => void;
  onApply: (next: string) => void;
  onCancel: () => void;
}) {
  const { tool, current, onToggle, onApply, onCancel } = props;
  const { asked, changes, accepted } = tool;
  const chosen = changes.filter((_, index) => accepted[index]);
  const next = applyTidy(asked, chosen);
  // The changes name facts by their place in the list the model saw: edits since then would move them.
  const stale = current !== asked;

  if (changes.length === 0) {
    return (
      <div className="tool-box" role="status">
        <p className="tool-title">Already tidy: the model proposes no changes.</p>
        <div className="actions">
          <button type="button" className="quiet" onClick={onCancel}>
            Close
          </button>
        </div>
      </div>
    );
  }
  return (
    <section className="tool-box" aria-label="Tidy up: proposed changes">
      <p className="tool-title">
        Tidy up: {changes.length} {changes.length === 1 ? 'change' : 'changes'} proposed
      </p>
      <small>
        The model only merges, shortens and splits what you wrote; numbers and names it would drop or add are checked by code.
        With the accepted changes: {factsOf(asked).length} facts → {factsOf(next).length} · {asked.length} → {next.length}{' '}
        characters.
      </small>
      {changes.map((change, index) => (
        <div key={change.factIds.join()} className="tidy-card">
          <span className="tidy-kind">{KIND_LABEL[change.kind]}</span>
          {change.before.map((fact) => (
            <s key={fact} className="tidy-before">
              {fact}
            </s>
          ))}
          {change.after.map((fact) => (
            <span key={fact} className="tidy-after">
              {fact}
            </span>
          ))}
          {changesFact(change) && (
            <small className="tidy-warning">
              Changes a fact
              {change.lost.length > 0 && `: drops ${change.lost.join(', ')}`}
              {change.added.length > 0 && `${change.lost.length > 0 ? ';' : ':'} adds ${change.added.join(', ')}`}. Not accepted
              unless you choose it.
            </small>
          )}
          <div className="actions">
            <button type="button" className="toggle" aria-pressed={accepted[index]} onClick={() => onToggle(index, true)}>
              Accept
            </button>
            <button type="button" className="toggle" aria-pressed={!accepted[index]} onClick={() => onToggle(index, false)}>
              Keep mine
            </button>
          </div>
        </div>
      ))}
      {stale && <p role="alert">Background changed since the model read it: run Tidy up again.</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={chosen.length === 0 || stale} onClick={() => onApply(next)}>
          Apply {chosen.length} {chosen.length === 1 ? 'change' : 'changes'}
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}

const NO_SITE_TEXT = (host: string) =>
  `No text or sections were read from ${host}: it may be drawn by a script, or refuse automated reading. Open it and use "From this page".`;

/** A site's sections to tick, the first page first; at most ten pages, a request to the model each. */
function SiteSections(props: {
  site: Extract<Tool, { name: 'site' }>;
  onTick: (ticked: string[]) => void;
  onRead: () => void;
  onCancel: () => void;
}) {
  const { site, onTick, onRead, onCancel } = props;
  const pages = [
    { url: site.home.href, label: site.page.title || site.home.host, empty: site.page.text === '' },
    ...site.page.sections.map((section) => ({ ...section, empty: false })),
  ];
  const full = site.ticked.length >= MAX_SITE_PAGES;
  return (
    <section className="tool-box" aria-label={`Sections of ${site.home.host}`}>
      <p className="tool-title">Sections of {site.home.host}: tick the pages to read</p>
      {pages.map((page) => (
        <label key={page.url} className="proposed-fact">
          <input
            type="checkbox"
            checked={site.ticked.includes(page.url)}
            disabled={page.empty || (full && !site.ticked.includes(page.url))}
            onChange={(event) =>
              onTick(event.target.checked ? [...site.ticked, page.url] : site.ticked.filter((url) => url !== page.url))
            }
          />
          <span>
            {page.label}
            <small className="proposed-note"> · {new URL(page.url).pathname}</small>
            {page.empty && <small className="tidy-warning"> · no text here</small>}
          </span>
        </label>
      ))}
      <small role="status">
        {site.ticked.length} of at most {MAX_SITE_PAGES} pages ticked: a request to the model for each page with text.
      </small>
      <div className="actions">
        <button type="button" className="primary" disabled={site.ticked.length === 0} onClick={onRead}>
          {`Read ${site.ticked.length} ${site.ticked.length === 1 ? 'page' : 'pages'}`}
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}
