// Vite/Vitest `?inline` imports, used by tests to load the bundled fonts as data URLs.
declare module '*?inline' {
  const content: string;
  export default content;
}
