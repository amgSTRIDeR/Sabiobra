import { useRef, useState } from 'react';
import {
  type Backup,
  type BackupStorage,
  type BackupSummary,
  backupFileName,
  exportBackup,
  importBackup,
  MAX_BACKUP_BYTES,
  readBackup,
} from '@/utils/backup';
import { moveStoredCriteria } from '@/utils/skill-criteria';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What a backup holds, in words, for the question before it replaces the saved data. */
export function holds(summary: BackupSummary): string {
  const parts = [
    count(summary.facts, 'background fact', 'background facts'),
    count(summary.criteria, 'criterion', 'criteria'),
    count(summary.skills, 'skill', 'skills'),
    count(summary.files, 'library file', 'library files'),
  ];
  if (summary.formCard) parts.push('the form card');
  return parts.join(', ');
}

/**
 * Settings → Your data: a backup file of everything but the API key, and a restore from one, which
 * asks in place before it replaces the saved data (PROJECT.md §11).
 */
export function DataSettings() {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ backup: Backup; summary: BackupSummary } | null>(null);
  const [message, setMessage] = useState<{ text: string; alert: boolean } | null>(null);

  const download = async () => {
    const now = new Date();
    const backup = await exportBackup(browser.storage.local, now);
    const name = backupFileName(now);
    downloadJson(name, backup);
    setMessage({ text: `Saved ${name}.`, alert: false });
  };

  const pick = async (file: File) => {
    setPending(null);
    if (file.size > MAX_BACKUP_BYTES) {
      setMessage({ text: 'This file is too large to be a Sabiobra backup.', alert: true });
      return;
    }
    const read = await readBackup(await file.text());
    if (read.status === 'refused') {
      setMessage({ text: read.message, alert: true });
      return;
    }
    setMessage(null);
    setPending({ backup: read.backup, summary: read.summary });
  };

  const restore = async (backup: Backup) => {
    setPending(null);
    await importBackup(browser.storage.local as BackupStorage, backup);
    // A backup made before criteria moved into the skills holds them in the profile.
    await moveStoredCriteria(browser.storage.local);
    setMessage({ text: 'Restored. Your API key stayed as it was.', alert: false });
  };

  return (
    <section aria-labelledby="data-heading">
      <h2 id="data-heading">Your data</h2>
      <p>
        A file with your background, criteria, form card, instruction for forms, library, skills, model and theme. Your API key is
        never in it. Keep it to restore your data here or in another browser.
      </p>
      <div className="actions">
        <button type="button" onClick={() => void download()}>
          Export
        </button>
        <button type="button" onClick={() => input.current?.click()}>
          Import
        </button>
        <input
          ref={input}
          type="file"
          hidden
          accept="application/json,.json"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void pick(file);
          }}
        />
      </div>
      {pending !== null && (
        <div className="leave-question" role="alertdialog" aria-label="Replace your data">
          <span>
            Replace everything saved here with this backup of {new Date(pending.backup.exportedAt).toLocaleDateString()}? It holds{' '}
            {holds(pending.summary)}. Your API key stays.
          </span>
          <button type="button" className="danger" onClick={() => void restore(pending.backup)}>
            Replace
          </button>
          <button type="button" className="quiet" onClick={() => setPending(null)}>
            Cancel
          </button>
        </div>
      )}
      {message !== null && <p role={message.alert ? 'alert' : 'status'}>{message.text}</p>}
    </section>
  );
}

/** Saves a value as a JSON file through the browser's download. */
export function downloadJson(fileName: string, value: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
