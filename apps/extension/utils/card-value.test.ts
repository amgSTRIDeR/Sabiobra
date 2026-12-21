import { describe, expect, it } from 'vitest';
import { httpsAddress } from './card-value';

describe('httpsAddress', () => {
  it('gives a www address https://, and leaves any other value as it is', () => {
    expect(httpsAddress(' www.instagram.com/robin ')).toBe('https://www.instagram.com/robin');
    expect(httpsAddress('https://robin.example')).toBe('https://robin.example');
    expect(httpsAddress('Sala Norte')).toBe('Sala Norte');
  });
});
