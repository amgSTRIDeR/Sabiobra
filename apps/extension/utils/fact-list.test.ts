import { describe, expect, it } from 'vitest';
import {
  factsFromText,
  factsToAdd,
  insertText,
  mergeWithPrevious,
  removeFact,
  repeats,
  splitFact,
  textFromFacts,
  textFromMarkdown,
} from './fact-list';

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

describe('removeFact', () => {
  it('takes a fact out and leaves one empty fact to type in when none is left', () => {
    expect(removeFact(['Go', 'Lisbon', 'C1'], 1)).toEqual(['Go', 'C1']);
    expect(removeFact(['Go'], 0)).toEqual(['']);
  });
});

describe('repeats', () => {
  it('points each fact that repeats an earlier one to it, in other words or numbers too', () => {
    expect(
      repeats([
        '8 years of QA, 4 of them leading teams of 3–6',
        'English C1',
        'Eight years in QA, four leading teams',
        'english c1.',
        '',
        '',
      ]),
    ).toEqual([null, null, 0, 1, null, null]);
  });

  it('keeps facts apart that share only a few words', () => {
    expect(repeats(['Python, 5 years', 'Go, 5 years', 'Lives in Lisbon', 'Worked in Lisbon for Acme'])).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  it('never points a fact to itself or to a later one', () => {
    const facts = ['a b c', 'A B C', 'a b c d', 'x', 'X', ''];
    repeats(facts).forEach((earlier, index) => {
      if (earlier !== null) expect(earlier).toBeLessThan(index);
    });
  });
});

describe('factsToAdd', () => {
  it('adds a fact per line, without list marks, leaving out empty lines and what is already there', () => {
    const text =
      'Scrum Master certified (PSM I).\n\n- 8 years of QA, 4 of them leading teams of 3–6\n• Built a test platform\n* Built a test platform';
    expect(factsToAdd(['8 years of QA, 4 of them leading teams of 3–6'], text)).toEqual({
      add: ['Scrum Master certified (PSM I).', 'Built a test platform'],
      known: 2,
    });
  });

  it('adds nothing from an empty text', () => {
    expect(factsToAdd(['Go'], ' \n ')).toEqual({ add: [], known: 0 });
  });
});

describe('textFromMarkdown', () => {
  it('drops headings and emphasis, keeping each line of text', () => {
    expect(textFromMarkdown('# Experience\n\n- **8 years** of QA\n1. _English_ C1\n> Lives in Lisbon')).toBe(
      '\n- 8 years of QA\n- English C1\nLives in Lisbon',
    );
  });
});
