import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { FormCardEditor } from './FormCardEditor';
import { LibraryPage } from './LibraryPage';
import './options.css';

const root = document.getElementById('root');
if (!root) throw new Error('Options root element is missing');

createRoot(root).render(
  <StrictMode>
    <main>
      <h1>Sabiobra settings</h1>
      <section aria-labelledby="profile-heading">
        <h2 id="profile-heading">Profile</h2>
        <FormCardEditor />
      </section>
      <LibraryPage />
    </main>
  </StrictMode>,
);
