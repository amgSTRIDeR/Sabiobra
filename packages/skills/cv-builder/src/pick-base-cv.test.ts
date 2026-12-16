import type { CvDocument } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { type BaseCvCandidate, type JobRequirement, pickBaseCv } from './pick-base-cv';

/** A synthetic CV with a headline, a contact line and one skills paragraph: no real person (PROJECT.md §14.4). */
function cv(id: string, headline: string, skills: string): BaseCvCandidate {
  const document: CvDocument = {
    version: 1,
    header: {
      name: 'Jordan Rivera',
      lines: [[{ text: headline }], [{ text: 'jordan@example.com', link: 'mailto:jordan@example.com' }]],
    },
    sections: [{ heading: 'TECHNICAL SKILLS', blocks: [{ kind: 'paragraph', runs: [{ text: skills }] }] }],
  };
  return { id, document };
}

const required = (text: string): JobRequirement => ({ text, importance: 'required', category: 'skill' });
const preferred = (text: string): JobRequirement => ({ text, importance: 'preferred', category: 'skill' });

const frontend = cv('frontend', 'Senior Frontend Engineer', 'TypeScript, React, Angular, RxJS, CSS');
const backend = cv('backend', 'Backend Engineer', 'Python, Django, PostgreSQL, Docker');

describe('pickBaseCv', () => {
  it('picks the only CV without comparing', () => {
    expect(pickBaseCv([backend], [required('TypeScript')])).toMatchObject({ kind: 'clear', fileId: 'backend' });
  });

  it('picks the CV whose skills overlap the job most', () => {
    const job = [required('Strong experience with TypeScript'), required('React'), preferred('RxJS')];
    const pick = pickBaseCv([backend, frontend], job);
    expect(pick).toMatchObject({ kind: 'clear', fileId: 'frontend' });
    expect(pick.scores).toEqual([
      { fileId: 'backend', score: 0 },
      { fileId: 'frontend', score: 5 },
    ]);
  });

  it('weighs a required skill above a preferred one', () => {
    const python = cv('python', 'Engineer', 'Python, Go');
    const rust = cv('rust', 'Engineer', 'Rust, Go');
    const pick = pickBaseCv(
      [rust, python],
      [required('Python'), preferred('Rust'), required('Kubernetes'), required('Terraform')],
    );
    expect(pick.scores).toEqual([
      { fileId: 'rust', score: 1 },
      { fileId: 'python', score: 2 },
    ]);
  });

  it('matches whole terms, ignoring case', () => {
    const java = cv('java', 'Engineer', 'Java, Spring');
    const javascript = cv('javascript', 'Engineer', 'JavaScript, Node.js');
    expect(pickBaseCv([java, javascript], [required('JAVA'), required('spring')])).toMatchObject({
      kind: 'clear',
      fileId: 'java',
    });
    expect(pickBaseCv([java, javascript], [required('Node.js'), required('javascript')])).toMatchObject({
      kind: 'clear',
      fileId: 'javascript',
    });
  });

  it('keeps the symbols of C#, C++ and .NET', () => {
    const dotnet = cv('dotnet', 'Engineer', 'C#, .NET, ASP.NET Core');
    const cpp = cv('cpp', 'Engineer', 'C++, C, embedded');
    expect(pickBaseCv([cpp, dotnet], [required('C#'), required('.NET')])).toMatchObject({ kind: 'clear', fileId: 'dotnet' });
    expect(pickBaseCv([dotnet, cpp], [required('C++'), required('Embedded')])).toMatchObject({ kind: 'clear', fileId: 'cpp' });
  });

  it('counts a requirement by the share of its terms the CV holds', () => {
    const pick = pickBaseCv([frontend, backend], [required('React or Vue')]);
    expect(pick.scores).toContainEqual({ fileId: 'frontend', score: 1 });
  });

  it('reads the headline but not the contact lines', () => {
    const pick = pickBaseCv([frontend, backend], [required('Frontend'), required('example.com')]);
    expect(pick.scores).toEqual([
      { fileId: 'frontend', score: 2 },
      { fileId: 'backend', score: 0 },
    ]);
  });

  it('leaves out requirements other than skills and experience', () => {
    const pick = pickBaseCv([frontend, backend], [{ text: 'Python', importance: 'required', category: 'education' }]);
    expect(pick.scores.map(({ score }) => score)).toEqual([0, 0]);
  });

  it('returns the close CVs for the model to compare when no CV leads clearly', () => {
    const angular = cv('angular', 'Frontend Engineer', 'TypeScript, Angular, CSS');
    const pick = pickBaseCv([backend, frontend, angular], [required('TypeScript'), required('CSS')]);
    expect(pick).toMatchObject({ kind: 'tie', candidates: ['frontend', 'angular'] });
  });

  it('returns every CV when the job names no skill', () => {
    expect(pickBaseCv([backend, frontend], [])).toMatchObject({ kind: 'tie', candidates: ['backend', 'frontend'] });
  });

  it('does not depend on the order of the CVs', () => {
    const job = [required('TypeScript'), required('Angular'), preferred('Docker')];
    const forward = pickBaseCv([backend, frontend], job);
    const backward = pickBaseCv([frontend, backend], job);
    expect(forward).toMatchObject({ kind: 'clear', fileId: 'frontend' });
    expect(backward).toMatchObject({ kind: 'clear', fileId: 'frontend' });
  });

  it('rejects an empty list of CVs', () => {
    expect(() => pickBaseCv([], [required('TypeScript')])).toThrow('No CV to pick from');
  });
});
