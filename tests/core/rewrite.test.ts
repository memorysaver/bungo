import { describe, expect, test } from "vite-plus/test";
import {
  ALIGNMENT_FILE,
  alignmentShape,
  cameraCheckOf,
  checkCinematography,
  CINEMATOGRAPHY_STEP,
  checkScriptFacts,
  checkVoiceMarkers,
  continuityOf,
  fluencyCheckOf,
  handoversOf,
  latestReactionToRewrite,
  newRewriteRecord,
  numberTokens,
  REWRITE_STEPS,
  rewriteStep,
  scenesOf,
  SCRIPT_FILE,
  textListOf,
  validateAlignment,
  validateScript,
} from "../../src/core/rewrite.ts";
import type { HumanSource } from "../../src/core/next.ts";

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
    fluency: {
      fit: "yes",
      notes: "Reads aloud in order.",
      breaks: [] as string[],
      transitions: [
        { from: null, to: "scene-1", holds: "yes", note: "Carries." },
        { from: "scene-1", to: "scene-2", holds: "yes", note: "Carries." },
        { from: "scene-2", to: null, holds: "yes", note: "Carries." },
      ],
    },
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

  test("the closing handover is accepted by null, by its word or left out, and held as null (D-103)", () => {
    const scenes = ["scene-1", "scene-2"];
    const closed = (end: Record<string, unknown>, open: Record<string, unknown>) => {
      const doc = alignmentDoc() as Record<string, any>;
      const transitions = doc["fluency"].transitions as Record<string, unknown>[];
      transitions[0] = { to: "scene-1", holds: "yes", note: "Carries.", ...open };
      transitions[2] = { from: "scene-2", holds: "yes", note: "Carries.", ...end };
      return doc;
    };
    for (const [end, open] of [
      [{ to: null }, { from: null }],
      [{ to: "ending" }, { from: "opening" }],
      [{ to: "Ending" }, { from: "Opening" }],
      [{}, {}],
    ] as const) {
      const doc = closed(end, open);
      expect(validateAlignment(doc, GOAL, { scenes })).toEqual([]);
      const held = fluencyCheckOf(doc, scenes)?.transitions;
      expect(held?.map(({ from, to }) => [from, to])).toEqual([
        [null, "scene-1"],
        ["scene-1", "scene-2"],
        ["scene-2", null],
      ]);
    }
    // A scene that has that very id is the scene, not the ending.
    const named = alignmentDoc() as Record<string, any>;
    named["fluency"].transitions = [
      { from: null, to: "scene-1", holds: "yes", note: "Carries." },
      { from: "scene-1", to: "ending", holds: "yes", note: "Carries." },
    ];
    expect(validateAlignment(named, GOAL, { scenes: ["scene-1", "ending"] })).toEqual([
      "alignment fluency.transitions has no verdict for ending -> ending",
    ]);
    named["fluency"].transitions.push({ from: "ending", to: null, holds: "yes", note: "Rests." });
    expect(validateAlignment(named, GOAL, { scenes: ["scene-1", "ending"] })).toEqual([]);
    expect(fluencyCheckOf(named, ["scene-1", "ending"])?.transitions[1]?.to).toBe("ending");
  });

  test("a handover under another name is told apart from one that is not there (D-103)", () => {
    const scenes = ["scene-1", "scene-2"];
    const doc = alignmentDoc() as Record<string, any>;
    doc["fluency"].transitions[2] = { from: "scene-2", to: "the end", holds: "yes", note: "x" };
    expect(validateAlignment(doc, GOAL, { scenes })).toEqual([
      'alignment fluency.transitions has no verdict for scene-2 -> ending: the entry from scene-2 has "to": "the end", and it must be "to": null',
    ]);
    doc["fluency"].transitions = doc["fluency"].transitions.slice(0, 2);
    expect(validateAlignment(doc, GOAL, { scenes })).toEqual([
      "alignment fluency.transitions has no verdict for scene-2 -> ending",
    ]);
    // A verdict that is there still needs its answer and its note.
    doc["fluency"].transitions.push({ from: "scene-2", to: "ending", holds: "maybe", note: "" });
    expect(validateAlignment(doc, GOAL, { scenes })).toEqual([
      "alignment fluency.transitions verdict for scene-2 -> ending needs holds yes or no, and a note",
    ]);
  });

  test("sound and frames are not checked outside a shot book, and are under one (D-103)", () => {
    const doc = {
      ...alignmentDoc(),
      sound: { fit: "yes", breaks: [] },
      frames: { fit: "yes", notes: "", breaks: [] },
    };
    const scenes = ["scene-1", "scene-2"];
    expect(validateAlignment(doc, GOAL, { scenes, videoPrompt: false })).toEqual([]);
    const problems = validateAlignment(doc, GOAL, { scenes, seams: [] });
    expect(problems).toContain("sound needs notes");
    expect(problems).toContain("frames needs notes");
  });

  test("the shape the reviewer is given lists every handover of the script (D-103)", () => {
    const scenes = ["scene-1", "scene-2", "scene-3"];
    const shape = alignmentShape({ continuity: false, camera: true, shotBook: true, scenes });
    const doc = JSON.parse(shape) as Record<string, any>;
    const all = [
      [null, "scene-1"],
      ["scene-1", "scene-2"],
      ["scene-2", "scene-3"],
      ["scene-3", null],
    ];
    const ends = (list: { from: string | null; to: string | null }[]) =>
      list.map(({ from, to }) => [from, to]);
    expect(ends(doc["fluency"].transitions)).toEqual(all);
    expect(ends(doc["camera"].pairs)).toEqual(all);
    expect(handoversOf(scenes).map(({ from, to }) => [from, to])).toEqual(all);
    // Without the script the shape is as it was: one example.
    const plain = JSON.parse(alignmentShape({ continuity: false, camera: false }));
    expect(plain.fluency.transitions).toHaveLength(1);
  });

  test("fluency catches fragment narration and every transition needs a verdict (D-57)", () => {
    // Ep1 audit fixtures: "Not the Sun." / "Yet." / "Suddenly, a pale dot resolves."
    const doc = alignmentDoc();
    doc.fluency = {
      fit: "partly",
      notes: "Fragments leave the ear hanging.",
      breaks: [
        'scene-2: "Not the Sun." fragment negation, target unclear, no bridge',
        'scene-3: "Yet." lone adverb beat',
        'scene-6: "Suddenly, a pale dot resolves" overstates a pixel-by-pixel process',
      ],
      transitions: [
        { from: null, to: "scene-1", holds: "yes", note: "Hook lands." },
        { from: "scene-1", to: "scene-2", holds: "no", note: "Einstein arrives without a bridge." },
        { from: "scene-2", to: null, holds: "yes", note: "Ending rests." },
      ],
    };
    expect(validateAlignment(doc, GOAL, { scenes: ["scene-1", "scene-2"] })).toEqual([]);
    expect(fluencyCheckOf(doc)?.breaks).toHaveLength(3);
    const missing = alignmentDoc();
    missing.fluency.transitions = missing.fluency.transitions.slice(0, 2);
    expect(validateAlignment(missing, GOAL, { scenes: ["scene-1", "scene-2"] })).toContain(
      "alignment fluency.transitions has no verdict for scene-2 -> ending",
    );
    const absent = alignmentDoc() as Record<string, unknown>;
    delete absent["fluency"];
    expect(validateAlignment(absent, GOAL, { scenes: ["scene-1"] })).toContain(
      "alignment needs a fluency section: narration flow and transitions are checked every rewrite",
    );
    // Records filed before D-57 still read: no scenes known, no fluency, no problem.
    expect(validateAlignment(absent, GOAL)).toEqual([]);
    expect(fluencyCheckOf(absent)).toBeNull();
  });

  test("continuity is optional for a plain rewrite, and validated when present", () => {
    expect(validateAlignment(alignmentDoc(), GOAL)).toEqual([]);
    expect(continuityOf(alignmentDoc())).toBeNull();
    const withContinuity = {
      ...alignmentDoc(),
      continuity: {
        fit: "partly",
        notes: "Opens on the impossibility; the ending hands off.",
        breaks: ["the opening does not follow the previous episode's ending"],
      },
    };
    expect(validateAlignment(withContinuity, GOAL)).toEqual([]);
    expect(continuityOf(withContinuity)).toEqual({
      fit: "partly",
      notes: "Opens on the impossibility; the ending hands off.",
      breaks: ["the opening does not follow the previous episode's ending"],
    });
    const badFit = {
      ...alignmentDoc(),
      continuity: { fit: "mostly", notes: "x", breaks: [] },
    };
    expect(validateAlignment(badFit, GOAL)).toContain("continuity fit must be yes, partly or no");
    const badBreaks = {
      ...alignmentDoc(),
      continuity: { fit: "yes", notes: "x", breaks: "none" },
    };
    expect(validateAlignment(badBreaks, GOAL)).toContain(
      "continuity breaks must be a list of text",
    );
  });

  test("a list of objects carrying the text is normalised, not discarded (D-48)", () => {
    // The shape that cost a full align re-run: breaks as objects.
    const objectBreaks = {
      ...alignmentDoc(),
      visuals: { mismatches: [{ text: "scene 1 on-screen text is not spoken" }] },
      continuity: {
        fit: "partly",
        notes: "One break.",
        breaks: [{ text: "the opening does not follow the previous episode's ending" }],
      },
      camera: {
        fit: "partly",
        notes: "One break.",
        breaks: [{ note: "scene 2 leaves the continuous space" }, "scene 5 mirror faces away"],
      },
    };
    expect(validateAlignment(objectBreaks, GOAL)).toEqual([]);
    expect(continuityOf(objectBreaks)?.breaks).toEqual([
      "the opening does not follow the previous episode's ending",
    ]);
    expect(cameraCheckOf(objectBreaks)?.breaks).toEqual([
      "scene 2 leaves the continuous space",
      "scene 5 mirror faces away",
    ]);
    expect(textListOf(objectBreaks.visuals.mismatches)).toEqual([
      "scene 1 on-screen text is not spoken",
    ]);
    expect(textListOf(["a", { detail: "b" }, { description: "c" }])).toEqual(["a", "b", "c"]);
  });

  test("shapes with no text to read stay rejected (D-48)", () => {
    expect(textListOf("none")).toBeNull();
    expect(textListOf([42])).toBeNull();
    expect(textListOf([{ scene: "scene-2" }])).toBeNull();
    expect(textListOf([{ text: "  " }])).toBeNull();
    expect(textListOf(null)).toBeNull();
    const badCamera = {
      ...alignmentDoc(),
      camera: { fit: "yes", notes: "x", breaks: [{ scene: "scene-2" }] },
    };
    expect(validateAlignment(badCamera, GOAL)).toContain("camera breaks must be a list of text");
    expect(cameraCheckOf(badCamera)).toBeNull();
  });
});

