import { describe, expect, it } from 'vitest';
import { languageOfText } from './posting-language';

describe('languageOfText', () => {
  it.each([
    ['English', '5+ years of experience with Python and Linux. Strong knowledge of the data tools we use.'],
    ['Spanish', 'Experiencia de 3 años con Python y conocimientos de SQL. Inglés intermedio para el equipo con los clientes.'],
    [
      'Portuguese',
      'Experiência com Python e conhecimento de SQL. Inglês intermediário para trabalhar com os clientes do Brasil.',
    ],
    ['German', 'Mehrjährige Erfahrung mit Python und Linux. Sehr gute Kenntnisse der Datenbanken, die wir nutzen.'],
    ['French', 'Expérience de 3 ans avec Python et des connaissances en SQL. Vous travaillez avec les équipes produit.'],
    ['Russian', 'Опыт коммерческой разработки на Python от 3 лет. Знание Linux и SQL.'],
  ])('names %s', (language, text) => {
    expect(languageOfText(text)).toBe(language);
  });

  it('names none for too few words or an even mix', () => {
    expect(languageOfText('TypeScript, React, AWS')).toBeNull();
    expect(languageOfText('Python and SQL y experiencia con the cloud y los datos and teams')).toBeNull();
  });
});
