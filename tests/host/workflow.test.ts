import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { cmdAccept, cmdDraft, cmdNext } from "../../src/host/commands.ts";
import { RUN_ENV } from "../../src/host/human.ts";
import {
  draftAgent,
  makeWorld,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  type World,
} from "../helpers.ts";

// Synthetic fixtures only: the series, the stories, the styles and every
// word a person "said" here are made up for these tests.

let world: World;
beforeEach(() => {
  world = makeWorld();
});
afterEach(() => world.cleanup());

const SERIES = "daily-short";
const WORKFLOW = (): string =>
  path.join(world.root, "story-ledger", "workflows", "series", `${SERIES}.json`);

async function cli(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(
    [...argv, "--project", world.root],
    world.deps,
    (l) => out.push(l),
    (l) => err.push(l),
  );
  return { code, out: out.join("\n"), err: err.join("\n") };
}

async function json(argv: string[]): Promise<Record<string, unknown>> {
  const result = await cli([...argv, "--json"]);
  return JSON.parse(result.out) as Record<string, unknown>;
}

const SOURCE = {
  kind: "relayed",
  channel: "relay",
  said_at: "chat",
  words_sha256: "0".repeat(64),
  recorded_by: "bungo-host",
};

function copyAccepted(id: string): Record<string, unknown> {
  return {
    type: "acceptance",
    id,
    stage: "copy",
    draft: "",
    round: 0,
    variant: "",
    piece: {
      kind: "own-text",
      sha256: "a".repeat(64),
      bytes: 10,
      from: "copy.md",
      copy: "copy.md",
    },
    verbatim: "That is the copy.",
    bound_sha256: "",
    output: "",
    source: SOURCE,
    recorded_at: "2026-01-01T00:00:00.000Z",
  };
}

function rewrite(id: string, style: string, frames: boolean): Record<string, unknown> {
  return {
    type: "rewrite",
    id,
    style,
    align_to: null,
    base: { draft: "", variant: "own-text" },
    script: { scenes: 5, timing_seconds: "60" },
    alignment: null,
    ...(frames
      ? {
          cinematography: {
            pairing_digest: "p",
            routes: {
              writer: { kind: "k", model: "m", effort: "e" },
              cinematographer: { kind: "k", model: "m", effort: "e" },
              reviewer: { kind: "k", model: "m", effort: "e" },
            },
            vfx_techniques: [],
            reference_images: [],
            shot_book: {
              lock_cards: { path: "cards.json", sha256: "c".repeat(64) },
              transition_kinds: [],
              frames: 5,
              frame_sheet_sha256: "f".repeat(64),
            },
          },
        }
      : {}),
    runs: [],
    evidence: `story-roadmap/runs/${id}`,
  };
}

function writeStory(id: string, records: Record<string, unknown>[]): void {
  fs.writeFileSync(
    path.join(world.root, "story-ledger", "stories", `${id}.json`),
    JSON.stringify(
      { schema: "bungo-story/v1", id, series: SERIES, status: "active", revision: 1, records },
      null,
      2,
    ),
  );
}

/** Three past pieces of the series: copy -> rewrite (with a frame sheet) -> production. */
function pastPieces(): void {
  for (const id of ["ep-1", "ep-2", "ep-3"])
    writeStory(id, [
      copyAccepted(`acceptance-${id}`),
      rewrite(`rewrite-${id}`, "storyboard", true),
      {
        type: "production-handoff",
        id: `production-handoff-${id}`,
        rewrite: `rewrite-${id}`,
        design_tokens_sha256: "d".repeat(64),
        producer: "the render pipeline",
        recorded_at: "2026-01-01T00:00:00.000Z",
      },
    ]);
}

/** The quick story, moved into the series, with a real round whose variant the person accepted. */
async function fourthWithAcceptedVariant(): Promise<void> {
  const file = path.join(world.root, "story-ledger", "stories", `${QUICK}.json`);
  const story = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  fs.writeFileSync(file, JSON.stringify({ ...story, series: SERIES }, null, 2));
  await recordSetupGoal(world);
  draftAgent(world);
  await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
  await cmdAccept(world.deps, world.root, QUICK, {
    variant: "v1",
    relayedFrom: "chat",
    verbatim: "Take the first one.",
  });
}

const SKIP_WORDS = "This one is narration only, no storyboard rewrite.";

