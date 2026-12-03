import { defineConfig } from "vite-plus";

export default defineConfig({
  // The skill bungo carries for agents is kept as Markdown files and imported
  // as text. The test runner reads them through this plugin; the bundler
  // through `pack.loader` below.
  plugins: [
    {
      name: "markdown-as-text",
      transform(code: string, id: string) {
        return id.endsWith(".md")
          ? { code: `export default ${JSON.stringify(code)};`, map: null }
          : null;
      },
    },
  ],
  pack: {
    entry: ["src/cli.ts"],
    format: ["esm"],
    dts: false,
    loader: { ".md": "text" },
  },
  test: {
    include: ["tests/**/*.test.ts"],
  },
  lint: {
    ignorePatterns: ["dist/**", "docs-draft/**", "examples/**", "tests/fixtures/**"],
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  fmt: {
    // Fixtures are byte-exact test data (their digests are locked), and so is
    // an example project: its evidence and its skills lock are pinned by digest.
    // README.md is owned by the project owner and is not reformatted.
    // AEP record stores are written by the aep CLI and stay as it writes them.
    ignorePatterns: [
      "dist/**",
      "docs-draft/**",
      "examples/**",
      "tests/fixtures/**",
      "README.md",
      "project-ledger/**",
      "project-roadmap/**",
      "lesson-learned/**",
    ],
  },
});
