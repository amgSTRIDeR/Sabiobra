import { describe, expect, it } from 'vitest';
import { DEV_EXTENSION_ID, DEV_MANIFEST_KEY } from './manifest-key';

/** Chrome's rule: SHA-256 of the DER public key, first 32 hex digits mapped from 0-f to a-p. */
async function extensionIdOf(base64Key: string): Promise<string> {
  const der = Uint8Array.from(atob(base64Key), (char) => char.charCodeAt(0));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', der));
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex
    .slice(0, 32)
    .replace(/[0-9a-f]/g, (digit) => String.fromCharCode('a'.charCodeAt(0) + Number.parseInt(digit, 16)));
}

describe('development manifest key', () => {
  it('gives the documented extension ID', async () => {
    await expect(extensionIdOf(DEV_MANIFEST_KEY)).resolves.toBe(DEV_EXTENSION_ID);
  });
});