describe("bungo workflow: the process a series went through, and next recommends from it (D-63)", () => {
  test("end to end: derive, next after an accepted variant, a warning for a stage passed, a skip in the person's words kept by a re-derive", async () => {
    pastPieces();
    await fourthWithAcceptedVariant();

    // Before any workflow is on record, next is as before: nothing to run for an accepted piece.
    const before = await json(["next", "--story", QUICK]);
    expect((before["draft"] as Record<string, unknown>)["next"]).toBe("accepted");
    expect(before["recommended"]).toBeNull();
    expect(before["workflow"]).toEqual({
      recorded: false,
      derive: `bungo workflow derive --series ${SERIES}`,
    });
    expect((await cli(["next", "--story", QUICK])).out).toContain(
      `bungo workflow derive --series ${SERIES}`,
    );

    // Derive: the process is written to the series' own file, with the pieces each stage was seen in.
    const derived = await cli(["workflow", "derive", "--series", SERIES]);
    expect(derived.code).toBe(0);
    expect(fs.existsSync(WORKFLOW())).toBe(true);
    const file = JSON.parse(fs.readFileSync(WORKFLOW(), "utf8")) as {
      schema: string;
      process: { id: string; observed_in: string[] }[];
      edits: unknown[];
    };
    expect(file.schema).toBe("bungo-workflow/v1");
    expect(file.process.map((s) => s.id)).toEqual([
      "copy",
      "rewrite:storyboard",
      "cinematography",
      "frame-sheet",
      "production-handoff",
    ]);
    expect(file.process.find((s) => s.id === "rewrite:storyboard")?.observed_in).toEqual([
      "ep-1",
      "ep-2",
      "ep-3",
    ]);
    // The fourth piece is a piece too (it has accepted copy), but it never counts for itself.
    expect(file.process.find((s) => s.id === "copy")?.observed_in).toContain(QUICK);

    // A fourth piece with an accepted copy variant: next points to the rewrite, not null.
    const after = await json(["next", "--story", QUICK]);
    expect(after["recommended"]).toBe(`bungo rewrite --story ${QUICK} --style storyboard`);
    expect(after["workflow"]).toMatchObject({
      recorded: true,
      recommends: true,
      at: "copy",
      of: 3,
      next: { stage: "rewrite:storyboard", pieces: 3, observed_in: ["ep-1", "ep-2", "ep-3"] },
      passed_without: [],
    });
    // Nothing from the workflow; the staged path, which the project's goal lets start (D-102), has its own.
    expect((after["warnings"] as string[]).filter((w) => w.startsWith("Workflow"))).toEqual([]);
    const afterText = (await cli(["next", "--story", QUICK])).out;
    expect(afterText).toContain("next in the process is rewrite:storyboard: 3 of 3 past pieces");

    // A fourth piece that reached production without the series' rewrite: a warning names it and the count.
    writeStory("ep-4", [
      copyAccepted("acceptance-ep-4"),
      rewrite("rewrite-ep-4", "voiceover", false),
    ]);
    const handoff = await cli([
      "production",
      "handoff",
      "--story",
      "ep-4",
      "--rewrite",
      "rewrite-ep-4",
      "--design-tokens-sha256",
      "e".repeat(64),
      "--producer",
      "an outside tool",
    ]);
    expect(handoff.code).toBe(0);
    const passed = await json(["next", "--story", "ep-4"]);
    const warnings = passed["warnings"] as string[];
    expect(warnings.length).toBe(3);
    expect(warnings[0]).toContain("went on past rewrite:storyboard without it");
    // The other pieces on record are ep-1 to ep-3 and the quick story, which has accepted copy
    // and no rewrite yet: 3 of those 4 went through the storyboard rewrite. ep-4 never counts for itself.
    expect(warnings[0]).toContain(
      "3 of 4 past pieces of series daily-short went through it (ep-1, ep-2, ep-3)",
    );
    expect(warnings[0]).toContain("Nothing is blocked");
    expect(warnings[1]).toContain("cinematography");
    expect(warnings[2]).toContain("frame-sheet");
    expect((passed["workflow"] as Record<string, unknown>)["passed_without"]).toMatchObject([
      { stage: "rewrite:storyboard", pieces: 3 },
      { stage: "cinematography", pieces: 3 },
      { stage: "frame-sheet", pieces: 3 },
    ]);
    expect((await cli(["next", "--story", "ep-4"])).out).toContain(
      "Warning: Workflow: story ep-4 went on past rewrite:storyboard without it",
    );

    // The person's skip, relayed with their exact words, silences that warning.
    const edit = await cli([
      "workflow",
      "edit",
      "--series",
      SERIES,
      "--skip",
      "rewrite:storyboard",
      "--story",
      "ep-4",
      "--relayed-from",
      "chat",
      "--verbatim",
      SKIP_WORDS,
    ]);
    expect(edit.code).toBe(0);
    expect(edit.out).toContain(SKIP_WORDS);
    const silenced = await json(["next", "--story", "ep-4"]);
    expect((silenced["warnings"] as string[]).some((w) => w.includes("rewrite:storyboard"))).toBe(
      false,
    );
    expect((silenced["workflow"] as Record<string, unknown>)["skipped_by_person"]).toEqual([
      { stage: "rewrite:storyboard", words: SKIP_WORDS, for: "piece" },
    ]);

    // A re-derive keeps the edit, word for word, and the warning stays silenced.
    expect((await cli(["workflow", "derive", "--series", SERIES])).code).toBe(0);
    const kept = JSON.parse(fs.readFileSync(WORKFLOW(), "utf8")) as {
      edits: { words: string; change: unknown; source: { kind: string; said_at: string } }[];
      revision: number;
    };
    expect(kept.revision).toBe(3);
    expect(kept.edits).toHaveLength(1);
    expect(kept.edits[0]).toMatchObject({
      words: SKIP_WORDS,
      change: { op: "skip", stage: "rewrite:storyboard", story: "ep-4" },
      source: { kind: "relayed", said_at: "chat" },
    });
    const again = await json(["next", "--story", "ep-4"]);
    expect((again["warnings"] as string[]).some((w) => w.includes("rewrite:storyboard"))).toBe(
      false,
    );
    // The frame sheet only ever came with the storyboard rewrite here: skipping that rewrite skips it too.
    expect((again["warnings"] as string[]).some((w) => w.includes("frame-sheet"))).toBe(false);

    // The production handoff still needs a rewrite on the story's ledger, as before.
    writeStory("ep-5", [copyAccepted("acceptance-ep-5")]);
    const refused = await json([
      "production",
      "handoff",
      "--story",
      "ep-5",
      "--rewrite",
      "rewrite-ep-4",
      "--design-tokens-sha256",
      "e".repeat(64),
      "--producer",
      "an outside tool",
    ]);
    expect(refused).toMatchObject({ ok: false, exit: 2, error: { code: "unknown_rewrite" } });
    expect(readStoryOf(world, "ep-5").records).toHaveLength(1);
  });

  test("an added step outside bungo is named where it falls; show prints the process, the edits and the piece", async () => {
    pastPieces();
    await cli(["workflow", "derive", "--series", SERIES]);
    const added = await cli([
      "workflow",
      "edit",
      "--series",
      SERIES,
      "--add",
      "narration",
      "--before",
      "production-handoff",
      "--relayed-from",
      "chat",
      "--verbatim",
      "Record the voice before it goes out.",
    ]);
    expect(added.code).toBe(0);
    writeStory("ep-4", [
      copyAccepted("acceptance-ep-4"),
      rewrite("rewrite-ep-4", "storyboard", true),
    ]);
    const next = await json(["next", "--story", "ep-4"]);
    expect(next["recommended"]).toContain(
      "bungo production handoff --story ep-4 --rewrite rewrite-ep-4",
    );
    expect((next["workflow"] as Record<string, unknown>)["outside_before_next"]).toEqual([
      { stage: "narration", words: "Record the voice before it goes out." },
    ]);
    const show = await cli(["workflow", "show", "--story", "ep-4"]);
    expect(show.code).toBe(0);
    expect(show.out).toContain("narration  a step outside bungo");
    expect(show.out).toContain('"Record the voice before it goes out."');
    expect(show.out).toContain("story ep-4 is at frame-sheet");
    // Another piece's progress since the derive is reported; the edit is kept by the refresh it names.
    writeStory("ep-6", [copyAccepted("acceptance-ep-6")]);
    expect((await cli(["workflow", "show", "--series", SERIES])).out).toContain("Stale:");
  });

  test("an edit takes the person's words: refused without them, typed at a terminal, never from a run", async () => {
    pastPieces();
    await cli(["workflow", "derive", "--series", SERIES]);
    world.human.interactive = false;
    const noWords = await json(["workflow", "edit", "--series", SERIES, "--skip", "frame-sheet"]);
    expect(noWords).toMatchObject({ ok: false, exit: 3, error: { code: "needs_person" } });
    const noVerbatim = await json([
      "workflow",
      "edit",
      "--series",
      SERIES,
      "--skip",
      "frame-sheet",
      "--relayed-from",
      "chat",
    ]);
    expect(noVerbatim).toMatchObject({ ok: false, error: { code: "relay_needs_verbatim" } });
    world.deps.env[RUN_ENV] = "run-1";
    const fromRun = await json([
      "workflow",
      "edit",
      "--series",
      SERIES,
      "--skip",
      "frame-sheet",
      "--relayed-from",
      "chat",
      "--verbatim",
      "skip it",
    ]);
    expect(fromRun).toMatchObject({ ok: false, error: { code: "host_only" } });
    delete world.deps.env[RUN_ENV];
    world.human.interactive = true;
    world.human.answers = ["No frame sheets for this series any more.", "y"];
    const typed = await json(["workflow", "edit", "--series", SERIES, "--skip", "frame-sheet"]);
    expect(typed["ok"]).toBe(true);
    expect(typed["edit"]).toMatchObject({
      change: { op: "skip", stage: "frame-sheet" },
      words: "No frame sheets for this series any more.",
      source: { kind: "human" },
    });
    // Nothing was written by the refused attempts: one edit only.
    expect(
      (JSON.parse(fs.readFileSync(WORKFLOW(), "utf8")) as { edits: unknown[] }).edits,
    ).toHaveLength(1);
  });

  test("each action takes its own flags; an unknown series, a change before a derive and two changes at once are refused", async () => {
    pastPieces();
    expect(await json(["workflow", "derive", "--skip", "copy"])).toMatchObject({
      ok: false,
      error: { code: "unknown_option" },
    });
    expect(await json(["workflow", "show", "--series", "nope"])).toMatchObject({
      ok: false,
      error: { code: "unknown_series" },
    });
    expect(
      await json([
        "workflow",
        "edit",
        "--series",
        SERIES,
        "--skip",
        "copy",
        "--relayed-from",
        "chat",
        "--verbatim",
        "x",
      ]),
    ).toMatchObject({ ok: false, error: { code: "no_workflow" } });
    await cli(["workflow", "derive", "--series", SERIES]);
    expect(
      await json([
        "workflow",
        "edit",
        "--series",
        SERIES,
        "--skip",
        "copy",
        "--restore",
        "copy",
        "--relayed-from",
        "chat",
        "--verbatim",
        "x",
      ]),
    ).toMatchObject({ ok: false, error: { code: "edit_needs_one_change" } });
    expect(await json(["workflow", "frobnicate"])).toMatchObject({
      ok: false,
      error: { code: "unknown_workflow_action" },
    });
    // show without a record says how to derive one, and writes nothing.
    const none = await cli(["workflow", "show"]);
    expect(none.code).toBe(0);
    expect(none.out).toContain("bungo workflow derive");
    expect(fs.existsSync(path.join(world.root, "story-ledger", "workflows", "project.json"))).toBe(
      false,
    );
  });

  test("without a series, the project's workflow is derived from every story and next reads it", async () => {
    pastPieces();
    expect((await cli(["workflow", "derive"])).code).toBe(0);
    expect(fs.existsSync(path.join(world.root, "story-ledger", "workflows", "project.json"))).toBe(
      true,
    );
    writeStory("ep-4", [copyAccepted("acceptance-ep-4")]);
    const next = cmdNext(world.deps, world.root, "ep-4");
    expect(next.data["workflow"]).toMatchObject({ recorded: true, scope: { kind: "project" } });
    expect(next.data["recommended"]).toBe("bungo rewrite --story ep-4 --style storyboard");
  });

  test("a piece the draft loop still has work for keeps the draft loop's recommendation", async () => {
    pastPieces();
    await cli(["workflow", "derive", "--series", SERIES]);
    const next = cmdNext(world.deps, world.root, "demo-story");
    expect(next.data["recommended"]).not.toContain("bungo rewrite");
    expect(next.data["workflow"]).toMatchObject({ recorded: true, recommends: false, at: null });
  });
});

