import { describe, expect, test } from "vite-plus/test";
import { HELP, main, VERSION } from "../src/cli.ts";
import { FIXTURE, makeWorld, STORY } from "./helpers.ts";

async function run(
  argv: string[],
  world = makeWorld({ lock: false }),
): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  try {
    const code = await main(
      argv,
      world.deps,
      (l) => out.push(l),
      (l) => err.push(l),
    );
    return { code, out: out.join("\n"), err: err.join("\n") };
  } finally {
    world.cleanup();
  }
}

describe("cli", () => {
  test("--help lists the commands; no arguments shows the same", async () => {
    const help = await run(["--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toBe(HELP);
    for (const word of [
      "next --story",
      "run <stage> --story",
      "collect --run",
      "adopt --run",
      "lock",
      "goal --story",
      "approve --story",
      "setup",
    ]) {
      expect(help.out).toContain(word);
    }
    expect((await run([])).out).toBe(HELP);
    expect((await run(["--version"])).out).toBe(VERSION);
  });

  test("--skill prints the operating manual rather than selecting skills", async () => {
    const manual = await run(["--skill"]);
    expect(manual.code).toBe(0);
    expect(manual.out).toContain("operating manual");
  });

  test("next against the sample project, as text and as one JSON document", async () => {
    const text = await run(["next", "--story", STORY, "--project", FIXTURE]);
    expect(text.code).toBe(0);
    expect(text.out).toContain("stage: topic");
    expect(text.out).toContain("dispatch the researcher");
    expect(text.out).toContain("[route] house/research-basics  (from shared:shared)");
    expect(text.out).toContain("[principles] house/fact-floor  (from shared:shared)");
    expect(text.out).toContain("Route: codex example-research-model (medium)");
    const json = JSON.parse(
      (await run(["next", "--story", STORY, "--project", FIXTURE, "--json"])).out,
    ) as Record<string, unknown>;
    expect(json).toMatchObject({
      ok: true,
      exit: 0,
      stage: "topic",
      next_action: { kind: "dispatch", role: "researcher" },
      lock: { status: "ok" },
    });
  });

  test("errors use the documented exit codes, on stderr or inside the JSON", async () => {
    const missing = await run(["next", "--story", "nope", "--project", FIXTURE]);
    expect(missing.code).toBe(2);
    expect(missing.err).toContain('No story "nope"');
    const json = await run([
      "run",
      "copy",
      "--story",
      STORY,
      "--project",
      FIXTURE,
      "--dry-run",
      "--json",
    ]);
    expect(json.code).toBe(3);
    expect(JSON.parse(json.out)).toMatchObject({ ok: false, exit: 3, error: { code: "not_next" } });
    expect((await run(["frobnicate"])).code).toBe(2);
    expect((await run(["next"])).code).toBe(2);
    expect((await run(["next", "--story", STORY, "--skills", "x"])).code).toBe(2);
    expect((await run(["adopt", "--run", "r", "--expect", "abc"])).code).toBe(2);
  });

  test("goal and approve refuse without a person at the terminal", async () => {
    const world = makeWorld();
    world.human.interactive = false;
    const result = await run(["goal", "--story", STORY], world);
    expect(result.code).toBe(3);
    expect(result.err).toContain("needs someone at a terminal");
  });
});
