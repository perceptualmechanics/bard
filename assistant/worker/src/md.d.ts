// wrangler.jsonc's Text rule imports .md files as their contents.
declare module '*.md' {
  const text: string;
  export default text;
}
