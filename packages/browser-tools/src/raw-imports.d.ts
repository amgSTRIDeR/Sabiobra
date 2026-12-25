// Vite/Vitest `?raw` imports, used by tests to load fixture files as text.
declare module '*?raw' {
  const content: string;
  export default content;
}

// Vite's `import.meta.glob`, used by tests to load every fixture of a folder as text.
interface ImportMeta {
  glob<T>(pattern: string, options: { query: '?raw'; import: 'default'; eager: true }): Record<string, T>;
}