describe("rewrite iteration: the open reaction to a rewrite", () => {
  const HUMAN: HumanSource = { kind: "human", channel: "tty", recorded_by: "bungo-host" };
  const rewrite = (id: string) =>
    newRewriteRecord({
      id,
      style: "screenplay",
      alignTo: null,
      base: { draft: "draft-r1", variant: "v1" },
    });
  const reaction = (id: string, rewriteId?: string) => ({
    type: "reaction" as const,
    id,
    stage: "copy" as const,
    draft: "draft-r1",
    round: 1,
    ...(rewriteId !== undefined ? { rewrite: rewriteId } : {}),
    words: "merge the first two scenes",
    direction: { from: "none" as const },
    source: HUMAN,
    recorded_at: "2026-01-01T00:00:00.000Z",
  });

  test("the latest reaction after a rewrite is the one the next rewrite answers", () => {
    const records = [rewrite("rewrite-r1-a"), reaction("reaction-1", "rewrite-r1-a")];
    expect(latestReactionToRewrite({ records }, "rewrite-r1-a")?.id).toBe("reaction-1");
    const later = [...records, reaction("reaction-2", "rewrite-r1-a")];
    expect(latestReactionToRewrite({ records: later }, "rewrite-r1-a")?.id).toBe("reaction-2");
  });

  test("no reaction, a reaction before the rewrite, or one to another rewrite does not count", () => {
    expect(
      latestReactionToRewrite({ records: [rewrite("rewrite-r1-a")] }, "rewrite-r1-a"),
    ).toBeNull();
    expect(
      latestReactionToRewrite(
        { records: [reaction("reaction-0", "rewrite-r1-a"), rewrite("rewrite-r1-a")] },
        "rewrite-r1-a",
      ),
    ).toBeNull();
    expect(
      latestReactionToRewrite(
        { records: [rewrite("rewrite-r1-a"), reaction("reaction-1", "rewrite-r1-b")] },
        "rewrite-r1-a",
      ),
    ).toBeNull();
    expect(
      latestReactionToRewrite({ records: [rewrite("rewrite-r1-a")] }, "rewrite-r9-z"),
    ).toBeNull();
  });

  test("a rewrite record can name the previous rewrite it starts from", () => {
    const second = newRewriteRecord({
      id: "rewrite-r2-b",
      style: "screenplay",
      alignTo: null,
      base: { draft: "draft-r1", variant: "v1", rewrite: "rewrite-r1-a" },
    });
    expect(second.base).toEqual({ draft: "draft-r1", variant: "v1", rewrite: "rewrite-r1-a" });
  });
});

