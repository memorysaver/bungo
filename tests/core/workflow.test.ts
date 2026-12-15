import { execFileSync } from "node:child_process";
import { describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import type { LedgerRecord, Story } from "../../src/core/next.ts";
import {
  applyEdits,
  arg,
  buildRecord,
  checkChange,
  derive,
  flag,
  observePiece,
  parseStage,
  staleFor,
  stageCommand,
  viewPiece,
  type WorkflowEdit,
  type WorkflowScope,
} from "../../src/core/workflow.ts";

// Synthetic records only: every id, style and word here is made up for the test.

const SOURCE = {
  kind: "relayed",
  channel: "relay",
  said_at: "chat",
  words_sha256: "0".repeat(64),
  recorded_by: "bungo-host",
} as const;

function copyAccepted(id: string): LedgerRecord {
  return {
    type: "acceptance",
    id,
    stage: "copy",
    draft: "draft-1",
    round: 1,
    variant: "v1",
    piece: { kind: "variant" },
    verbatim: "That one.",
    bound_sha256: "",
    output: "",
    source: SOURCE,
    recorded_at: "2026-01-01T00:00:00.000Z",
  } as LedgerRecord;
}

function rewrite(id: string, style: string, shot: "plain" | "camera" | "frames"): LedgerRecord {
  return {
    type: "rewrite",
    id,
    style,
    align_to: null,
    base: { draft: "draft-1", variant: "v1" },
    script: { scenes: 5, timing_seconds: "60" },
    alignment: null,
    ...(shot === "plain"
      ? {}
      : {
          cinematography: {
            pairing_digest: "p",
            routes: {
              writer: { kind: "k", model: "m", effort: "e" },
              cinematographer: { kind: "k", model: "m", effort: "e" },
              reviewer: { kind: "k", model: "m", effort: "e" },
            },
            vfx_techniques: [],
            reference_images: [],
            ...(shot === "frames"
              ? {
                  shot_book: {
                    lock_cards: { path: "cards.json", sha256: "c".repeat(64) },
                    transition_kinds: [],
                    frames: 5,
                    frame_sheet_sha256: "f".repeat(64),
                  },
                }
              : {}),
          },
        }),
    runs: [],
    evidence: `story-roadmap/runs/${id}`,
  } as LedgerRecord;
}

function production(type: string, id: string, extra: Record<string, unknown> = {}): LedgerRecord {
  return { type, id, recorded_at: "2026-01-01T00:00:00.000Z", ...extra } as LedgerRecord;
}

/** A draft round: the copy acceptances in these fixtures accept its v1. */
function round(id = "draft-1"): LedgerRecord {
  return { type: "draft", id, round: 1, recorded_at: "2026-01-01T00:00:00.000Z" } as LedgerRecord;
}

/** A story; its first draft round is put in front when its records name one and lack it. */
function piece(id: string, records: LedgerRecord[], series = "weekly"): Story {
  const needsRound =
    records.some((r) => r.type === "acceptance" && (r as { draft?: string }).draft === "draft-1") &&
    !records.some((r) => r.type === "draft");
  return {
    schema: "bungo-story/v1",
    id,
    series,
    status: "active",
    revision: 1,
    records: needsRound ? [round(), ...records] : records,
  };
}

/** A past piece that went copy -> rewrite (with a frame sheet) -> production. */
function fullPiece(id: string): Story {
  return piece(id, [
    copyAccepted(`acceptance-${id}`),
    rewrite(`rewrite-${id}`, "storyboard", "frames"),
    production("production-handoff", `handoff-${id}`, { rewrite: `rewrite-${id}` }),
    production("production-build", `build-${id}`, { handoff: `handoff-${id}`, mode: "production" }),
    production("production-release", `release-${id}`, { build: `build-${id}` }),
  ]);
}

const SERIES: WorkflowScope = { kind: "series", id: "weekly" };
const AT = "2026-02-01T00:00:00.000Z";
const PAST = [fullPiece("ep-1"), fullPiece("ep-2"), fullPiece("ep-3")];

function edit(id: string, change: WorkflowEdit["change"], words: string): WorkflowEdit {
  return { id, change, words, source: SOURCE, recorded_at: AT };
}

describe("a piece's stages come from its own records", () => {
  test("accepted copy, a finished rewrite by style, cinematography, the frame sheet and production", () => {
    expect(observePiece(fullPiece("ep-1")).stages).toEqual([
      { stage: "copy", record: "acceptance-ep-1" },
      { stage: "rewrite:storyboard", record: "rewrite-ep-1" },
      { stage: "cinematography", record: "rewrite-ep-1", style: "storyboard" },
      { stage: "frame-sheet", record: "rewrite-ep-1", style: "storyboard" },
      { stage: "production-handoff", record: "handoff-ep-1" },
      { stage: "production-build", record: "build-ep-1" },
      { stage: "production-release", record: "release-ep-1" },
    ]);
  });

  test("an acceptance that is not the person's, or a rewrite with no script, is no stage", () => {
    const notPerson = { ...copyAccepted("a-1"), source: { kind: "replay" } } as LedgerRecord;
    const unfinished = { ...rewrite("r-1", "storyboard", "plain"), script: null } as LedgerRecord;
    expect(observePiece(piece("x", [notPerson, unfinished])).stages).toEqual([]);
  });

  test("an accepted rewrite is its own stage, apart from accepted copy", () => {
    const acceptedRewrite = {
      ...copyAccepted("a-2"),
      stage: "script",
      piece: { kind: "rewrite", rewrite: "r-1", script_sha256: "", tree_sha256: "" },
    } as LedgerRecord;
    expect(
      observePiece(piece("x", [rewrite("r-1", "storyboard", "plain"), acceptedRewrite])).stages.map(
        (s) => s.stage,
      ),
    ).toEqual(["rewrite:storyboard", "rewrite-accepted"]);
  });
});

describe("derive: the process the pieces went through, deterministic and explained", () => {
  test("every stage is listed in order with the pieces it was seen in", () => {
    const derived = derive(PAST, SERIES, AT);
    expect(derived.stages.map((s) => s.id)).toEqual([
      "copy",
      "rewrite:storyboard",
      "cinematography",
      "frame-sheet",
      "production-handoff",
      "production-build",
      "production-release",
    ]);
    for (const stage of derived.stages) {
      expect(stage.observed_in).toEqual(["ep-1", "ep-2", "ep-3"]);
      expect(stage.pieces).toBe(3);
    }
    expect(derived.stages.find((s) => s.id === "frame-sheet")?.styles).toEqual({ storyboard: 3 });
    expect(derived.pieces.map((p) => p.story)).toEqual(["ep-1", "ep-2", "ep-3"]);
  });

  test("the same stories give the same derivation, in any order", () => {
    const one = derive(PAST, SERIES, AT);
    const two = derive([...PAST].reverse(), SERIES, AT);
    expect(two).toEqual(one);
  });

  test("a series counts its own stories; a cancelled story and a story with no stage are no pieces", () => {
    const other = { ...fullPiece("other-1"), series: "monthly" } as Story;
    const cancelled = { ...fullPiece("ep-9"), status: "cancelled" } as Story;
    const empty = piece("ep-0", []);
    const derived = derive([...PAST, other, cancelled, empty], SERIES, AT);
    expect(derived.pieces.map((p) => p.story)).toEqual(["ep-1", "ep-2", "ep-3"]);
    const project = derive([...PAST, other], { kind: "project" }, AT);
    expect(project.pieces.map((p) => p.story)).toEqual(["ep-1", "ep-2", "ep-3", "other-1"]);
  });

  test("a stage seen in one piece only is in the process with its count: there is no threshold", () => {
    const odd = piece("ep-4", [copyAccepted("a-4"), rewrite("r-4", "voiceover", "plain")]);
    const derived = derive([...PAST, odd], SERIES, AT);
    const voiceover = derived.stages.find((s) => s.id === "rewrite:voiceover");
    expect(voiceover).toMatchObject({ pieces: 1, observed_in: ["ep-4"] });
    expect(derived.stages.find((s) => s.id === "copy")?.pieces).toBe(4);
  });
});

describe("edits: the person's change and their words, kept through every derive", () => {
  const derived = derive(PAST, SERIES, AT);

  test("skip, restore and add after or before, applied in order; a later edit wins", () => {
    const { process } = applyEdits(derived.stages, [
      edit(
        "e1",
        { op: "add", stage: "narration", after: "frame-sheet" },
        "Narration goes after the frames.",
      ),
      edit("e2", { op: "skip", stage: "production-build" }, "We stopped tracking builds."),
      edit(
        "e3",
        { op: "add", stage: "storyboard-review", before: "rewrite:storyboard" },
        "Review first.",
      ),
      edit("e4", { op: "skip", stage: "cinematography" }, "No camera this time."),
      edit("e5", { op: "restore", stage: "cinematography" }, "Actually keep the camera."),
    ]);
    expect(process.map((s) => s.id)).toEqual([
      "copy",
      "storyboard-review",
      "rewrite:storyboard",
      "cinematography",
      "frame-sheet",
      "narration",
      "production-handoff",
      "production-build",
      "production-release",
    ]);
    const narration = process.find((s) => s.id === "narration");
    expect(narration).toMatchObject({
      kind: "outside-bungo",
      pieces: 0,
      added: { edit: "e1", words: "Narration goes after the frames.", after: "frame-sheet" },
    });
    expect(process.find((s) => s.id === "production-build")?.skipped).toEqual({
      edit: "e2",
      words: "We stopped tracking builds.",
    });
    expect(process.find((s) => s.id === "cinematography")?.skipped).toBeUndefined();
  });

  test("a re-derive keeps every edit: an added stage whose anchor is gone goes to the end, a skip of a missing stage waits", () => {
    const edits = [
      edit(
        "e1",
        { op: "add", stage: "narration", after: "frame-sheet" },
        "Narration after the frames.",
      ),
      edit("e2", { op: "skip", stage: "frame-sheet", story: "ep-4" }, "Not for this one."),
    ];
    const first = buildRecord(SERIES, derived, edits, 1);
    expect(first.dormant_edits).toEqual([]);
    // Later the pieces have no frame sheet any more (made-up): derive again.
    const plain = ["ep-1", "ep-2"].map((id) =>
      piece(id, [copyAccepted(`a-${id}`), rewrite(`r-${id}`, "storyboard", "plain")]),
    );
    const second = buildRecord(SERIES, derive(plain, SERIES, AT), first.edits, 2);
    expect(second.edits).toEqual(edits);
    expect(second.process.map((s) => s.id)).toEqual(["copy", "rewrite:storyboard", "narration"]);
    expect(second.process.at(-1)?.added?.anchor_missing).toBe(true);
    expect(second.dormant_edits).toEqual(["e2"]);
    // And once the stage is back, the skip applies again.
    const third = buildRecord(SERIES, derived, second.edits, 3);
    expect(third.dormant_edits).toEqual([]);
    expect(third.process.find((s) => s.id === "frame-sheet")?.skipped_for).toEqual([
      { edit: "e2", words: "Not for this one.", story: "ep-4" },
    ]);
  });

  test("a change is checked against the process before anything is recorded", () => {
    const record = buildRecord(SERIES, derived, [], 1);
    const code = (fn: () => void): string => {
      try {
        fn();
      } catch (error) {
        if (error instanceof BungoError) return error.code;
        throw error;
      }
      return "ok";
    };
    const stories = ["ep-1", "ep-2", "ep-3", "ep-4"];
    expect(code(() => checkChange(record, { op: "skip", stage: "narration" }, stories))).toBe(
      "unknown_stage",
    );
    expect(
      code(() => checkChange(record, { op: "skip", stage: "copy", story: "elsewhere" }, stories)),
    ).toBe("story_not_in_scope");
    expect(code(() => checkChange(record, { op: "restore", stage: "copy" }, stories))).toBe(
      "not_skipped",
    );
    expect(
      code(() => checkChange(record, { op: "add", stage: "copy", after: "copy" }, stories)),
    ).toBe("stage_in_process");
    expect(code(() => checkChange(record, { op: "add", stage: "narration" }, stories))).toBe(
      "add_needs_place",
    );
    expect(
      code(() => checkChange(record, { op: "add", stage: "narration", after: "voice" }, stories)),
    ).toBe("unknown_stage");
    expect(
      code(() => checkChange(record, { op: "add", stage: "narration", after: "copy" }, stories)),
    ).toBe("ok");
  });

  test("a stage id is a kind, rewrite:<style>, rewrite, or the person's own word", () => {
    expect(parseStage("frame-sheet")).toEqual({ id: "frame-sheet", kind: "frame-sheet" });
    expect(parseStage("rewrite: storyboard ")).toEqual({
      id: "rewrite:storyboard",
      kind: "rewrite",
      style: "storyboard",
    });
    expect(parseStage("rewrite")).toEqual({ id: "rewrite", kind: "rewrite", style: null });
    expect(parseStage("narration")).toEqual({ id: "narration", kind: "outside-bungo" });
    for (const bad of ["", "rewrite:", "two\nlines"])
      expect(() => parseStage(bad)).toThrowError(BungoError);
  });
});

describe("one piece against the process: what comes next and what it went on past", () => {
  const record = buildRecord(SERIES, derive(PAST, SERIES, AT), [], 1);

  test("after accepted copy, the next stage is the rewrite the past pieces went through", () => {
    const fourth = piece("ep-4", [copyAccepted("a-4")]);
    const view = viewPiece(record, fourth);
    expect(view.at).toBe("copy");
    expect(view.next).toMatchObject({
      stage: "rewrite:storyboard",
      pieces: 3,
      observed_in: ["ep-1", "ep-2", "ep-3"],
      command: "bungo rewrite --story ep-4 --style storyboard",
    });
    expect(view.passed_without).toEqual([]);
    expect(view.of).toBe(3);
  });

  test("a piece that reached production through another rewrite went on past the series' rewrite and frame sheet", () => {
    const fourth = piece("ep-4", [
      copyAccepted("a-4"),
      rewrite("r-4", "voiceover", "plain"),
      production("production-handoff", "h-4", { rewrite: "r-4" }),
    ]);
    const view = viewPiece(record, fourth);
    expect(view.at).toBe("production-handoff");
    expect(view.passed_without.map((p) => [p.stage, p.pieces])).toEqual([
      ["rewrite:storyboard", 3],
      ["cinematography", 3],
      ["frame-sheet", 3],
    ]);
    expect(view.not_in_process).toEqual(["rewrite:voiceover"]);
    expect(view.next?.stage).toBe("production-build");
    expect(view.next?.command).toContain("--handoff h-4");
  });

  test("a piece never counts for itself, also when the record was derived with it in", () => {
    const fourth = piece("ep-4", [copyAccepted("a-4"), rewrite("r-4", "voiceover", "plain")]);
    const withIt = buildRecord(SERIES, derive([...PAST, fourth], SERIES, AT), [], 1);
    const view = viewPiece(withIt, fourth);
    expect(view.of).toBe(3);
    // Its own voiceover rewrite is in no other piece, so it is not where it stands in the process.
    expect(view.not_in_process).toEqual(["rewrite:voiceover"]);
    expect(view.at).toBe("copy");
    expect(view.next).toMatchObject({ stage: "rewrite:storyboard", pieces: 3 });
    expect(view.passed_without).toEqual([]);
    // For another piece, the voiceover rewrite ep-4 went through is part of the process.
    expect(viewPiece(withIt, piece("ep-5", [copyAccepted("a-5")])).next).toMatchObject({
      stage: "rewrite:storyboard",
      pieces: 3,
    });
  });

  test("a skip by the person silences the warning, for the scope or for one piece, and next goes past it", () => {
    const fourth = piece("ep-4", [
      copyAccepted("a-4"),
      rewrite("r-4", "voiceover", "plain"),
      production("production-handoff", "h-4", { rewrite: "r-4" }),
    ]);
    const skipped = buildRecord(
      SERIES,
      record.derived,
      [
        edit(
          "e1",
          { op: "skip", stage: "rewrite:storyboard", story: "ep-4" },
          "This one is narration only.",
        ),
        edit("e2", { op: "skip", stage: "cinematography" }, "Drop the camera step for good."),
      ],
      2,
    );
    const view = viewPiece(skipped, fourth);
    // The frame sheet of this series came only with the storyboard rewrite, skipped for ep-4: skipped with it.
    expect(view.passed_without.map((p) => p.stage)).toEqual([]);
    expect(view.skipped_by_person).toEqual([
      { stage: "rewrite:storyboard", words: "This one is narration only.", for: "piece" },
      { stage: "cinematography", words: "Drop the camera step for good.", for: "scope" },
    ]);
    // The per-piece skip is for ep-4 only.
    const fifth = piece("ep-5", [copyAccepted("a-5")]);
    expect(viewPiece(skipped, fifth).next?.stage).toBe("rewrite:storyboard");
  });

  test("a step outside bungo is named before the next stage, never warned about", () => {
    const added = buildRecord(
      SERIES,
      record.derived,
      [
        edit(
          "e1",
          { op: "add", stage: "narration", before: "production-handoff" },
          "Record the voice first.",
        ),
      ],
      2,
    );
    const done = piece("ep-4", [copyAccepted("a-4"), rewrite("r-4", "storyboard", "frames")]);
    const view = viewPiece(added, done);
    expect(view.outside_before_next).toEqual([
      { stage: "narration", words: "Record the voice first." },
    ]);
    expect(view.next?.stage).toBe("production-handoff");
    expect(view.next?.command).toContain("--rewrite r-4");
    const handedOff = piece("ep-5", [
      copyAccepted("a-5"),
      rewrite("r-5", "storyboard", "frames"),
      production("production-handoff", "h-5", { rewrite: "r-5" }),
    ]);
    expect(viewPiece(added, handedOff).passed_without).toEqual([]);
  });

  test("the commands name the piece's own ids and the style the past pieces used", () => {
    const story = piece("ep-4", [copyAccepted("a-4")]);
    expect(
      stageCommand(
        { id: "frame-sheet", kind: "frame-sheet", styles: { a: 1, storyboard: 3 } },
        story,
      ),
    ).toBe("bungo rewrite --story ep-4 --style storyboard");
    expect(
      stageCommand({ id: "rewrite:two words", kind: "rewrite", style: "two words" }, story),
    ).toBe('bungo rewrite --story ep-4 --style "two words"');
    expect(stageCommand({ id: "copy", kind: "copy" }, story)).toBeNull();
    expect(stageCommand({ id: "series-bible", kind: "series-bible" }, story)).toBe(
      "bungo series draft --story ep-4",
    );
    // Review 3: a stage whose id the piece's chain does not have gets no command, never a
    // placeholder id: this piece has no production build, so there is no release to run.
    expect(
      stageCommand({ id: "production-release", kind: "production-release" }, story),
    ).toBeNull();
  });

  test("a copy accepted again: the rewrite of the earlier copy and its handoff are not this piece's now", () => {
    const records = [
      round(),
      copyAccepted("a-4"),
      rewrite("r-4", "storyboard", "frames"),
      production("production-handoff", "h-4", { rewrite: "r-4" }),
      round("draft-2"),
      { ...copyAccepted("a-4b"), draft: "draft-2" } as LedgerRecord,
    ];
    const view = viewPiece(record, piece("ep-4", records));
    expect(view.reached).toEqual(["copy"]);
    expect(view.passed_without).toEqual([]);
    expect(view.next).toMatchObject({
      stage: "rewrite:storyboard",
      command: "bungo rewrite --story ep-4 --style storyboard",
    });
    // Reopened (a round after the acceptance, not accepted yet): nothing of the chain counts.
    const reopened = viewPiece(record, piece("ep-4", records.slice(0, 5)));
    expect(reopened.reached).toEqual([]);
    expect(reopened.passed_without).toEqual([]);
    expect(reopened.next?.command).toBeNull();
  });

  test("a rewrite the person reacted to: next is that rewrite again from its script, not its handoff", () => {
    const reaction = {
      type: "reaction",
      id: "rx-4",
      stage: "copy",
      draft: "draft-1",
      round: 1,
      rewrite: "r-4",
      words: "The middle drags.",
      source: SOURCE,
    } as unknown as LedgerRecord;
    const criticised = [copyAccepted("a-4"), rewrite("r-4", "storyboard", "frames"), reaction];
    const view = viewPiece(record, piece("ep-4", criticised));
    expect(view.next).toMatchObject({
      stage: "rewrite:storyboard",
      answers_reaction: { rewrite: "r-4", reaction: "rx-4" },
      command: "bungo rewrite --story ep-4 --style storyboard --from-rewrite r-4",
    });
    // The rewrite written from it answers the reaction and is the one to hand off.
    const again = {
      ...rewrite("r-5", "storyboard", "frames"),
      base: { draft: "draft-1", variant: "v1", rewrite: "r-4" },
    } as LedgerRecord;
    const answered = viewPiece(record, piece("ep-4", [...criticised, again]));
    expect(answered.next?.answers_reaction).toBeUndefined();
    expect(answered.next?.stage).toBe("production-handoff");
    expect(answered.next?.command).toContain("--rewrite r-5");
  });

  test("a new rewrite accepted and handed off after a build: the old build is not this piece's", () => {
    const view = viewPiece(
      record,
      piece("ep-4", [
        copyAccepted("a-4"),
        rewrite("r-4", "storyboard", "frames"),
        production("production-handoff", "h-4", { rewrite: "r-4" }),
        production("production-build", "b-4", { handoff: "h-4", mode: "production" }),
        rewrite("r-5", "storyboard", "frames"),
        {
          ...copyAccepted("a-r5"),
          stage: "script",
          piece: { kind: "rewrite", rewrite: "r-5", script_sha256: "", tree_sha256: "" },
        } as LedgerRecord,
        production("production-handoff", "h-5", { rewrite: "r-5" }),
      ]),
    );
    expect(view.reached).not.toContain("production-build");
    expect(view.next?.stage).toBe("production-build");
    expect(view.next?.command).toContain("--handoff h-5");
    expect(view.next?.command).not.toContain("b-4");
  });

  test("an exploration build is not the production build stage, for a piece or a past piece", () => {
    const explored = piece("ep-4", [
      copyAccepted("a-4"),
      rewrite("r-4", "storyboard", "frames"),
      production("production-handoff", "h-4", { rewrite: "r-4" }),
      production("production-build", "x-4", { handoff: "h-4", mode: "exploration" }),
    ]);
    expect(observePiece(explored).stages.map((s) => s.stage)).not.toContain("production-build");
    const view = viewPiece(record, explored);
    expect(view.next?.stage).toBe("production-build");
    expect(view.next?.command).toContain("--handoff h-4");
  });

  test("next is what most past pieces did after the stage this piece is at: a one-off style that sorts first loses", () => {
    const oneOff = piece("ep-0", [
      copyAccepted("a-0"),
      rewrite("r-0", "animatic", "plain"),
      production("production-handoff", "h-0", { rewrite: "r-0" }),
    ]);
    const derived = derive([oneOff, ...PAST], SERIES, AT);
    const rewrites = derived.stages.filter((s) => s.kind === "rewrite").map((s) => s.id);
    expect(rewrites).toEqual(["rewrite:storyboard", "rewrite:animatic"]);
    const view = viewPiece(
      buildRecord(SERIES, derived, [], 1),
      piece("ep-4", [copyAccepted("a-4")]),
    );
    expect(view.next).toMatchObject({ stage: "rewrite:storyboard", pieces: 3, went_next: 3 });
  });

  test("a single accepted series bible is listed, and not recommended ahead of the rewrite most pieces went to", () => {
    const withBible = piece("ep-0", [
      copyAccepted("a-0"),
      { type: "series", id: "bible-0", accepted: true } as unknown as LedgerRecord,
      rewrite("r-0", "storyboard", "frames"),
    ]);
    const derived = derive([withBible, ...PAST], SERIES, AT);
    expect(derived.stages.find((s) => s.id === "series-bible")?.pieces).toBe(1);
    const view = viewPiece(
      buildRecord(SERIES, derived, [], 1),
      piece("ep-4", [copyAccepted("a-4")]),
    );
    expect(view.next).toMatchObject({ stage: "rewrite:storyboard", went_next: 3 });
    // Counts only rank: going on past the bible is still named, with its count.
    const onPast = viewPiece(
      buildRecord(SERIES, derived, [], 1),
      piece("ep-4", [copyAccepted("a-4"), rewrite("r-4", "storyboard", "frames")]),
    );
    expect(onPast.passed_without.map((p) => [p.stage, p.pieces])).toEqual([["series-bible", 1]]);
  });

  test("a style of any length or characters never breaks a derive; only a step the person names has a limit", () => {
    const long = "s".repeat(120);
    const derived = derive(
      [piece("ep-0", [copyAccepted("a-0"), rewrite("r-0", long, "plain")])],
      SERIES,
      AT,
    );
    expect(derived.stages.map((s) => s.id)).toContain(`rewrite:${long}`);
    expect(() => parseStage("n".repeat(120))).toThrowError(BungoError);
  });

  test("review 2: own text accepted again with other text: the rewrite of the earlier text is not this piece's", () => {
    const own = (id: string, sha: string): LedgerRecord =>
      ({
        ...copyAccepted(id),
        draft: "",
        round: 0,
        variant: "",
        piece: { kind: "own-text", sha256: sha.repeat(64), bytes: 1, from: "a.md", copy: "a.md" },
      }) as LedgerRecord;
    const ofOwn = (id: string): LedgerRecord =>
      ({
        ...rewrite(id, "storyboard", "frames"),
        base: { draft: "", variant: "own-text" },
      }) as LedgerRecord;
    const handoff = production("production-handoff", "h-4", { rewrite: "r-4" });
    const other = viewPiece(
      record,
      piece("ep-4", [own("a-4", "a"), ofOwn("r-4"), handoff, own("b-4", "b")]),
    );
    expect(other.reached).toEqual(["copy"]);
    expect(other.next).toMatchObject({ stage: "rewrite:storyboard" });
    expect(other.next?.command).not.toContain("r-4");
    // The same text accepted again keeps its rewrite.
    const same = viewPiece(
      record,
      piece("ep-4", [own("a-4", "a"), ofOwn("r-4"), handoff, own("c-4", "a")]),
    );
    expect(same.next?.stage).toBe("production-build");
    expect(same.next?.command).toContain("--handoff h-4");
  });

  test("review 2: a rewrite the person accepted without accepting the copy is where the piece stands", () => {
    const acceptR = (id: string, r: string): LedgerRecord =>
      ({
        ...copyAccepted(id),
        stage: "script",
        piece: { kind: "rewrite", rewrite: r, script_sha256: "", tree_sha256: "" },
      }) as LedgerRecord;
    // The draft loop is at feel (a round, no copy acceptance).
    const records = [
      round(),
      rewrite("r-4", "storyboard", "frames"),
      acceptR("ar-4", "r-4"),
      production("production-handoff", "h-4", { rewrite: "r-4" }),
    ];
    const view = viewPiece(record, piece("ep-4", records));
    expect(view.at).toBe("production-handoff");
    expect(view.next?.stage).toBe("production-build");
    expect(view.next?.command).toContain("--handoff h-4");
    // A rewrite from another variant than the accepted copy, accepted by the person.
    const fromV2 = {
      ...rewrite("r-5", "storyboard", "frames"),
      base: { draft: "draft-1", variant: "v2" },
    } as LedgerRecord;
    const other = viewPiece(
      record,
      piece("ep-5", [copyAccepted("a-5"), fromV2, acceptR("ar-5", "r-5")]),
    );
    expect(other.next?.stage).toBe("production-handoff");
    expect(other.next?.command).toContain("--rewrite r-5");
    // A new round after it reopens the copy: the accepted rewrite no longer counts.
    const reopened = viewPiece(record, piece("ep-4", [...records, round("draft-2")]));
    expect(reopened.reached).toEqual([]);
  });

  test("review 2: a reaction to the rewrite, then its handoff: next is the build", () => {
    const reaction = {
      type: "reaction",
      id: "rx-4",
      stage: "copy",
      draft: "draft-1",
      round: 1,
      rewrite: "r-4",
      words: "Reads well.",
      source: SOURCE,
    } as unknown as LedgerRecord;
    const view = viewPiece(
      record,
      piece("ep-4", [
        copyAccepted("a-4"),
        rewrite("r-4", "storyboard", "frames"),
        reaction,
        production("production-handoff", "h-4", { rewrite: "r-4" }),
      ]),
    );
    expect(view.next?.answers_reaction).toBeUndefined();
    expect(view.next?.stage).toBe("production-build");
    expect(view.next?.command).toContain("--handoff h-4");
  });

  test("review 2: a stage the person added is taken in its place, also once a piece went through it", () => {
    const withBible = piece("ep-0", [
      copyAccepted("a-0"),
      { type: "series", id: "bible-0", accepted: true } as unknown as LedgerRecord,
      rewrite("r-0", "storyboard", "frames"),
    ]);
    const added = buildRecord(
      SERIES,
      derive([withBible, ...PAST], SERIES, AT),
      [
        edit(
          "e1",
          { op: "add", stage: "series-bible", after: "copy" },
          "Every episode gets a bible first.",
        ),
      ],
      2,
    );
    const view = viewPiece(added, piece("ep-4", [copyAccepted("a-4")]));
    expect(view.next).toMatchObject({ stage: "series-bible", pieces: 1, added_by_person: true });
  });

  test("review 2: the votes are over every stage left; a one-off before the person's added stage never wins", () => {
    const withBible = piece("ep-0", [
      copyAccepted("a-0"),
      { type: "series", id: "bible-0", accepted: true } as unknown as LedgerRecord,
    ]);
    const added = buildRecord(
      SERIES,
      derive([withBible, ...PAST], SERIES, AT),
      [
        edit(
          "e1",
          { op: "add", stage: "rewrite:voiceover", after: "series-bible" },
          "A voiceover script after the bible.",
        ),
      ],
      2,
    );
    const view = viewPiece(added, piece("ep-4", [copyAccepted("a-4")]));
    // The storyboard rewrite has most votes; the person's voiceover comes before it, the bible (1 vote) never.
    expect(view.next?.stage).toBe("rewrite:voiceover");
    // Without the person's stage the storyboard rewrite wins over the bible.
    const plain = viewPiece(
      buildRecord(SERIES, derive([withBible, ...PAST], SERIES, AT), [], 1),
      piece("ep-4", [copyAccepted("a-4")]),
    );
    expect(plain.next?.stage).toBe("rewrite:storyboard");
  });

  test("review 2: a rewrite the person skipped is never recommended through its cinematography or frame sheet", () => {
    const skipped = buildRecord(
      SERIES,
      record.derived,
      [
        edit(
          "e1",
          { op: "skip", stage: "rewrite:storyboard", story: "ep-4" },
          "No storyboard for this one.",
        ),
      ],
      2,
    );
    const view = viewPiece(skipped, piece("ep-4", [copyAccepted("a-4")]));
    expect(view.next?.stage).toBe("production-handoff");
    // Review 3: there is no rewrite to hand off, so there is no command (never a placeholder id).
    expect(view.next?.command).toBeNull();
    // With another style left, its cinematography names that style.
    const voiced = piece("ep-0", [copyAccepted("a-0"), rewrite("r-0", "voiceover", "frames")]);
    const both = buildRecord(SERIES, derive([voiced, ...PAST], SERIES, AT), skipped.edits, 2);
    const left = viewPiece(
      both,
      piece("ep-4", [copyAccepted("a-4"), rewrite("r-4", "voiceover", "plain")]),
    );
    expect(left.next).toMatchObject({
      stage: "cinematography",
      pieces: 1,
      observed_in: ["ep-0"],
      command: "bungo rewrite --story ep-4 --style voiceover",
    });
    // Review 3: from copy, the storyboard pieces' camera no longer votes; they went on to the
    // handoff, which has no rewrite to name yet.
    expect(viewPiece(both, piece("ep-4", [copyAccepted("a-4")])).next).toMatchObject({
      stage: "production-handoff",
      command: null,
      missing: { record: "rewrite", skipped: ["rewrite:storyboard"] },
    });
  });

  test("review 3: a stage with no record on the piece's chain to name has no command, and says what is missing", () => {
    const skipStoryboard = edit(
      "e1",
      { op: "skip", stage: "rewrite:storyboard", story: "ep-4" },
      "No storyboard for this one.",
    );
    // The handoff: the only rewrite was skipped, so there is no rewrite id to fill in.
    const skipped = buildRecord(SERIES, record.derived, [skipStoryboard], 2);
    const handoff = viewPiece(skipped, piece("ep-4", [copyAccepted("a-4")])).next;
    expect(handoff).toMatchObject({
      stage: "production-handoff",
      command: null,
      missing: { record: "rewrite", skipped: ["rewrite:storyboard"] },
    });
    // The accepted rewrite, the same way.
    const accepting = (id: string): Story =>
      piece(id, [
        copyAccepted(`a-${id}`),
        rewrite(`r-${id}`, "storyboard", "plain"),
        {
          ...copyAccepted(`ar-${id}`),
          stage: "script",
          piece: { kind: "rewrite", rewrite: `r-${id}`, script_sha256: "", tree_sha256: "" },
        } as LedgerRecord,
      ]);
    const accepted = buildRecord(
      SERIES,
      derive([accepting("ep-1"), accepting("ep-2")], SERIES, AT),
      [skipStoryboard],
      2,
    );
    expect(viewPiece(accepted, piece("ep-4", [copyAccepted("a-4")])).next).toMatchObject({
      stage: "rewrite-accepted",
      command: null,
      missing: { record: "rewrite", skipped: ["rewrite:storyboard"] },
    });
    // The release, with the production build skipped for the piece: no build id to name.
    const noBuild = buildRecord(
      SERIES,
      record.derived,
      [
        edit(
          "e2",
          { op: "skip", stage: "production-build", story: "ep-4" },
          "We build this one elsewhere.",
        ),
      ],
      2,
    );
    const handedOff = piece("ep-4", [
      copyAccepted("a-4"),
      rewrite("r-4", "storyboard", "frames"),
      production("production-handoff", "h-4", { rewrite: "r-4" }),
    ]);
    expect(viewPiece(noBuild, handedOff).next).toMatchObject({
      stage: "production-release",
      command: null,
      missing: { record: "production-build", skipped: ["production-build"] },
    });
    // A stage whose record is on the chain has its command and nothing missing.
    const ready = viewPiece(record, handedOff).next;
    expect(ready?.command).toContain("--handoff h-4");
    expect(ready?.missing).toBeUndefined();
  });

  test("review 3: a rewrite accepted without accepted copy is no warning about copy", () => {
    const records = [
      round(),
      rewrite("r-4", "storyboard", "frames"),
      {
        ...copyAccepted("ar-4"),
        stage: "script",
        piece: { kind: "rewrite", rewrite: "r-4", script_sha256: "", tree_sha256: "" },
      } as LedgerRecord,
      production("production-handoff", "h-4", { rewrite: "r-4" }),
    ];
    const view = viewPiece(record, piece("ep-4", records));
    expect(view.at).toBe("production-handoff");
    expect(view.passed_without).toEqual([]);
    // With the copy accepted and the rewrite skipped past, the warnings still come.
    const passed = viewPiece(
      record,
      piece("ep-5", [
        copyAccepted("a-5"),
        rewrite("r-5", "voiceover", "plain"),
        production("production-handoff", "h-5", { rewrite: "r-5" }),
      ]),
    );
    expect(passed.passed_without.map((p) => p.stage)).toEqual([
      "rewrite:storyboard",
      "cinematography",
      "frame-sheet",
    ]);
  });

  test("review 3: cinematography and frame-sheet counts leave out skipped styles and the piece itself", () => {
    const skipStoryboard = edit(
      "e1",
      { op: "skip", stage: "rewrite:storyboard", story: "ep-4" },
      "No storyboard for this one.",
    );
    // Three storyboard pieces with a frame sheet, two plain voiceover pieces, one animatic with a camera.
    const storyboarded = ["ep-1", "ep-2", "ep-3"].map((id) =>
      piece(id, [copyAccepted(`a-${id}`), rewrite(`r-${id}`, "storyboard", "frames")]),
    );
    const voiced = ["ep-5", "ep-6"].map((id) =>
      piece(id, [copyAccepted(`a-${id}`), rewrite(`r-${id}`, "voiceover", "plain")]),
    );
    const animatic = piece("ep-7", [
      copyAccepted("a-7"),
      rewrite("r-7", "animatic", "camera"),
      production("production-handoff", "h-7", { rewrite: "r-7" }),
    ]);
    const mixed = buildRecord(
      SERIES,
      derive([...storyboarded, ...voiced, animatic], SERIES, AT),
      [skipStoryboard],
      2,
    );
    const view = viewPiece(mixed, piece("ep-4", [copyAccepted("a-4")]));
    // The storyboard pieces' camera no longer votes: the plain style most pieces left used wins.
    expect(view.next).toMatchObject({
      stage: "rewrite:voiceover",
      command: "bungo rewrite --story ep-4 --style voiceover",
    });
    // A piece that went on past the camera is told of the one piece whose style is left.
    const past = viewPiece(
      mixed,
      piece("ep-4", [
        copyAccepted("a-4"),
        rewrite("r-4", "voiceover", "plain"),
        production("production-handoff", "h-4", { rewrite: "r-4" }),
      ]),
    );
    expect(past.passed_without.map((p) => [p.stage, p.pieces, p.observed_in])).toEqual([
      ["rewrite:animatic", 1, ["ep-7"]],
      ["cinematography", 1, ["ep-7"]],
    ]);
    // The piece's own earlier style (from a copy it accepted again) is not a style left.
    const own = piece("ep-4", [
      round(),
      copyAccepted("a-4"),
      rewrite("r-4", "animatic", "camera"),
      round("draft-2"),
      { ...copyAccepted("a-4b"), draft: "draft-2" } as LedgerRecord,
    ]);
    const withOwn = buildRecord(
      SERIES,
      derive([...storyboarded, ...voiced, own], SERIES, AT),
      [skipStoryboard],
      2,
    );
    expect(viewPiece(withOwn, own).next).toMatchObject({
      stage: "rewrite:voiceover",
      command: "bungo rewrite --story ep-4 --style voiceover",
    });
  });

  test("stale means the other pieces' records changed, never the piece's own progress", () => {
    const fourth = piece("ep-4", [copyAccepted("a-4")]);
    const withIt = buildRecord(SERIES, derive([...PAST, fourth], SERIES, AT), [], 1);
    const moved = piece("ep-4", [copyAccepted("a-4"), rewrite("r-4", "storyboard", "plain")]);
    expect(staleFor(withIt, derive([...PAST, moved], SERIES, AT), "ep-4")).toBe(false);
    expect(staleFor(withIt, derive([...PAST, moved], SERIES, AT), null)).toBe(true);
    const another = piece("ep-5", [copyAccepted("a-5")]);
    expect(staleFor(withIt, derive([...PAST, fourth, another], SERIES, AT), "ep-4")).toBe(true);
  });
});

describe("the single-shot video prompt is a recordable stage (D-67)", () => {
  function videoPrompt(id: string, rewriteId: string): LedgerRecord {
    return {
      type: "video-prompt",
      id,
      rewrite: rewriteId,
      style: "short-gag",
      label: null,
      total_seconds: 12,
      sections: [],
      cards: [],
      art_direction: null,
      script_sha256: "s".repeat(64),
      prompt_sha256: "p".repeat(64),
      json_sha256: "j".repeat(64),
      evidence: `story-roadmap/stories/x/evidence/video-prompts/${id}`,
      recorded_at: "2026-01-01T00:00:00.000Z",
    } as LedgerRecord;
  }
  function gagPiece(id: string): Story {
    return piece(id, [
      copyAccepted(`acceptance-${id}`),
      rewrite(`rewrite-${id}`, "short-gag", "plain"),
      videoPrompt(`video-prompt-${id}`, `rewrite-${id}`),
      production("production-handoff", `handoff-${id}`, { rewrite: `rewrite-${id}` }),
    ]);
  }

  test("a prompt assembled from the current rewrite is the video-prompt stage, after the rewrite", () => {
    expect(observePiece(gagPiece("ep-1")).stages).toEqual([
      { stage: "copy", record: "acceptance-ep-1" },
      { stage: "rewrite:short-gag", record: "rewrite-ep-1" },
      { stage: "video-prompt", record: "video-prompt-ep-1" },
      { stage: "production-handoff", record: "handoff-ep-1" },
    ]);
    expect(parseStage("video-prompt")).toEqual({ id: "video-prompt", kind: "video-prompt" });
  });

  test("next recommends assembling the prompt from the piece's own rewrite", () => {
    const past = [gagPiece("ep-1"), gagPiece("ep-2"), gagPiece("ep-3")];
    const record = buildRecord(SERIES, derive(past, SERIES, AT), [], 1);
    expect(record.process.map((s) => s.id)).toEqual([
      "copy",
      "rewrite:short-gag",
      "video-prompt",
      "production-handoff",
    ]);
    const fourth = piece("ep-4", [copyAccepted("a-4"), rewrite("r-4", "short-gag", "plain")]);
    expect(viewPiece(record, fourth).next).toMatchObject({
      stage: "video-prompt",
      pieces: 3,
      command: "bungo video-prompt --story ep-4 --rewrite r-4",
    });
    // A prompt of an earlier rewrite is not this piece's now: next assembles from the new one.
    const again = piece("ep-6", [
      copyAccepted("a-6"),
      rewrite("r-6-old", "short-gag", "plain"),
      videoPrompt("vp-6-old", "r-6-old"),
      rewrite("r-6-new", "short-gag", "plain"),
    ]);
    expect(viewPiece(record, again).next).toMatchObject({
      stage: "video-prompt",
      command: "bungo video-prompt --story ep-6 --rewrite r-6-new",
    });
    // The person skipped the only rewrite for this piece: no rewrite id to name.
    const skipped = buildRecord(
      SERIES,
      record.derived,
      [
        edit(
          "e1",
          { op: "skip", stage: "rewrite:short-gag", story: "ep-7" },
          "No gag rewrite for this one.",
        ),
      ],
      2,
    );
    expect(viewPiece(skipped, piece("ep-7", [copyAccepted("a-7")])).next).toMatchObject({
      stage: "video-prompt",
      command: null,
      missing: { record: "rewrite", skipped: ["rewrite:short-gag"] },
    });
    // With no rewrite, there is nothing to assemble from: no command.
    const bare = piece("ep-5", [copyAccepted("a-5")]);
    expect(stageCommand({ id: "video-prompt", kind: "video-prompt" }, bare)).toBeNull();
  });

  test("a step the person named video-prompt before 0.23.0 stays theirs on every derive (D-68, D-69)", () => {
    // Pieces with no prompt of bungo's: the stage exists only by the edit.
    const past = ["ep-1", "ep-2"].map((id) =>
      piece(id, [
        copyAccepted(`a-${id}`),
        rewrite(`r-${id}`, "short-gag", "plain"),
        production("production-handoff", `h-${id}`, { rewrite: `r-${id}` }),
      ]),
    );
    const derived = derive(past, SERIES, AT);
    // Recorded before 0.23.0: edits with no kind, when video-prompt was no kind of bungo's.
    const legacy = [
      edit(
        "e1",
        { op: "add", stage: "video-prompt", after: "rewrite:short-gag" },
        "We paste the prompt into the video tool by hand.",
      ),
      edit(
        "e2",
        { op: "add", stage: "upload", after: "video-prompt" },
        "Then we upload what comes back.",
      ),
      edit("e3", { op: "skip", stage: "video-prompt", story: "ep-9" }, "Not for the pilot."),
    ];
    const ours = "video-prompt (outside bungo)";
    const record = buildRecord(SERIES, derived, legacy, 1);
    expect(record.process.map((s) => s.id)).toEqual([
      "copy",
      "rewrite:short-gag",
      ours,
      "upload",
      "production-handoff",
    ]);
    expect(record.process.find((s) => s.id === ours)).toMatchObject({
      kind: "outside-bungo",
      added: { edit: "e1", after: "rewrite:short-gag" },
      skipped_for: [{ edit: "e3", story: "ep-9" }],
    });
    expect(record.dormant_edits).toEqual([]);
    // Derived again, it keeps its classification: next names the person's step, never a bungo command.
    const again = buildRecord(SERIES, derive(past, SERIES, AT), record.edits, 2);
    expect(again.process.find((s) => s.id === ours)?.kind).toBe("outside-bungo");
    const fourth = piece("ep-4", [copyAccepted("a-4"), rewrite("r-4", "short-gag", "plain")]);
    const view = viewPiece(again, fourth);
    expect(view.next?.stage).toBe("production-handoff");
    expect(view.outside_before_next).toEqual([
      { stage: ours, words: "We paste the prompt into the video tool by hand." },
      { stage: "upload", words: "Then we upload what comes back." },
    ]);
    // An add recorded from 0.23.0 on carries its kind, and the built-in stage is bungo's.
    const current = buildRecord(
      SERIES,
      derived,
      [
        edit(
          "e4",
          { op: "add", stage: "video-prompt", after: "rewrite:short-gag", kind: "video-prompt" },
          "Assemble the prompt after the rewrite.",
        ),
      ],
      1,
    );
    expect(current.process.find((s) => s.id === "video-prompt")?.kind).toBe("video-prompt");
    expect(viewPiece(current, fourth).next).toMatchObject({
      stage: "video-prompt",
      command: "bungo video-prompt --story ep-4 --rewrite r-4",
    });
  });

  test("with bungo's own prompts on record too, the person's step and bungo's stage stay apart (D-69)", () => {
    // Later pieces have bungo's video-prompt records: the derive has the built-in stage.
    const past = ["ep-1", "ep-2"].map((id) =>
      piece(id, [
        copyAccepted(`a-${id}`),
        rewrite(`r-${id}`, "short-gag", "plain"),
        videoPrompt(`vp-${id}`, `r-${id}`),
        production("production-handoff", `h-${id}`, { rewrite: `r-${id}` }),
      ]),
    );
    const legacy = edit(
      "e1",
      { op: "add", stage: "video-prompt", before: "production-handoff" },
      "We paste the prompt into the video tool by hand.",
    );
    for (const revision of [1, 2]) {
      const record = buildRecord(SERIES, derive(past, SERIES, AT), [legacy], revision);
      const builtIn = record.process.find((s) => s.id === "video-prompt");
      const theirs = record.process.find((s) => s.id === "video-prompt (outside bungo)");
      // bungo's stage is derived, not the person's edit; theirs is the edit's, outside bungo.
      expect(builtIn).toMatchObject({ kind: "video-prompt", pieces: 2 });
      expect(builtIn?.added).toBeUndefined();
      expect(theirs).toMatchObject({
        kind: "outside-bungo",
        added: { edit: "e1", words: "We paste the prompt into the video tool by hand." },
      });
      const fourth = piece("ep-4", [copyAccepted("a-4"), rewrite("r-4", "short-gag", "plain")]);
      const view = viewPiece(record, fourth);
      // The command is bungo's stage's, and no command is the person's step's.
      expect(view.next).toMatchObject({
        stage: "video-prompt",
        command: "bungo video-prompt --story ep-4 --rewrite r-4",
      });
      expect(view.outside_before_next).toEqual([]);
    }
  });
});

describe("a word on a printed command reads back as itself in a shell (D-70)", () => {
  test("plain, spaced, dollar, quote, backslash, newline and a leading dash", () => {
    const words = [
      "storyboard",
      "short gag",
      "under $5",
      "it's",
      'say "hi"',
      "a\\b",
      "two\nlines",
      "--label",
    ];
    const line = words.map((word) => flag("style", word)).join(" ");
    const out = execFileSync("sh", ["-c", `printf '%s\\0' ${line}`], { encoding: "utf8" });
    const argv = out.split("\0").slice(0, -1);
    const read: string[] = [];
    for (let i = 0; i < argv.length; i++)
      read.push(
        argv[i] === "--style" ? (argv[++i] ?? "") : (argv[i] ?? "").slice("--style=".length),
      );
    expect(read).toEqual(words);
    expect(arg("under $5")).toBe("'under $5'");
    expect(flag("style", "--label")).toBe("--style=--label");
  });
});
