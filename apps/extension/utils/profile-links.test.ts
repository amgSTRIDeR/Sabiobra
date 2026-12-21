import { describe, expect, it } from 'vitest';
import { EMPTY_FORM_CARD, type FormCard, type PageCapture } from '@sabiobra/contracts';
import type { SettingsStorage } from './model-setting';
import { loadFormCard, saveFormCard } from './form-card';
import { addLink, addStoredLink, captureText, hasLink, linkLabel } from './profile-links';

function memoryStorage(initial: Record<string, unknown> = {}): SettingsStorage & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = structuredClone(initial);
  return {
    data,
    get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((key) => [key, data[key]])),
    set: async (items) => {
      Object.assign(data, structuredClone(items));
    },
  };
}

const links = (...urls: string[]): FormCard['links'] => urls.map((url) => ({ label: linkLabel(url), url }));

describe('linkLabel', () => {
  it.each([
    ['https://github.com/jrivera', 'GitHub'],
    ['https://www.linkedin.com/in/jrivera/', 'LinkedIn'],
    ['https://www.behance.net/jrivera', 'Behance'],
    ['https://jrivera-art.example/works', 'jrivera-art.example'],
  ])('names %s as %s', (url, label) => {
    expect(linkLabel(url)).toBe(label);
  });
});

describe('hasLink', () => {
  // The same page, written with or without "www.", a trailing slash, a query or a fragment.
  it('finds a link written differently', () => {
    const saved = links('https://www.linkedin.com/in/jrivera/');
    expect(hasLink(saved, 'https://linkedin.com/in/jrivera?trk=nav#about')).toBe(true);
    expect(hasLink(saved, 'https://linkedin.com/in/other')).toBe(false);
  });
});

describe('addLink', () => {
  it('adds a new https link without its query, and leaves a known one', () => {
    expect(addLink([], 'https://github.com/jrivera?tab=repositories')).toEqual(links('https://github.com/jrivera'));
    const saved = links('https://github.com/jrivera');
    expect(addLink(saved, 'https://github.com/jrivera/')).toBe(saved);
  });

  it('adds no link that is not https, or past ten', () => {
    expect(addLink([], 'http://example.com/')).toEqual([]);
    const ten = links(...Array.from({ length: 10 }, (_, i) => `https://site${i}.example/`));
    expect(addLink(ten, 'https://github.com/jrivera')).toBe(ten);
  });
});

describe('addStoredLink', () => {
  it('adds the link to the saved form details', async () => {
    const storage = memoryStorage();
    await saveFormCard(storage, [{ label: 'Full name', value: 'Jordan Rivera', type: 'fullName' }]);

    await addStoredLink(storage, 'https://github.com/jrivera');

    const card = await loadFormCard(storage);
    expect(card.status === 'loaded' && card.card).toEqual({
      ...EMPTY_FORM_CARD,
      fullName: 'Jordan Rivera',
      links: links('https://github.com/jrivera'),
    });
  });

  it('numbers its name when a field already has it', async () => {
    const storage = memoryStorage();
    await saveFormCard(storage, [{ label: 'GitHub', value: 'jrivera' }]);

    await addStoredLink(storage, 'https://github.com/jrivera');

    const card = await loadFormCard(storage);
    expect(card.status === 'loaded' && card.fields).toEqual([
      { label: 'GitHub', value: 'jrivera' },
      { label: 'GitHub 2', value: 'https://github.com/jrivera', type: 'link' },
    ]);
  });

  it('leaves unreadable form details as they are', async () => {
    const storage = memoryStorage({ 'user.formCard': { version: 7 } });
    await expect(addStoredLink(storage, 'https://github.com/jrivera')).rejects.toThrow();
    expect(storage.data['user.formCard']).toEqual({ version: 7 });
  });
});

describe('captureText', () => {
  it('is the page as text: its title and address, then headings, list items and text by lines', () => {
    const capture: PageCapture = {
      url: 'https://jrivera-art.example/about',
      title: 'About · Jordan Rivera',
      language: 'en',
      blocks: [
        { id: 'b1', kind: 'heading', text: 'About' },
        { id: 'b2', kind: 'text', text: 'Painter based in Montevideo.' },
        { id: 'b3', kind: 'list-item', text: 'Solo show, 2025' },
      ],
      truncated: false,
      selectedBlockIds: [],
    };

    expect(captureText(capture)).toBe(
      'About · Jordan Rivera\nhttps://jrivera-art.example/about\n\n# About\nPainter based in Montevideo.\n- Solo show, 2025',
    );
  });
});
