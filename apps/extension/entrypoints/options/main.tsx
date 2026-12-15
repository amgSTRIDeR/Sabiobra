import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LibraryPage } from './LibraryPage';
import './options.css';

const root = document.getElementById('root');
if (!root) throw new Error('Options root element is missing');

createRoot(root).render(
  <StrictMode>
    <main>
      <h1>Sabiobra settings</h1>
      <LibraryPage />
    </main>
  </StrictMode>,
);
