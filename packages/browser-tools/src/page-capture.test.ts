// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { capturePage, type CaptureLimits } from './page-capture';

const roomyLimits: CaptureLimits = { maxBlocks: 100, maxBlockChars: 1000, maxTotalChars: 10_000 };

function setPage(html: string, { title = 'Test page', lang = 'en' } = {}): void {
  document.documentElement.lang = lang;
  document.title = title;
  document.body.innerHTML = html;
}

function texts(html: string): string[] {
  setPage(html);
  return capturePage(document, roomyLimits).blocks.map((block) => block.text);
}

beforeEach(() => {
  document.head.innerHTML = '';
});

describe('capturePage', () => {
  it('returns page metadata', () => {
    setPage('<p>Hello</p>', { title: 'Senior Engineer — Acme', lang: 'en-GB' });

    const capture = capturePage(document, roomyLimits);

    expect(capture.url).toBe(document.URL);
    expect(capture.title).toBe('Senior Engineer — Acme');
    expect(capture.language).toBe('en-GB');
  });

  it('reports a missing language as null', () => {
    setPage('<p>Hello</p>', { lang: '' });

    expect(capturePage(document, roomyLimits).language).toBeNull();
  });

  it('extracts semantic blocks in document order with kinds and sequential ids', () => {
    setPage(`
      <h1>Backend Engineer</h1>
      <p>We build <b>payment</b> systems.</p>
      <ul><li>5+ years of TypeScript</li><li><p>Experience with PostgreSQL</p></li></ul>
      <table><tr><th>Location</th><td>Berlin</td></tr></table>
    `);

    expect(capturePage(document, roomyLimits).blocks).toEqual([
      { id: 'b1', kind: 'heading', text: 'Backend Engineer' },
      { id: 'b2', kind: 'text', text: 'We build payment systems.' },
      { id: 'b3', kind: 'list-item', text: '5+ years of TypeScript' },
      { id: 'b4', kind: 'text', text: 'Experience with PostgreSQL' },
      { id: 'b5', kind: 'text', text: 'Location' },
      { id: 'b6', kind: 'text', text: 'Berlin' },
    ]);
  });

  it('keeps text placed directly in container elements', () => {
    expect(texts('<div>Intro text<br>second line<p>Nested paragraph</p>tail</div>')).toEqual([
      'Intro text second line',
      'Nested paragraph',
      'tail',
    ]);
  });

  // LinkedIn job descriptions put section headings as inline text between lists in one container.
  it('keeps text between nested blocks in place, as separate blocks', () => {
    const html = `<div><strong>What you'll do</strong><ul><li>Own features</li></ul>
      <strong>What you bring</strong><br><ul><li>3+ years of TypeScript</li></ul>Apply today</div>`;

    expect(texts(html)).toEqual(['What you\'ll do', 'Own features', 'What you bring', '3+ years of TypeScript', 'Apply today']);
  });

  it('reports a selection inside the text between nested blocks for that part only', () => {
    setPage('<div>Intro<ul><li>Item</li></ul><span id="outro">Outro</span></div>');
    const range = document.createRange();
    range.selectNodeContents(document.getElementById('outro')!);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);

    const capture = capturePage(document, roomyLimits);

    expect(capture.blocks.filter((block) => capture.selectedBlockIds.includes(block.id)).map((block) => block.text)).toEqual(['Outro']);
    document.getSelection()?.removeAllRanges();
  });

  it('normalises whitespace and drops empty blocks', () => {
    expect(texts('<p>  many \n\t spaces  </p><p>   </p><div>\n</div>')).toEqual(['many spaces']);
  });

  it('skips non-content elements and form control contents', () => {
    expect(
      texts(`
        <p>Visible</p>
        <script>var secret = 1;</script>
        <style>p { color: red; }</style>
        <noscript>Enable JS</noscript>
        <template><p>Template</p></template>
        <textarea>draft answer</textarea>
        <select><option>Option text</option></select>
        <input value="typed value">
      `),
    ).toEqual(['Visible']);
  });

  it('skips hidden elements and their descendants', () => {
    document.head.innerHTML = '<style>.gone { display: none } .invisible { visibility: hidden }</style>';

    expect(
      texts(`
        <p>Shown</p>
        <div hidden><p>Hidden attribute</p></div>
        <div aria-hidden="true"><p>Aria hidden</p></div>
        <div style="display:none"><p>Inline display none</p></div>
        <div class="gone"><p>Stylesheet display none</p></div>
        <div class="invisible"><p>Visibility hidden</p></div>
      `),
    ).toEqual(['Shown']);
  });

  it('skips navigation and search landmarks anywhere', () => {
    expect(
      texts(`
        <nav><a href="/">Home</a> · <a href="/jobs">Jobs</a></nav>
        <div role="navigation">Breadcrumbs</div>
        <form role="search"><label>Search jobs</label></form>
        <main><nav>Section links</nav><p>Posting</p></main>
      `),
    ).toEqual(['Posting']);
  });

  it('skips the page footer but keeps a footer inside the posting', () => {
    expect(
      texts(`
        <main><article><p>Posting</p><footer>Apply by 1 May</footer></article></main>
        <footer>© Example · Privacy · Terms</footer>
        <div role="contentinfo">Site info</div>
      `),
    ).toEqual(['Posting', 'Apply by 1 May']);
  });

  it('skips a sidebar outside the marked posting, such as similar jobs', () => {
    expect(
      texts(`
        <main><p>Posting</p><aside>Salary: 50k</aside></main>
        <aside><h2>Similar jobs</h2><p>Other role</p></aside>
        <div role="complementary">People also viewed</div>
      `),
    ).toEqual(['Posting', 'Salary: 50k']);
  });

  it('keeps sidebars on a page without main or article, where they may hold job details', () => {
    expect(texts('<div><p>Posting</p></div><aside>Location: Remote, EU only</aside>')).toEqual([
      'Posting',
      'Location: Remote, EU only',
    ]);
  });

  it('skips cookie banners and ads marked by class, id or label', () => {
    expect(
      texts(`
        <div class="cookie-banner">We use cookies</div>
        <div id="onetrust-consent-sdk">Consent</div>
        <div class="ad-slot">Buy now</div>
        <div class="job-card sponsored">Promoted job</div>
        <section aria-label="Advertisement">Ad text</section>
        <p class="address">Example Street 1</p>
        <p class="header-badge">Posting</p>
      `),
    ).toEqual(['Example Street 1', 'Posting']);
  });

  it('skips links to social networks but keeps the text around them', () => {
    expect(
      texts(`
        <p>Follow us: <a href="https://www.linkedin.com/company/example">LinkedIn</a>
          <a href="https://x.com/example">X</a></p>
        <p>Apply at <a href="https://jobs.example.com/apply">our site</a></p>
      `),
    ).toEqual(['Follow us:', 'Apply at our site']);
  });

  it('is deterministic for the same document', () => {
    setPage('<h2>Title</h2><p>One</p><p>Two</p>');

    expect(capturePage(document, roomyLimits)).toEqual(capturePage(document, roomyLimits));
  });

  it('limits the number of blocks and reports truncation', () => {
    setPage('<p>One</p><p>Two</p><p>Three</p>');

    const capture = capturePage(document, { ...roomyLimits, maxBlocks: 2 });

    expect(capture.blocks.map((block) => block.text)).toEqual(['One', 'Two']);
    expect(capture.truncated).toBe(true);
  });

  it('cuts an overlong block and reports truncation', () => {
    setPage('<p>abcdefghij</p>');

    const capture = capturePage(document, { ...roomyLimits, maxBlockChars: 4 });

    expect(capture.blocks.map((block) => block.text)).toEqual(['abcd']);
    expect(capture.truncated).toBe(true);
  });

  it('stops before the total text budget is exceeded', () => {
    setPage('<p>aaaa</p><p>bbbb</p><p>cccc</p>');

    const capture = capturePage(document, { ...roomyLimits, maxTotalChars: 9 });

    expect(capture.blocks.map((block) => block.text)).toEqual(['aaaa', 'bbbb']);
    expect(capture.truncated).toBe(true);
  });

  it('reports no truncation when everything fits', () => {
    setPage('<p>aaaa</p><p>bbbb</p>');

    const capture = capturePage(document, { maxBlocks: 2, maxBlockChars: 4, maxTotalChars: 8 });

    expect(capture.blocks).toHaveLength(2);
    expect(capture.truncated).toBe(false);
  });
});

