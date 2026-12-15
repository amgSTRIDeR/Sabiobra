// Vite/Vitest `?inline` imports, used by tests to load the bundled fonts as data URLs.
declare module '*?inline' {
  const content: string;
  export default content;
}

// Vite `?url` imports: the extension loads the pdf.js worker and fonts as its own files.
declare module '*?url' {
  const url: string;
  export default url;
}
