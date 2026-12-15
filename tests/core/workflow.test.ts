import { describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import type { LedgerRecord, Story } from "../../src/core/next.ts";
import {
  applyEdits,
  buildRecord,
  checkChange,
  derive,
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

function piece(id: string, records: LedgerRecord[], series = "weekly"): Story {
  return { schema: "bungo-story/v1", id, series, status: "active", revision: 1, records };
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
    expect(view.passed_without.map((p) => p.stage)).toEqual(["frame-sheet"]);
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
    expect(stageCommand({ id: "production-release", kind: "production-release" }, story)).toContain(
      "--build <build id>",
    );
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