describe('capturePage selection', () => {
  function select(range: (r: Range) => void): void {
    const selection = document.getSelection();
    selection?.removeAllRanges();
    const r = document.createRange();
    range(r);
    selection?.addRange(r);
  }

  const text = (selector: string) => document.querySelector(selector)?.firstChild as Text;

  beforeEach(() => {
    document.getSelection()?.removeAllRanges();
  });

  it('reports no selected blocks without a selection', () => {
    setPage('<p id="a">Alpha</p>');

    expect(capturePage(document, roomyLimits).selectedBlockIds).toEqual([]);
  });

  it('ignores a collapsed selection (a caret)', () => {
    setPage('<p id="a">Alpha</p>');
    select((r) => {
      r.setStart(text('#a'), 2);
      r.collapse(true);
    });

    expect(capturePage(document, roomyLimits).selectedBlockIds).toEqual([]);
  });

  it('reports the block that contains a partial selection', () => {
    setPage('<h1>Title</h1><p id="a">Alpha beta</p><p>Gamma</p>');
    select((r) => {
      r.setStart(text('#a'), 0);
      r.setEnd(text('#a'), 5);
    });

    expect(capturePage(document, roomyLimits).selectedBlockIds).toEqual(['b2']);
  });

  it('reports every block a selection spans, in document order', () => {
    setPage('<p id="a">Alpha</p><ul><li>Beta</li><li id="c">Gamma</li></ul><p>Delta</p>');
    select((r) => {
      r.setStart(text('#a'), 2);
      r.setEnd(text('#c'), 3);
    });

    expect(capturePage(document, roomyLimits).selectedBlockIds).toEqual(['b1', 'b2', 'b3']);
  });

  it('excludes a block where the selection only touches its start, as after a triple click', () => {
    setPage('<p id="a">Alpha</p><p id="b">Beta</p>');
    select((r) => {
      r.setStart(text('#a'), 0);
      r.setEnd(text('#b'), 0);
    });

    expect(capturePage(document, roomyLimits).selectedBlockIds).toEqual(['b1']);
  });

  it('excludes a parent block whose own text lies outside the selection', () => {
    setPage('<div>Intro text <p id="a">Alpha</p> outro text</div>');
    select((r) => r.selectNodeContents(document.querySelector('#a') as Element));

    const capture = capturePage(document, roomyLimits);

    expect(capture.blocks.map((block) => block.text)).toEqual(['Intro text', 'Alpha', 'outro text']);
    expect(capture.selectedBlockIds).toEqual(['b2']);
  });

  it('never reports a block dropped by the limits', () => {
    setPage('<p id="a">aaaa</p><p id="b">bbbb</p>');
    select((r) => {
      r.setStart(text('#a'), 0);
      r.setEnd(text('#b'), 4);
    });

    expect(capturePage(document, { ...roomyLimits, maxBlocks: 1 }).selectedBlockIds).toEqual(['b1']);
  });
});

