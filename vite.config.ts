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
    ignorePatterns: ["dist/**", "docs-draft/**", "examples/**", "tests/fixtures/**", "README.md"],
  },
});
