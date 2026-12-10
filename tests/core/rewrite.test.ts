import { describe, expect, test } from "vite-plus/test";
import {
  ALIGNMENT_FILE,
  checkScriptFacts,
  checkVoiceMarkers,
  numberTokens,
  REWRITE_STEPS,
  rewriteStep,
  scenesOf,
  SCRIPT_FILE,
  validateAlignment,
  validateScript,
} from "../../src/core/rewrite.ts";

const GOAL = "goal-1";

function scriptDoc() {
  return {
    schema: "bungo-script/v1",
    goal_ref: GOAL,
    scenes: [
      {
        id: "scene-1",
        picture: "A paper Sun on a dark card",
        voiceover:
          "The Sun bends light. 550 AU out, it becomes a telescope 100 billion times stronger.",
        timing_seconds: "8",
        on_screen: "550 AU",
      },
      {
        id: "scene-2",
        picture: "A string of pearls drifting out, one a year",
        voiceover:
          "Each pearl is a cluster of small satellites, relaying the picture home. The study cost $2M.",
        timing_seconds: "10",
        on_screen: null,
      },
    ],
  };
}

function alignmentDoc() {
  return {
    schema: "bungo-alignment/v1",
    goal_ref: GOAL,
    voice: {
      fit: "yes",
      notes: "Short sentences, plain words.",
      markers: [
        {
          marker: "short declarative sentences",
          found: "The Sun bends light.",
          note: "Opens on a plain statement.",
        },
      ],
    },
    goal: { fit: "yes", notes: "One topic, one picture." },
    facts: { kept: ["550 AU"], missing: [], invented: [] },
    visuals: { mismatches: [] },
    left_out: [],
  };
}

describe("rewrite: the script and the alignment", () => {
  test("a script needs scenes with a picture, a voiceover and timing", () => {
    expect(validateScript(scriptDoc(), GOAL)).toEqual([]);
    expect(validateScript({ ...scriptDoc(), scenes: [] }, GOAL)).toContain(
      "script needs at least one scene",
    );
    expect(validateScript({ ...scriptDoc(), goal_ref: "other" }, GOAL)).toContain(
      "script goal_ref must name the goal it is for",
    );
    const noPicture = scriptDoc();
    noPicture.scenes[0] = { ...noPicture.scenes[0], picture: "" };
    expect(validateScript(noPicture, GOAL)).toContain("scenes[0] needs a picture");
    const noTiming = scriptDoc();
    noTiming.scenes[1] = { ...noTiming.scenes[1], timing_seconds: "" };
    expect(validateScript(noTiming, GOAL)).toContain("scenes[1] needs timing_seconds");
  });

  test("a scene's timing is seconds as a number, read back as text", () => {
    // A real writer hands in 4, not "4": the host accepts either and holds text.
    const numeric = scriptDoc();
    numeric.scenes[0] = {
      ...numeric.scenes[0],
      timing_seconds: 4,
    } as unknown as (typeof numeric.scenes)[number];
    expect(validateScript(numeric, GOAL)).toEqual([]);
    expect(scenesOf(numeric)[0]?.timing_seconds).toBe("4");
  });

  test("an alignment needs a voice verdict with markers, a goal fit and facts lists", () => {
    expect(validateAlignment(alignmentDoc(), GOAL)).toEqual([]);
    const noMarkers = alignmentDoc() as { voice: { markers: unknown } };
    noMarkers.voice = { ...noMarkers.voice, markers: "none" };
    expect(validateAlignment(noMarkers, GOAL)).toContain(
      "voice needs markers, even when it has none",
    );
    const badFit = alignmentDoc();
    badFit.voice = { ...badFit.voice, fit: "mostly" };
    expect(validateAlignment(badFit, GOAL)).toContain("voice fit must be yes, partly or no");
    const noFacts = alignmentDoc() as {
      facts: { kept: unknown; missing: unknown; invented: unknown };
    };
    noFacts.facts = { kept: [], missing: [], invented: "all" };
    expect(validateAlignment(noFacts, GOAL)).toContain("facts.invented must be a list of text");
  });

  test("the rewrite step writes and the align step reviews, never the same role", () => {
    expect(REWRITE_STEPS.map((s) => s.id)).toEqual(["rewrite", "align"]);
    expect(rewriteStep("rewrite")?.role).toBe("writer");
    expect(rewriteStep("rewrite")?.kind).toBe("content");
    expect(rewriteStep("align")?.role).toBe("reviewer");
    expect(rewriteStep("align")?.kind).toBe("review");
    expect(rewriteStep("rewrite")?.required).toEqual([SCRIPT_FILE]);
    expect(rewriteStep("align")?.required).toEqual([ALIGNMENT_FILE]);
    expect(rewriteStep("write")).toBeUndefined();
  });

  test("number tokens are figures with a unit, not bare numbers", () => {
    expect(numberTokens("550 AU out, 100 billion times, 10 km detail, $2M study")).toEqual([
      "550 AU",
      "100 billion",
      "10 km",
      "$2M",
    ]);
    expect(numberTokens("round 5, three beats, one line")).toEqual([]);
  });

  test("the host's fact check keeps locked numbers, flags dropped and invented ones", () => {
    const base =
      "The Sun bends light. 550 AU out it becomes a telescope 100 billion times stronger. The study cost $2M.";
    const material =
      "The focal line starts at about 550 AU. Amplification is about 100 billion times. The NIAC study was funded at $2M.";
    const script =
      "The Sun bends light. 550 AU out it becomes a telescope 100 billion times stronger. The mission costs $40 billion.";
    const facts = checkScriptFacts({ script, base, material });
    expect(facts.kept).toEqual(["550 AU", "100 billion"]);
    expect(facts.missing).toEqual(["$2M"]);
    expect(facts.invented).toEqual(["$40 billion"]);
  });

  test("a voice marker's span is looked up in the script, not believed", () => {
    const script = "The Sun bends light. 550 AU out, it becomes a telescope.";
    const markers = [
      { marker: "short declarative sentences", found: "The Sun bends light.", note: "" },
      { marker: "a question", found: "What if the Sun is a telescope?", note: "" },
      { marker: "a rhythm", found: null, note: "no span given" },
    ];
    const checked = checkVoiceMarkers({ script, markers });
    expect(checked.found.map((m) => m.marker)).toEqual(["short declarative sentences"]);
    expect(checked.missing.map((m) => m.marker)).toEqual(["a question"]);
  });
});