describe('capturePage of the selection only', () => {
  function select(from: Text, to: Text): void {
    const range = document.createRange();
    range.setStart(from, 0);
    range.setEnd(to, to.length);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);
  }

  const text = (selector: string) => document.querySelector(selector)?.firstChild as Text;

  beforeEach(() => {
    document.getSelection()?.removeAllRanges();
  });

  it('keeps only the selected blocks, numbered from b1 and all selected', () => {
    setPage('<p>Alpha</p><p id="b">Beta</p><p id="c">Gamma</p><p>Delta</p>');
    select(text('#b'), text('#c'));

    const capture = capturePage(document, roomyLimits, 'selection');

    expect(capture.blocks).toEqual([
      { id: 'b1', kind: 'text', text: 'Beta' },
      { id: 'b2', kind: 'text', text: 'Gamma' },
    ]);
    expect(capture.selectedBlockIds).toEqual(['b1', 'b2']);
    expect(capture.truncated).toBe(false);
  });

  // A long page fills the limit before the job description; the selection must not lose it.
  it('applies the limits to the selection, not to the page before it', () => {
    setPage(`${'<p>Sidebar entry text</p>'.repeat(20)}<p id="job">Job description</p>`);
    select(text('#job'), text('#job'));

    const limits = { ...roomyLimits, maxTotalChars: 100 };

    expect(capturePage(document, limits).selectedBlockIds).toEqual([]);
    expect(capturePage(document, limits, 'selection').blocks).toEqual([
      { id: 'b1', kind: 'text', text: 'Job description' },
    ]);
  });

  it('marks a selection longer than the limit as truncated', () => {
    setPage('<p id="a">Alpha alpha</p><p id="b">Beta beta</p>');
    select(text('#a'), text('#b'));

    const capture = capturePage(document, { ...roomyLimits, maxTotalChars: 12 }, 'selection');

    expect(capture.blocks.map((block) => block.text)).toEqual(['Alpha alpha']);
    expect(capture.truncated).toBe(true);
  });

  // The user chose this text; the guess about page chrome does not override that.
  it('keeps selected text that the page capture leaves out as page chrome', () => {
    setPage('<main><p>Posting</p></main><aside><p id="side">Full job description</p></aside>');
    select(text('#side'), text('#side'));

    expect(capturePage(document, roomyLimits).blocks.map((block) => block.text)).toEqual(['Posting']);
    expect(capturePage(document, roomyLimits, 'selection').blocks.map((block) => block.text)).toEqual([
      'Full job description',
    ]);
  });

  it('still leaves out hidden text inside the selection', () => {
    setPage('<p id="a">Alpha</p><p style="display:none">Hidden</p><p id="b">Beta</p>');
    select(text('#a'), text('#b'));

    expect(capturePage(document, roomyLimits, 'selection').blocks.map((block) => block.text)).toEqual(['Alpha', 'Beta']);
  });

  it('has no blocks without a selection', () => {
    setPage('<p>Alpha</p>');

    expect(capturePage(document, roomyLimits, 'selection').blocks).toEqual([]);
  });
});
