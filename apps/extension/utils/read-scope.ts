export type ReadScope = 'page' | 'selection';

/**
 * What a skill runs on: the text selected on the page when there is any, else the whole page
 * (docs/design/side-panel.md). There is no switch: selecting is the choice.
 */
export async function readSelectionOrPage<T extends { capture: { blocks: readonly unknown[] } }>(
  read: (scope: ReadScope) => Promise<T>,
): Promise<T> {
  const selection = await read('selection');
  return selection.capture.blocks.length > 0 ? selection : read('page');
}
