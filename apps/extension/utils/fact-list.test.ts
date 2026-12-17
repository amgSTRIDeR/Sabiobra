import { describe, expect, it } from 'vitest';
import { factsFromText, insertText, mergeWithPrevious, splitFact, textFromFacts } from './fact-list';

describe('factsFromText and textFromFacts', () => {
  it('keeps one fact per line and gives an empty text one empty fact to type in', () => {
    expect(factsFromText('Go\nLisbon')).toEqual(['Go', 'Lisbon']);
    expect(factsFromText('')).toEqual(['']);
    expect(textFromFacts(['Go', 'Lisbon'])).toBe('Go\nLisbon');
  });

  it('round-trips any text', () => {
    for (const text of ['', 'a', 'a\n', '\n\nb', 'a\nb\nc']) expect(textFromFacts(factsFromText(text))).toBe(text);
  });
});

describe('splitFact', () => {
  it('starts the next fact at the cursor and moves the cursor there', () => {
    expect(splitFact(['Go and Kafka', 'Lisbon'], 0, 2, 2)).toEqual({
      facts: ['Go', ' and Kafka', 'Lisbon'],
      focus: { index: 1, cursor: 0 },
    });
  });

  it('drops the selected text first', () => {
    expect(splitFact(['Go and Kafka'], 0, 2, 6)).toEqual({ facts: ['Go', ' Kafka'], focus: { index: 1, cursor: 0 } });
  });
});

describe('mergeWithPrevious', () => {
  it('joins a fact to the one before, with the cursor where they meet', () => {
    expect(mergeWithPrevious(['Go', ' and Kafka', 'Lisbon'], 1)).toEqual({
      facts: ['Go and Kafka', 'Lisbon'],
      focus: { index: 0, cursor: 2 },
    });
  });

  it('does nothing to the first fact', () => {
    expect(mergeWithPrevious(['Go'], 0)).toBeNull();
  });
});

describe('insertText', () => {
  it('types into the fact, turning line breaks of a paste into facts of their own', () => {
    expect(insertText(['Go', 'Lisbon'], 0, 2, 2, ' and Kafka\nTypeScript\r\nReact', 100)).toEqual({
      facts: ['Go and Kafka', 'TypeScript', 'React', 'Lisbon'],
      focus: { index: 2, cursor: 5 },
    });
  });

  it('refuses text that would make About me longer than its limit', () => {
    expect(insertText(['Go'], 0, 2, 2, ' and Kafka', 10)).toBeNull();
  });
});
