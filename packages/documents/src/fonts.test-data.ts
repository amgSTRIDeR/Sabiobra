import bold from '../fonts/LiberationSans-Bold.ttf?inline';
import regular from '../fonts/LiberationSans-Regular.ttf?inline';
import type { Fonts } from './render';

function bytes(dataUrl: string): Uint8Array {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export const TEST_FONTS: Fonts = { regular: bytes(regular), bold: bytes(bold) };
