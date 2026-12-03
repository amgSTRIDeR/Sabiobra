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
      'Intro text second line tail',
      'Nested paragraph',
    ]);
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
