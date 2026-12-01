/** A Markdown file imported as its text. The bundler and the test runner are both set up for it in vite.config.ts. */
declare module "*.md" {
  const text: string;
  export default text;
}