describe("the workflow record never makes next fail", () => {
  test("a record that cannot be read is a warning; next recommends what the draft loop does", async () => {
    pastPieces();
    fs.mkdirSync(path.dirname(WORKFLOW()), { recursive: true });
    fs.writeFileSync(WORKFLOW(), JSON.stringify({ schema: "something-else" }));
    writeStory("ep-4", [copyAccepted("acceptance-ep-4")]);
    const next = cmdNext(world.deps, world.root, "ep-4");
    expect(next.exit).toBe(0);
    expect(next.data["recommended"]).toBeNull();
    expect(next.data["workflow"]).toMatchObject({
      recorded: false,
      error: { code: "invalid_workflow" },
    });
    expect((next.data["warnings"] as string[])[0]).toContain("could not be read");
  });

  test("the only piece of its scope is told there is nothing to recommend from yet", async () => {
    writeStory("ep-1", [copyAccepted("acceptance-ep-1")]);
    await cli(["workflow", "derive", "--series", SERIES]);
    expect((await cli(["next", "--story", "ep-1"])).out).toContain(
      "no other piece of series daily-short is on record",
    );
  });
});

describe("review 1: what next and derive say stay true", () => {
  const acceptRewrite = (id: string, rewriteId: string): Record<string, unknown> => ({
    ...copyAccepted(id),
    stage: "script",
    piece: { kind: "rewrite", rewrite: rewriteId, script_sha256: "", tree_sha256: "" },
  });

  test("Run: is printed only when the workflow supplies recommended", async () => {
    pastPieces();
    await cli(["workflow", "derive", "--series", SERIES]);
    writeStory("ep-4", [copyAccepted("acceptance-ep-4")]);
    const runs = await cli(["next", "--story", "ep-4"]);
    expect(runs.out).toContain("Run: bungo rewrite --story ep-4 --style storyboard");
    // An accepted rewrite: next recommends its handoff itself, and the workflow line runs nothing of its own.
    writeStory("ep-5", [
      copyAccepted("acceptance-ep-5"),
      rewrite("rewrite-ep-5", "storyboard", true),
      acceptRewrite("acceptance-r-ep-5", "rewrite-ep-5"),
    ]);
    const next = cmdNext(world.deps, world.root, "ep-5");
    expect(next.data["recommended"]).not.toBeNull();
    expect(next.data["workflow"]).toMatchObject({ recommends: false });
    const line = (await cli(["next", "--story", "ep-5"])).out
      .split("\n")
      .find((l) => l.startsWith("Workflow: next in the process"));
    expect(line).toBeDefined();
    expect(line).not.toContain("Run:");
    expect(line).toContain("It is what next recommends.");
  });

  test("derive moves an unreadable record aside, says so, and writes a fresh one", async () => {
    pastPieces();
    fs.mkdirSync(path.dirname(WORKFLOW()), { recursive: true });
    fs.writeFileSync(WORKFLOW(), "{ not json");
    const result = await cli(["workflow", "derive", "--series", SERIES]);
    expect(result.code).toBe(0);
    expect(result.out).toContain("Moved aside:");
    const aside = fs
      .readdirSync(path.dirname(WORKFLOW()))
      .filter((f) => f.startsWith(`${SERIES}.json.unreadable-`));
    expect(aside).toHaveLength(1);
    expect(fs.readFileSync(path.join(path.dirname(WORKFLOW()), aside[0] as string), "utf8")).toBe(
      "{ not json",
    );
    const record = JSON.parse(fs.readFileSync(WORKFLOW(), "utf8")) as Record<string, unknown>;
    expect(record).toMatchObject({ schema: "bungo-workflow/v1", revision: 1 });
    // A record of the wrong shape inside is moved aside the same way.
    fs.writeFileSync(WORKFLOW(), JSON.stringify({ ...record, derived: null }));
    const again = await json(["workflow", "derive", "--series", SERIES]);
    expect(again).toMatchObject({ ok: true, moved_aside: { reason: "invalid_workflow" } });
  });

  test("a record with a null part, or an unreadable story elsewhere, never fails next", async () => {
    pastPieces();
    await cli(["workflow", "derive", "--series", SERIES]);
    writeStory("ep-4", [copyAccepted("acceptance-ep-4")]);
    // Another story of the project that cannot be read: the stale check is unknown, the recommendation stands.
    fs.writeFileSync(path.join(world.root, "story-ledger", "stories", "broken.json"), "{");
    const next = cmdNext(world.deps, world.root, "ep-4");
    expect(next.data["recommended"]).toBe("bungo rewrite --story ep-4 --style storyboard");
    expect(next.data["workflow"]).toMatchObject({ recorded: true, stale: null });
    fs.rmSync(path.join(world.root, "story-ledger", "stories", "broken.json"));
    // A record whose derived part is null is refused as a record, a warning in next.
    const record = JSON.parse(fs.readFileSync(WORKFLOW(), "utf8")) as Record<string, unknown>;
    fs.writeFileSync(WORKFLOW(), JSON.stringify({ ...record, derived: null }));
    const after = cmdNext(world.deps, world.root, "ep-4");
    expect(after.exit).toBe(0);
    expect(after.data["workflow"]).toMatchObject({ error: { code: "invalid_workflow" } });
  });

  test("a stage with a space in it is quoted in the suggested skip command", async () => {
    for (const id of ["ep-1", "ep-2"])
      writeStory(id, [
        copyAccepted(`acceptance-${id}`),
        rewrite(`rewrite-${id}`, "two words", false),
      ]);
    writeStory("ep-3", [
      copyAccepted("acceptance-ep-3"),
      rewrite("rewrite-ep-3", "voiceover", false),
      {
        type: "production-handoff",
        id: "production-handoff-ep-3",
        rewrite: "rewrite-ep-3",
        design_tokens_sha256: "d".repeat(64),
        producer: "the render pipeline",
        recorded_at: "2026-01-01T00:00:00.000Z",
      },
    ]);
    writeStory("ep-0", [
      copyAccepted("acceptance-ep-0"),
      rewrite("rewrite-ep-0", "two words", false),
      {
        type: "production-handoff",
        id: "production-handoff-ep-0",
        rewrite: "rewrite-ep-0",
        design_tokens_sha256: "d".repeat(64),
        producer: "the render pipeline",
        recorded_at: "2026-01-01T00:00:00.000Z",
      },
    ]);
    await cli(["workflow", "derive", "--series", SERIES]);
    const warnings = cmdNext(world.deps, world.root, "ep-3").data["warnings"] as string[];
    expect(warnings.join("\n")).toContain('--skip "rewrite:two words" --story ep-3');
  });
});

