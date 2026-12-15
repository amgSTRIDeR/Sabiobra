import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DocumentsPage } from './DocumentsPage';
import './options.css';

const root = document.getElementById('root');
if (!root) throw new Error('Options root element is missing');

createRoot(root).render(
  <StrictMode>
    <main>
      <h1>Sabiobra settings</h1>
      <DocumentsPage />
    </main>
  </StrictMode>,
);
