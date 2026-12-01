import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { HELP, main, VERSION } from "../src/cli.ts";
import { makeWorld } from "./helpers.ts";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("the version has one value: package.json, the CLI and the changelog agree", async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as {
    version: string;
  };
  expect(VERSION).toBe(pkg.version);
  expect(HELP.split("\n")[0]).toContain(`bungo ${pkg.version}`);
  const world = makeWorld({ lock: false });
  try {
    for (const flag of ["--version", "-V"]) {
      const out: string[] = [];
      expect(
        await main(
          [flag],
          world.deps,
          (line) => out.push(line),
          () => undefined,
        ),
      ).toBe(0);
      expect(out).toEqual([pkg.version]);
    }
  } finally {
    world.cleanup();
  }
  expect(fs.readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8")).toContain(
    `\n## ${pkg.version} `,
  );
});