describe("review 2: next follows the piece, show and next never fail on a bad file", () => {
  const handoff = (id: string, rewriteId: string): Record<string, unknown> => ({
    type: "production-handoff",
    id,
    rewrite: rewriteId,
    design_tokens_sha256: "d".repeat(64),
    producer: "the render pipeline",
    recorded_at: "2026-01-01T00:00:00.000Z",
  });
  const acceptRewrite = (id: string, rewriteId: string): Record<string, unknown> => ({
    ...copyAccepted(id),
    stage: "script",
    piece: { kind: "rewrite", rewrite: rewriteId, script_sha256: "", tree_sha256: "" },
  });

  test("a rewrite accepted without an accepted copy: next goes on to the build, then the release", async () => {
    pastPieces();
    for (const id of ["ep-1", "ep-2", "ep-3"]) {
      const file = path.join(world.root, "story-ledger", "stories", `${id}.json`);
      const story = JSON.parse(fs.readFileSync(file, "utf8")) as { records: unknown[] };
      story.records.push({
        type: "production-build",
        id: `build-${id}`,
        handoff: `production-handoff-${id}`,
        mode: "production",
        recorded_at: "2026-01-01T00:00:00.000Z",
      });
      fs.writeFileSync(file, JSON.stringify(story, null, 2));
    }
    await cli(["workflow", "derive", "--series", SERIES]);
    const round = {
      type: "draft",
      id: "draft-1",
      round: 1,
      recorded_at: "2026-01-01T00:00:00.000Z",
    };
    const r = {
      ...rewrite("rewrite-ep-4", "storyboard", true),
      base: { draft: "draft-1", variant: "v1" },
    };
    const records = [
      round,
      r,
      acceptRewrite("acceptance-r-ep-4", "rewrite-ep-4"),
      handoff("h-ep-4", "rewrite-ep-4"),
    ];
    writeStory("ep-4", records);
    const next = cmdNext(world.deps, world.root, "ep-4");
    expect(next.data["recommended"]).toContain(
      "bungo production build --story ep-4 --handoff h-ep-4",
    );
    expect(next.data["workflow"]).toMatchObject({ at: "production-handoff", recommends: true });
    writeStory("ep-4", [
      ...records,
      {
        type: "production-build",
        id: "b-ep-4",
        handoff: "h-ep-4",
        mode: "production",
        recorded_at: "2026-01-01T00:00:00.000Z",
      },
    ]);
    // The past pieces were never released: nothing is left, and nothing is recommended from the workflow.
    expect(cmdNext(world.deps, world.root, "ep-4").data["workflow"]).toMatchObject({
      at: "production-build",
      next: null,
    });
  });

  test("next names next's own recommendation when the workflow's next stage is another one", async () => {
    pastPieces();
    await cli(["workflow", "derive", "--series", SERIES]);
    writeStory("ep-5", [
      copyAccepted("acceptance-ep-5"),
      rewrite("rewrite-ep-5", "voiceover", false),
      acceptRewrite("acceptance-r-ep-5", "rewrite-ep-5"),
    ]);
    const out = (await cli(["next", "--story", "ep-5"])).out;
    const line = out.split("\n").find((l) => l.startsWith("Workflow: next in the process"));
    expect(line).toContain("Workflow: next in the process is rewrite:storyboard");
    expect(line).toContain(
      "Not now: next recommends bungo production handoff --story ep-5 --rewrite rewrite-ep-5",
    );
    expect(line).not.toContain("Run:");
  });

  test("show with a story that cannot be read reports stale as unknown and does not fail", async () => {
    pastPieces();
    await cli(["workflow", "derive", "--series", SERIES]);
    fs.writeFileSync(path.join(world.root, "story-ledger", "stories", "broken.json"), "{");
    const shown = await json(["workflow", "show", "--series", SERIES]);
    expect(shown).toMatchObject({ ok: true, stale: null });
  });

  test("a malformed optional part of a stage is refused as a record: a warning in next, never a crash", async () => {
    pastPieces();
    await cli(["workflow", "derive", "--series", SERIES]);
    const record = JSON.parse(fs.readFileSync(WORKFLOW(), "utf8")) as {
      process: Record<string, unknown>[];
    };
    (record.process[1] as Record<string, unknown>)["skipped_for"] = {};
    fs.writeFileSync(WORKFLOW(), JSON.stringify(record));
    writeStory("ep-4", [copyAccepted("acceptance-ep-4")]);
    const next = cmdNext(world.deps, world.root, "ep-4");
    expect(next.exit).toBe(0);
    expect(next.data["workflow"]).toMatchObject({ error: { code: "invalid_workflow" } });
  });

  test("the warning for a record that is not JSON names the derive that mends it, with its scope", async () => {
    pastPieces();
    fs.mkdirSync(path.dirname(WORKFLOW()), { recursive: true });
    fs.writeFileSync(WORKFLOW(), "{ not json");
    writeStory("ep-4", [copyAccepted("acceptance-ep-4")]);
    const next = cmdNext(world.deps, world.root, "ep-4");
    expect(next.data["workflow"]).toMatchObject({
      error: { code: "invalid_json" },
      derive: `bungo workflow derive --series ${SERIES}`,
    });
    expect((next.data["warnings"] as string[])[0]).toContain(
      `bungo workflow derive --series ${SERIES} moves story-ledger/workflows/series/${SERIES}.json aside`,
    );
  });

  test("the values of --add, --after and --before are quoted in the command an edit suggests", async () => {
    for (const id of ["ep-1", "ep-2"])
      writeStory(id, [
        copyAccepted(`acceptance-${id}`),
        rewrite(`rewrite-${id}`, "two words", false),
      ]);
    await cli(["workflow", "derive", "--series", SERIES]);
    world.human.interactive = false;
    const after = await json([
      "workflow",
      "edit",
      "--series",
      SERIES,
      "--add",
      "voice session",
      "--after",
      "rewrite:two words",
    ]);
    expect(JSON.stringify(after)).toContain(
      '--add \\"voice session\\" --after \\"rewrite:two words\\"',
    );
    const before = await json([
      "workflow",
      "edit",
      "--series",
      SERIES,
      "--add",
      "voice session",
      "--before",
      "rewrite:two words",
    ]);
    expect(JSON.stringify(before)).toContain('--before \\"rewrite:two words\\"');
  });
});

