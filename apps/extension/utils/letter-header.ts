import type { FormCard, TextRun } from '@sabiobra/contracts';
import type { LetterHeader } from '@sabiobra/text-writer';

/** Shown for a missing name: the panel notes it like any placeholder, and the user fills it in. */
const NO_NAME = '[[your name]]';

const SEPARATOR: TextRun = { text: ' · ' };

function joined(parts: TextRun[]): TextRun[] {
  return parts.flatMap((part, index) => (index === 0 ? [part] : [SEPARATOR, part]));
}

/**
 * The header of a letter written without a PDF sample (PROJECT.md §10.3), made by code from the
 * form card: the name, then the place, the contacts and the links, each line only when the card
 * holds it. The card never goes to the model; only this header and the panel see it.
 */
export function cardHeader(card: FormCard | null): LetterHeader {
  if (card === null) return { name: NO_NAME, lines: [] };
  const place = [card.city, card.country].filter((part) => part !== '').join(', ');
  const contacts: TextRun[] = [
    ...(card.email === '' ? [] : [{ text: card.email, link: `mailto:${card.email}` }]),
    ...(card.phone === '' ? [] : [{ text: card.phone, link: `tel:${card.phone.replace(/[^\d+]/g, '')}` }]),
  ];
  const links: TextRun[] = card.links.map((link) => ({ text: link.label, link: link.url }));
  return {
    name: card.fullName === '' ? NO_NAME : card.fullName,
    lines: [
      ...(place === '' ? [] : [[{ text: place }]]),
      ...(contacts.length === 0 ? [] : [joined(contacts)]),
      ...(links.length === 0 ? [] : [joined(links)]),
    ],
  };
}