describe("cinematography: the camera section (D-43, D-46, D-47)", () => {
  const camera = {
    shot_size: "extreme wide",
    camera_move: "slow dolly in",
    motivation: "the focal line pulls the viewer out with the light",
    lens: "24mm, the gulf stays vast",
    focus: "rack focus from the Sun's limb to the focal point",
    transition_in: "match cut on the gold ring",
    transition_out: "push through the ring",
    vfx: { technique: "layered-parallax", serves: "the 550 AU distance" },
    light: "one gold source at the limb, black elsewhere",
  };

  test("a cinematographed script needs a complete camera section on every scene", () => {
    expect(validateScript(scriptDoc(), GOAL, { camera: true })).toContain(
      "scenes[0] needs a camera section",
    );
    const shot = scriptDoc();
    shot.scenes = shot.scenes.map((scene) => ({ ...scene, camera }));
    expect(validateScript(shot, GOAL, { camera: true })).toEqual([]);
    expect(scenesOf(shot)[0]?.camera?.shot_size).toBe("extreme wide");
    const noMotivation = scriptDoc();
    noMotivation.scenes = noMotivation.scenes.map((scene) => ({
      ...scene,
      camera: { ...camera, motivation: "" },
    }));
    expect(validateScript(noMotivation, GOAL, { camera: true })).toContain(
      "scenes[0].camera needs motivation",
    );
  });

  test("the cinematographer changes no copy, and effects stay in the configured set", () => {
    const writer = scenesOf(scriptDoc());
    const shot = writer.map((scene) => ({ ...scene, camera }));
    expect(checkCinematography({ writer, scenes: shot, techniques: ["layered-parallax"] })).toEqual(
      [],
    );
    const edited = shot.map((scene, i) =>
      i === 0 ? { ...scene, voiceover: "Rewritten by the camera." } : scene,
    );
    expect(
      checkCinematography({ writer, scenes: edited, techniques: ["layered-parallax"] }),
    ).toContain("scenes[0].voiceover was changed by the cinematographer; the copy is the writer's");
    expect(checkCinematography({ writer, scenes: shot, techniques: ["rack-focus"] })).toContain(
      'scenes[0].camera.vfx.technique "layered-parallax" is not one of the configured techniques (rack-focus)',
    );
    const noEffect = writer.map((scene) => ({ ...scene, camera: { ...camera, vfx: null } }));
    expect(checkCinematography({ writer, scenes: noEffect, techniques: [] })).toEqual([]);
  });

  test("the cinematography step is its own role, and the alignment carries the camera check", () => {
    expect(CINEMATOGRAPHY_STEP.role).toBe("cinematographer");
    expect(CINEMATOGRAPHY_STEP.kind).toBe("content");
    expect(rewriteStep("cinematography")).toBe(CINEMATOGRAPHY_STEP);
    const alignment = {
      ...alignmentDoc(),
      camera: { fit: "partly", notes: "One teleport.", breaks: ["scene-2 teleports"] },
    };
    expect(validateAlignment(alignment, GOAL)).toEqual([]);
    expect(cameraCheckOf(alignment)).toEqual({
      fit: "partly",
      notes: "One teleport.",
      breaks: ["scene-2 teleports"],
    });
    expect(cameraCheckOf(alignmentDoc())).toBeNull();
  });
});