describe("review 3: what next and show say stay true", () => {
  const handoff = (id: string, rewriteId: string): Record<string, unknown> => ({
    type: "production-handoff",
    id,
    rewrite: rewriteId,
    design_tokens_sha256: "d".repeat(64),
    producer: "the render pipeline",
    recorded_at: "2026-01-01T00:00:00.000Z",
  });
  const acceptRewrite = (id: string, rewriteId: string): Record<string, unknown> => ({
    ...copyAccepted(id),
    stage: "script",
    piece: { kind: "rewrite", rewrite: rewriteId, script_sha256: "", tree_sha256: "" },
  });

  test("after a skip of the only rewrite, next recommends no handoff it cannot run and says what is missing", async () => {
    pastPieces();
    await cli(["workflow", "derive", "--series", SERIES]);
    writeStory("ep-4", [copyAccepted("acceptance-ep-4")]);
    world.human.interactive = false;
    await cli([
      "workflow",
      "edit",
      "--series",
      SERIES,
      "--skip",
      "rewrite:storyboard",
      "--story",
      "ep-4",
      "--relayed-from",
      "chat",
      "--verbatim",
      "No storyboard for this one.",
    ]);
    const next = cmdNext(world.deps, world.root, "ep-4");
    expect(next.data["recommended"]).toBeNull();
    expect(next.data["workflow"]).toMatchObject({
      recommends: false,
      next: {
        stage: "production-handoff",
        command: null,
        missing: { record: "rewrite", skipped: ["rewrite:storyboard"] },
      },
    });
    const out = (await cli(["next", "--story", "ep-4"])).out;
    expect(out).not.toContain("<rewrite id>");
    const workflowLines = out.split("\n").filter((l) => l.startsWith("Workflow:"));
    expect(workflowLines.join("\n")).not.toContain("Run:");
    const line = out.split("\n").find((l) => l.startsWith("Workflow: next in the process"));
    expect(line).toContain(
      "No command: story ep-4 has no rewrite on its chain for it to name; the person skipped rewrite:storyboard.",
    );
  });

  test("a rewrite accepted without accepted copy draws no warning about copy", async () => {
    pastPieces();
    await cli(["workflow", "derive", "--series", SERIES]);
    writeStory("ep-4", [
      { type: "draft", id: "draft-1", round: 1, recorded_at: "2026-01-01T00:00:00.000Z" },
      { ...rewrite("rewrite-ep-4", "storyboard", true), base: { draft: "draft-1", variant: "v1" } },
      acceptRewrite("acceptance-r-ep-4", "rewrite-ep-4"),
      handoff("h-ep-4", "rewrite-ep-4"),
    ]);
    const next = cmdNext(world.deps, world.root, "ep-4");
    expect(next.data["workflow"]).toMatchObject({ at: "production-handoff", passed_without: [] });
    expect((next.data["warnings"] as string[]).join("\n")).not.toContain("went on past copy");
  });

  test("show says in text when whether the record is stale is unknown", async () => {
    pastPieces();
    await cli(["workflow", "derive", "--series", SERIES]);
    fs.writeFileSync(path.join(world.root, "story-ledger", "stories", "broken.json"), "{");
    const shown = await cli(["workflow", "show", "--series", SERIES]);
    expect(shown.code).toBe(0);
    expect(shown.out).toContain(
      "Workflow: whether other pieces' records changed since it was derived is unknown: a story of the project could not be read.",
    );
  });

  test("the warning for a record that is not a workflow record ends once and names the derive once", async () => {
    pastPieces();
    fs.mkdirSync(path.dirname(WORKFLOW()), { recursive: true });
    fs.writeFileSync(WORKFLOW(), JSON.stringify({ schema: "something-else" }));
    writeStory("ep-4", [copyAccepted("acceptance-ep-4")]);
    const warning = (cmdNext(world.deps, world.root, "ep-4").data["warnings"] as string[])[0] ?? "";
    expect(warning).not.toContain("..");
    expect(warning.split("bungo workflow derive")).toHaveLength(2);
    expect(warning).toContain(
      `bungo workflow derive --series ${SERIES} moves story-ledger/workflows/series/${SERIES}.json aside`,
    );
    // The same for a file that is not JSON.
    fs.writeFileSync(WORKFLOW(), "{ not json");
    const notJson = (cmdNext(world.deps, world.root, "ep-4").data["warnings"] as string[])[0] ?? "";
    expect(notJson).not.toContain("..");
    expect(notJson.split("bungo workflow derive")).toHaveLength(2);
  });
});

