// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://www.linkedin.com/jobs/view/1"}
import { expect, it } from 'vitest';
import { capturePage } from './page-capture';

it('keeps links to the network the page itself is on, such as the company on a LinkedIn job page', () => {
  document.body.innerHTML = `
    <p><a href="https://www.linkedin.com/company/acme">Acme</a> · Remote</p>
    <p>Share on <a href="https://x.com/intent/post">X</a></p>
  `;

  const capture = capturePage(document, { maxBlocks: 100, maxBlockChars: 1000, maxTotalChars: 10_000 });

  expect(capture.blocks.map((block) => block.text)).toEqual(['Acme · Remote', 'Share on']);
});
