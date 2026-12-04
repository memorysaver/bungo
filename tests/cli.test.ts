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
  test("--help is a command map for agents; no arguments shows the same", async () => {
    const help = await run(["--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toBe(HELP);
    expect(help.out.split("\n")[0]).toContain(`bungo ${VERSION}`);
    for (const word of [
      "Usage: bungo <command> [options]",
      "Start here:",
      "  next        ",
      "The draft loop:",
      "  draft       ",
      "  feel        ",
      "  accept      ",
      "  story       ",
      "  setup       ",
      "Options:",
      "Examples:",
      "Exit codes: 0 ok",
    ]) {
      expect(help.out).toContain(word);
    }
    expect((await run([])).out).toBe(HELP);
    expect((await run(["--version"])).out).toBe(VERSION);
  });

  test("setup: its help tells an agent's part from the person's, and the commands answer", async () => {
    const help = (await run(["setup", "--help"])).out;
    for (const word of [
      "bungo setup status [--skill <id>]",
      "bungo setup lint [--skill <id>]",
      "bungo setup assist <task>",
      "samples-review",
      "voice-check",
      "voice-log",
      "standard-review",
      "principles-review",
      "bungo setup goal",
      "bungo setup voice [--skill <id>]",
      "bungo setup keep --sentence <sha256 prefix> [--skill <id>]",
      'bungo setup keep --sentence <sha256 prefix> [--skill <id>] --relayed-from "<where>" --verbatim "<their words>"',
      "bungo setup choose",
      "bungo setup log",
      "bungo setup decide --flag <id prefix>",
      "bungo setup standard",
      "bungo setup principles",
      "status, lint and assist are an agent's to run",
      "record the person's own choices, typed at a terminal or relayed",
      "None needs a terminal.",
      "bungo setup goal --relayed-from",
      "bungo setup choose --relayed-from",
      "bungo setup log --relayed-from",
      "bungo setup standard --relayed-from",
      "bungo setup principles --relayed-from",
    ]) {
      expect(help).toContain(word);
    }
    const status = await run(["setup", "status", "--project", FIXTURE, "--json"]);
    expect(JSON.parse(status.out)).toMatchObject({
      ok: true,
      started: false,
      voice_update_proposals: [],
      contradictions_unresolved: 0,
    });
    expect((await run(["setup", "assist", "nope", "--project", FIXTURE])).code).toBe(2);
    expect((await run(["setup", "frobnicate", "--project", FIXTURE])).code).toBe(2);
    // After `setup`, --skill names a skill of the project; it does not print the guidance.
    const dry = await run([
      "setup",
      "assist",
      "voice-check",
      "--skill",
      "house/voice-demo",
      "--dry-run",
      "--project",
      FIXTURE,
      "--json",
    ]);
    expect(dry.code).toBe(0);
    expect(JSON.parse(dry.out)).toMatchObject({
      dry_run: true,
      packet: { stage: "setup", setup_task: "voice-check", role: "reviewer" },
    });
  });

  test("scoring: the standard is the project's, proposed by an agent and chosen by the person", async () => {
    const settings = (await run(["--skill", "--ref", "settings"])).out;
    expect(settings).toContain("Voice and the scoring standard are optional for");
    expect(settings).toContain('"review_loop": { "max_rounds": 3 }');
    const status = JSON.parse(
      (await run(["setup", "status", "--project", FIXTURE, "--json"])).out,
    ) as {
      standard: { title: string; bars: { id: string; kind: string }[]; chosen_by_person: boolean };
    };
    expect(status.standard).toMatchObject({
      title: "Demo standard: craft and reach",
      chosen_by_person: false,
    });
    expect(status.standard.bars.map((b) => `${b.id}:${b.kind}`)).toEqual([
      "craft:craft",
      "reach:performance",
    ]);
    // The sample project has no goal on record, so there is nothing to propose a standard from.
    const assist = await run([
      "setup",
      "assist",
      "standard",
      "--story",
      STORY,
      "--dry-run",
      "--project",
      FIXTURE,
      "--json",
    ]);
    expect(assist.code).toBe(3);
    expect(JSON.parse(assist.out)).toMatchObject({ ok: false, error: { code: "goal_missing" } });
    // Choosing a standard needs a proposal first, at a terminal or not; the refusal says how to get one.
    const world = makeWorld();
    world.human.interactive = false;
    const choose = await run(["setup", "standard"], world);
    expect(choose.code).toBe(3);
    expect(choose.err).toContain("bungo setup assist standard");
  });

  test("next against the sample project, as text and as one JSON document", async () => {
    const text = await run(["next", "--story", STORY, "--project", FIXTURE]);
    expect(text.code).toBe(0);
    expect(text.out).toContain("stage: topic");
    // No draft round yet: the first line is the draft loop's, and the staged
    // path names its next role without a command to run (D-29).
    expect(text.out.split("\n")[0]).toContain("Next: bungo draft --story demo-story");
    expect(text.out).toContain(
      "Staged path, once there is a draft round: the researcher for stage topic.",
    );
    expect(text.out).not.toContain("Run: bungo run");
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
      staged_path: {
        offered: false,
        command: "bungo run topic --story demo-story --role researcher",
      },
      draft: { command: "bungo draft --story demo-story" },
      lock: { status: "ok" },
    });
    expect("command" in (json["next_action"] as object)).toBe(false);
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
    expect(result.err).toContain("Nobody is at a terminal here");
  });
});