describe("a record stored before 0.23.0 is read as this release reads it (D-70)", () => {
  /** A step the person added as video-prompt under 0.22.x, stored as 0.22.1 wrote it: no kind. */
  async function legacyRecord(): Promise<void> {
    pastPieces();
    await cli(["workflow", "derive", "--series", SERIES]);
    const added = await cli([
      "workflow",
      "edit",
      "--series",
      SERIES,
      "--add",
      "video-prompt",
      "--before",
      "production-handoff",
      "--relayed-from",
      "chat",
      "--verbatim",
      "We paste the prompt into the video tool by hand.",
    ]);
    expect(added.code).toBe(0);
    const record = JSON.parse(fs.readFileSync(WORKFLOW(), "utf8")) as {
      edits: { change: Record<string, unknown> }[];
      process: Record<string, unknown>[];
    };
    for (const edit of record.edits) delete edit.change["kind"];
    for (const stage of record.process)
      if (stage["id"] === "video-prompt") stage["kind"] = "outside-bungo";
    fs.writeFileSync(WORKFLOW(), JSON.stringify(record, null, 2));
  }
  const ours = "video-prompt (outside bungo)";
  const relay = (words: string): string[] => ["--relayed-from", "chat", "--verbatim", words];
  const stored = (): { process: Record<string, any>[]; dormant_edits: string[] } =>
    JSON.parse(fs.readFileSync(WORKFLOW(), "utf8"));

  test("show, skip, restore and add with an anchor name the person's step before any derive", async () => {
    await legacyRecord();
    const show = await cli(["workflow", "show", "--series", SERIES]);
    expect(show.code).toBe(0);
    expect(show.out).toContain(`${ours}  a step outside bungo`);
    // The edits list names the person's step as the process does (D-71).
    expect(show.out).toContain(`add ${ours} before production-handoff`);
    expect(show.out).not.toContain("add video-prompt before");
    // bungo's own stage is not in this process: a skip of it is refused, never put on the person's step.
    expect(
      await json(["workflow", "edit", "--series", SERIES, "--skip", "video-prompt", ...relay("x")]),
    ).toMatchObject({ ok: false, error: { code: "unknown_stage" } });

    const skip = await json([
      "workflow",
      "edit",
      "--series",
      SERIES,
      "--skip",
      ours,
      ...relay("Not this month."),
    ]);
    expect(skip["ok"]).toBe(true);
    expect(stored().dormant_edits).toEqual([]);
    expect(stored().process.find((s) => s["id"] === ours)?.["skipped"]).toMatchObject({
      words: "Not this month.",
    });

    const add = await json([
      "workflow",
      "edit",
      "--series",
      SERIES,
      "--add",
      "upload",
      "--after",
      ours,
      ...relay("Then we upload what comes back."),
    ]);
    expect(add["ok"]).toBe(true);
    const ids = stored().process.map((s) => s["id"]);
    expect(ids.indexOf("upload")).toBe(ids.indexOf(ours) + 1);
    expect(stored().process.find((s) => s["id"] === "upload")?.["added"]).not.toHaveProperty(
      "anchor_missing",
    );

    // Pieces with bungo's own prompts: derived again, the skip stays on the person's step.
    for (const id of ["ep-1", "ep-2", "ep-3"]) {
      const file = path.join(world.root, "story-ledger", "stories", `${id}.json`);
      const story = JSON.parse(fs.readFileSync(file, "utf8")) as { records: unknown[] };
      story.records.splice(2, 0, {
        type: "video-prompt",
        id: `video-prompt-${id}`,
        rewrite: `rewrite-${id}`,
        style: "storyboard",
        label: null,
        total_seconds: 10,
        sections: [],
        cards: [],
        art_direction: null,
        script_sha256: "s".repeat(64),
        prompt_sha256: "p".repeat(64),
        json_sha256: "j".repeat(64),
        evidence: `story-roadmap/stories/${id}/evidence/video-prompts/video-prompt-${id}`,
        recorded_at: "2026-01-01T00:00:00.000Z",
      });
      fs.writeFileSync(file, JSON.stringify(story, null, 2));
    }
    expect((await cli(["workflow", "derive", "--series", SERIES])).code).toBe(0);
    const derived = stored();
    expect(derived.process.find((s) => s["id"] === "video-prompt")).toMatchObject({
      kind: "video-prompt",
    });
    expect(derived.process.find((s) => s["id"] === "video-prompt")?.["skipped"]).toBeUndefined();
    expect(derived.process.find((s) => s["id"] === ours)?.["skipped"]).toMatchObject({
      words: "Not this month.",
    });

    const restore = await json([
      "workflow",
      "edit",
      "--series",
      SERIES,
      "--restore",
      ours,
      ...relay("Back on."),
    ]);
    expect(restore["ok"]).toBe(true);
    expect(stored().process.find((s) => s["id"] === ours)?.["skipped"]).toBeUndefined();
  });

  test("a person's own steps named video-prompt and video-prompt (outside bungo) stay two steps, on load and on every derive (D-73)", async () => {
    pastPieces();
    await cli(["workflow", "derive", "--series", SERIES]);
    for (const args of [
      ["--add", ours, "--before", "production-handoff", ...relay("We check the frames by eye.")],
      ["--add", "video-prompt", "--after", ours, ...relay("Then we paste the prompt by hand.")],
    ])
      expect((await cli(["workflow", "edit", "--series", SERIES, ...args])).code).toBe(0);
    // Stored as 0.22.1 wrote it: no kind on any edit, the skip of the
    // person's "video-prompt" added by hand as 0.22.1 recorded it.
    const record = JSON.parse(fs.readFileSync(WORKFLOW(), "utf8")) as {
      edits: Record<string, any>[];
      process: Record<string, unknown>[];
    };
    for (const edit of record.edits) delete edit["change"]["kind"];
    const added = record.edits[1] as Record<string, any>;
    added["change"]["stage"] = "video-prompt";
    record.edits.push({
      ...added,
      id: `${String(added["id"])}-skip`,
      change: { op: "skip", stage: "video-prompt" },
      words: "Not now.",
    });
    record.process = record.process.filter(
      (stage) => !String(stage["id"]).startsWith("video-prompt"),
    );
    fs.writeFileSync(WORKFLOW(), JSON.stringify(record, null, 2));
    const second = "video-prompt (outside bungo 2)";
    const check = (): void => {
      const steps = stored().process;
      const ids = steps.map((s) => s["id"]);
      expect(ids.filter((id) => String(id).startsWith("video-prompt"))).toEqual([ours, second]);
      expect(ids.indexOf(second)).toBe(ids.indexOf(ours) + 1);
      expect(steps.find((s) => s["id"] === ours)?.["skipped"]).toBeUndefined();
      expect(steps.find((s) => s["id"] === second)?.["skipped"]).toMatchObject({
        words: "Not now.",
      });
      expect(steps.find((s) => s["id"] === second)?.["added"]).not.toHaveProperty("anchor_missing");
      expect(stored().dormant_edits).toEqual([]);
    };
    const show = await cli(["workflow", "show", "--series", SERIES]);
    expect(show.code).toBe(0);
    expect(show.out).toContain(`add ${second} after ${ours}`);
    expect(show.out).toContain(`skip ${second}`);
    // A new edit on the loaded record writes it as this release reads it.
    expect(
      (
        await cli([
          "workflow",
          "edit",
          "--series",
          SERIES,
          "--add",
          "upload",
          "--after",
          second,
          ...relay("Then we upload it."),
        ])
      ).code,
    ).toBe(0);
    check();
    expect((await cli(["workflow", "derive", "--series", SERIES])).code).toBe(0);
    check();
    expect((await cli(["workflow", "derive", "--series", SERIES])).code).toBe(0);
    check();
  });

  test("an old edit with a part of the wrong type is refused as a record: a warning in next, a fresh derive, never a crash (D-71)", async () => {
    await legacyRecord();
    const record = JSON.parse(fs.readFileSync(WORKFLOW(), "utf8")) as {
      edits: { change: Record<string, unknown> }[];
    };
    const edit = record.edits[0];
    if (edit === undefined) throw new Error("no edit");
    edit.change["before"] = undefined;
    edit.change["after"] = null;
    fs.writeFileSync(WORKFLOW(), JSON.stringify(record, null, 2));
    writeStory("ep-4", [copyAccepted("acceptance-ep-4")]);
    const next = cmdNext(world.deps, world.root, "ep-4");
    expect(next.exit).toBe(0);
    expect(next.data["workflow"]).toMatchObject({ error: { code: "invalid_workflow" } });
    expect(await json(["workflow", "show", "--series", SERIES])).toMatchObject({
      ok: false,
      error: { code: "invalid_workflow" },
    });
    expect((await cli(["workflow", "derive", "--series", SERIES])).code).toBe(0);
  });
});
