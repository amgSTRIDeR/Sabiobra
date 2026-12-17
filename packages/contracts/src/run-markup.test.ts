import { describe, expect, it } from 'vitest';
import type { TextRun } from './cv-document';
import { markupToRuns, runsToMarkup } from './run-markup';

describe('runsToMarkup', () => {
  it('writes bold and links as Markdown, with spaces outside the markers', () => {
    const runs: TextRun[] = [
      { text: 'Built ' },
      { text: 'Go ', bold: true },
      { text: 'services, see ' },
      { text: 'my repo', link: 'https://github.com/jrivera' },
    ];

    expect(runsToMarkup(runs)).toBe('Built **Go** services, see [my repo](https://github.com/jrivera)');
  });

  it('writes a bold link with the bold markers outside', () => {
    expect(runsToMarkup([{ text: 'site', bold: true, link: 'https://example.com' }])).toBe('**[site](https://example.com)**');
  });
});

describe('markupToRuns', () => {
  it('reads what runsToMarkup writes back into the same runs', () => {
    const runs: TextRun[] = [
      { text: 'Built ' },
      { text: 'Go', bold: true },
      { text: ' services, see ' },
      { text: 'my repo', link: 'https://github.com/jrivera' },
      { text: ' and ' },
      { text: 'site', bold: true, link: 'mailto:jordan@example.com' },
    ];

    expect(markupToRuns(runsToMarkup(runs))).toEqual({ ok: true, runs });
  });

  it('joins lines into one and trims the ends', () => {
    expect(markupToRuns('  Led a team\n of five  ')).toEqual({ ok: true, runs: [{ text: 'Led a team of five' }] });
  });

  it('rejects an empty line, pointing to Delete', () => {
    expect(markupToRuns(' \n ')).toEqual({ ok: false, message: 'The line is empty. Use Delete to remove it.' });
  });

  it('rejects bold that is not closed', () => {
    expect(markupToRuns('Built **Go services')).toEqual({ ok: false, message: 'A ** has no closing **.' });
  });

  it('rejects a link that is not http, https, mailto or tel', () => {
    expect(markupToRuns('see [this](javascript:alert(1))')).toEqual({
      ok: false,
      message: 'A link must start with https://, http://, mailto: or tel:.',
    });
  });
});
