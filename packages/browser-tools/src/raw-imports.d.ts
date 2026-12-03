// Vite/Vitest `?raw` imports, used by tests to load fixture files as text.
declare module '*?raw' {
  const content: string;
  export default content;
}
