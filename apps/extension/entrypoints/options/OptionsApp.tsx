import { FormCardEditor } from './FormCardEditor';
import { LibraryPage } from './LibraryPage';
import { SkillsPage } from './SkillsPage';
import { useDocumentLibrary } from './use-document-library';
import { useSkills } from './use-skills';

export function OptionsApp() {
  // One library for both pages: a file deleted in the library shows at once in the skills that use it.
  const library = useDocumentLibrary();
  const skills = useSkills();
  return (
    <main>
      <h1>Sabiobra settings</h1>
      <section aria-labelledby="profile-heading">
        <h2 id="profile-heading">Profile</h2>
        <FormCardEditor />
      </section>
      <SkillsPage state={skills.state} save={skills.save} library={library.state} />
      <LibraryPage state={library.state} save={library.save} />
    </main>
  );
}
