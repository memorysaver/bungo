import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: ["src/cli.ts"],
    format: ["esm"],
    dts: false,
  },
  test: {
    include: ["tests/**/*.test.ts"],
  },
  lint: {
    ignorePatterns: ["dist/**", "docs-draft/**", "tests/fixtures/**"],
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  fmt: {
    // Fixtures are byte-exact test data (their digests are locked).
    // README.md is owned by the project owner and is not reformatted.
    ignorePatterns: ["dist/**", "docs-draft/**", "tests/fixtures/**", "README.md"],
  },
});
