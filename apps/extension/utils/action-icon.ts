/**
 * The toolbar icon asks for a click while the side panel is open on a tab it cannot read: it breathes
 * twice, then keeps a small dot in its corner until the tab can be read or the panel closes. There
 * is no badge: a badge covers the icon.
 */

/** The side panel holds a port of this name open, so the background knows the panel is open. */
export const PANEL_PORT = 'sabiobra.panel';

export function wantsAttention(state: { panelOpen: boolean; hasAccess: boolean }): boolean {
  return state.panelOpen && !state.hasAccess;
}

/** The scale of the icon in each frame of the breath, twice in and out; one frame every `PULSE_FRAME_MS`. */
export const PULSE_SCALES = [0.94, 0.88, 0.84, 0.88, 0.94, 1, 0.94, 0.88, 0.84, 0.88, 0.94, 1];
export const PULSE_FRAME_MS = 90;

const SIZES = [16, 32] as const;
type IconImages = Record<(typeof SIZES)[number], ImageData>;

let base: Promise<Record<number, ImageBitmap>> | undefined;

/** The shipped icon at each size, read once per service worker. */
function baseIcons(): Promise<Record<number, ImageBitmap>> {
  base ??= Promise.all(
    SIZES.map(async (size) => {
      const response = await fetch(browser.runtime.getURL(`/icon/${size}.png`));
      return [size, await createImageBitmap(await response.blob())] as const;
    }),
  ).then(Object.fromEntries);
  return base;
}

/** The icon at the given scale, centred, with or without the dot. */
async function draw(scale: number, dot: boolean): Promise<IconImages> {
  const icons = await baseIcons();
  const images = {} as IconImages;
  for (const size of SIZES) {
    const canvas = new OffscreenCanvas(size, size);
    const context = canvas.getContext('2d')!;
    const drawn = size * scale;
    context.drawImage(icons[size]!, (size - drawn) / 2, (size - drawn) / 2, drawn, drawn);
    if (dot) {
      // Ink on a white ring: it shows on the lime icon and on light and dark toolbars alike.
      const radius = size * 0.2;
      const x = size - radius - size * 0.02;
      const y = radius + size * 0.02;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fillStyle = '#ffffff';
      context.fill();
      context.beginPath();
      context.arc(x, y, radius - Math.max(1, size * 0.06), 0, Math.PI * 2);
      context.fillStyle = '#17191c';
      context.fill();
    }
    images[size] = context.getImageData(0, 0, size, size);
  }
  return images;
}

/** Tabs whose icon asks for a click, each with the token of its current breath. */
const marked = new Map<number, symbol>();

export async function showAttention(tabId: number): Promise<void> {
  if (marked.has(tabId)) return;
  const token = Symbol(String(tabId));
  marked.set(tabId, token);
  // Cleared meanwhile (the tab can be read now, or the panel closed), or marked again since.
  const current = () => marked.get(tabId) === token;
  // A frame drawn after the mark was cleared would outlive the reset: put the plain icon back then.
  const paint = async (images: IconImages) => {
    if (!current()) return false;
    await setIcon(tabId, images);
    if (current()) return true;
    await resetIcon(tabId);
    return false;
  };
  for (const scale of PULSE_SCALES) {
    if (!(await paint(await draw(scale, false)))) return;
    await new Promise((resolve) => setTimeout(resolve, PULSE_FRAME_MS));
  }
  await paint(await draw(1, true));
}

export async function clearAttention(tabId: number): Promise<void> {
  if (!marked.delete(tabId)) return;
  await resetIcon(tabId);
}

export function markedTabs(): number[] {
  return [...marked.keys()];
}

function resetIcon(tabId: number): Promise<void> {
  return browser.action.setIcon({ tabId, path: { 16: '/icon/16.png', 32: '/icon/32.png' } }).catch(ignoreClosedTab);
}

function setIcon(tabId: number, imageData: IconImages): Promise<void> {
  return browser.action.setIcon({ tabId, imageData }).catch(ignoreClosedTab);
}

/** A tab can close while its icon changes; Chrome then rejects the call, and there is nothing to change. */
function ignoreClosedTab(error: unknown): void {
  if (!(error instanceof Error && /No tab with id/i.test(error.message))) throw error;
}
