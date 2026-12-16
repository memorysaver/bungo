import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, test } from "vite-plus/test";
import {
  type LayerRules,
  parseLayer,
  resolveScriptType,
  resolveVideoPromptSlots,
  type ResolvedVideoPromptSlots,
} from "../../src/core/compose.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  beatsIn,
  cameraLine,
  checkCinematography,
  checkVoiceMarkers,
  colourIn,
  linesIn,
  scenesOf,
  scriptOf,
  scriptText,
  soundIn,
  spokenIn,
  validateAlignment,
  validateScript,
} from "../../src/core/rewrite.ts";
import type { VoiceMarker } from "../../src/core/rewrite.ts";
import {
  buildVideoPrompt,
  cameraWords,
  VIDEO_PROMPT_SECTIONS,
  type VideoPrompt,
} from "../../src/core/videoprompt.ts";
import { checkFinalPrompt, isCutOf } from "../../src/core/finalprompt.ts";
import { repetitivePiece } from "./video-fixtures.ts";
import {
  alignmentMarkdown,
  sameKey,
  type AlignmentInput,
  NEGATIVES_LEAD,
  targetShare,
  targetWarnings,
  withinTarget,
  VIDEO_TARGET,
} from "../../src/core/videoparts.ts";
import { sceneReader, shotNames } from "../../src/core/scenenames.ts";
import {
  asOneSecond,
  resolveSpoken,
  secondsOf,
  videoScriptProblems,
} from "../../src/core/videoscript.ts";

// An invented piece: a small grey cat, a toaster that pops too early, and
// one line. Nothing here comes from any real piece or channel.
function piece(): Record<string, unknown> {
  return {
    schema: "bungo-script/v1",
    goal_ref: "goal-1",
    piece: {
      total_seconds: 12,
      art_direction: "This piece adds: a warm morning kitchen, steam in the backlight.",
      cards: ["pip"],
      extra_cards: [
        { id: "toaster", kind: "prop", names: "the chrome toaster", text: "two slots, one dent" },
      ],
      performance: "Pip is deadpan throughout; the toaster does all the moving.",
      sound: "Room tone of a quiet kitchen; no music until the beat.",
      negatives: ["captions or subtitles of any kind", "a second cat"],
      dialogue_lock: {
        no_narration: true,
        lines: [{ speaker: "Pip", line: "Not today, toaster.", at_seconds: 8 }],
      },
      punchline: {
        seconds: [9, 12],
        setup: "Pip waits for toast that never comes.",
        silence: "Room tone drops out for half a second.",
        beat: "The toast launches past Pip's nose and lands in the sink.",
        reaction: "Pip holds a deadpan stare into the lens.",
        callback: "The dent from the opening insert faces the camera.",
      },
    },
    scenes: [
      {
        id: "scene-1",
        picture: "Pip sits on the counter, watching the toaster",
        voiceover: null,
        timing_seconds: 7,
        on_screen: null,
        camera: {
          shot_size: "wide",
          camera_move: "locked off",
          motivation: "Pip and the toaster facing off, neither moving",
          lens: "35mm, the whole counter in frame",
          focus: "deep; Pip and the toaster both sharp",
          transition_in: "cut in from black",
          transition_out: "hard cut on the click",
          vfx: null,
          light: "soft window light from frame right",
        },
        beats: [
          {
            seconds: [0, 3],
            action: "Pip stares at the toaster.",
            camera: "Insert on the toaster's dent",
            performance: "Deadpan; one slow blink at 2 s.",
          },
          { duration: 4, action: "The lever clicks down; Pip leans in.", sound: "a click" },
        ],
      },
      {
        id: "scene-2",
        picture: "The toaster fires; toast flies",
        voiceover: null,
        timing_seconds: "5",
        on_screen: null,
        beats: [
          { seconds: [0, 2], action: "Pip speaks to the toaster.", camera: "Slow push in" },
          {
            seconds: [2, 3.5],
            action: "Silence; the toaster trembles.",
            performance: "Anticipation: the toaster crouches on its springs.",
          },
          {
            seconds: [3.5, 5],
            action: "The toast launches.",
            camera: "Crash zoom onto Pip's face",
            performance: "Pip does not flinch; hold.",
          },
        ],
        dialogue: [{ speaker: "Pip", line: "Not today, toaster.", at_seconds: 1 }],
      },
    ],
  };
}

/** A standing negative of a layer. */
function negative(text: string): ResolvedVideoPromptSlots["negatives"][number] {
  const [made] = resolveVideoPromptSlots([
    parseLayer(
      {
        schema: "bungo-layer/v1",
        layer: "brand",
        id: "a-brand",
        video_prompt: { negatives: [text] },
      },
      "brand",
    ),
  ]).negatives;
  if (!made) throw new Error("no negative");
  return made;
}

const MODEL_HEADINGS = ["h2", "h2", "h2", "h3", "h3", "h2", "h2"];

/** The alignment sheet with nothing measured or warned of (D-82). */
function sheet(built: { alignment: Omit<AlignmentInput, "measures" | "warnings"> }): string {
  return alignmentMarkdown({ ...built.alignment, measures: [], warnings: [] });
}

/**
 * Both things a person can check (D-82): the sheet's opening lines and the
 * full record of video-prompt.json, section by section, one line a field.
 * What the model is given is `markdown`, tested on its own.
 */
function full(built: {
  prompt: VideoPrompt;
  alignment: { title: string; shape: string; label: string | null };
}): string {
  const { title, shape, label } = built.alignment;
  return [
    `# ${title}`,
    "",
    shape,
    ...(label !== null ? ["", `For: ${label}`] : []),
    ...built.prompt.sections.flatMap((section, i) => [
      "",
      `## ${i + 1}. ${section.title}`,
      "",
      ...section.parts.map((p) => `${p.level === 1 ? "  " : ""}- ${p.text}`),
    ]),
    "",
  ].join("\n");
}

const MODE = { requireCamera: true, cardIds: ["pip"] };

function slots(): ResolvedVideoPromptSlots {
  return resolveVideoPromptSlots([
    parseLayer(
      {
        schema: "bungo-layer/v1",
        layer: "brand",
        id: "a-brand",
        video_prompt: { art_direction: "Flat colour, thick ink outlines, a cream palette." },
      },
      "brand",
    ),
    parseLayer(
      {
        schema: "bungo-layer/v1",
        layer: "series",
        id: "a-series",
        video_prompt: {
          cards: [
            {
              id: "pip",
              kind: "character",
              names: "Pip, a small grey cat",
              text: "round, short-legged, one white sock on the left forepaw",
              expressions: [{ name: "deadpan", text: "half-closed eyes, flat mouth" }],
            },
          ],
        },
      },
      "series",
    ),
  ]);
}

function edit(change: (doc: Record<string, any>) => void): Record<string, unknown> {
  const doc = piece() as Record<string, any>;
  change(doc);
  return doc;
}

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof BungoError) return error.code;
    throw error;
  }
  return "no error";
}

describe("the script of a single-shot video prompt (D-67)", () => {
  test("a whole piece holds in the mode", () => {
    expect(validateScript(piece(), "goal-1", { videoPrompt: MODE })).toEqual([]);
  });

  test("beats add up to their scene, and the scenes to the piece", () => {
    const short = edit((doc) => {
      doc.scenes[0].beats[1].duration = 3;
    });
    const problems = validateScript(short, "goal-1", { videoPrompt: MODE });
    expect(problems).toContain("scenes[0].beats add up to 6 seconds; the scene lasts 7");
    const gap = edit((doc) => {
      doc.scenes[1].beats[1].seconds = [2.5, 3.5];
    });
    expect(validateScript(gap, "goal-1", { videoPrompt: MODE })).toContain(
      "scenes[1].beats[1] starts at 2.5 s; the beat before it ends at 2 s",
    );
    const total = edit((doc) => {
      doc.piece.total_seconds = 15;
    });
    expect(validateScript(total, "goal-1", { videoPrompt: MODE })).toContain(
      "the scenes add up to 12 seconds; piece.total_seconds is 15",
    );
  });

  test("seconds read as numbers or as numeric text", () => {
    expect(secondsOf(7)).toBe(7);
    expect(secondsOf("5")).toBe(5);
    expect(secondsOf("4.5s")).toBe(4.5);
    expect(secondsOf("about five")).toBeNull();
  });

  test("voiceover is optional in every script, in the mode or not", () => {
    const plain = {
      schema: "bungo-script/v1",
      goal_ref: "goal-1",
      scenes: [
        { id: "scene-1", picture: "A cup", timing_seconds: "4", on_screen: null },
        { id: "scene-2", picture: "A saucer", voiceover: null, timing_seconds: "3" },
      ],
    };
    expect(validateScript(plain, "goal-1")).toEqual([]);
    expect(scriptOf(plain).scenes.map((s) => s.voiceover)).toEqual(["", ""]);
    // A voiceover that is there is still text.
    const wrong = { ...plain, scenes: [{ ...plain.scenes[0], voiceover: 3 }] };
    expect(validateScript(wrong, "goal-1").join(" ")).toContain("voiceover");
  });

  test("a script outside the mode with no piece fields is checked as before", () => {
    const old = {
      schema: "bungo-script/v1",
      goal_ref: "goal-1",
      scenes: [{ id: "scene-1", picture: "A cup", voiceover: "Tea.", timing_seconds: "about 4" }],
    };
    expect(validateScript(old, "goal-1")).toEqual([]);
    expect(videoScriptProblems(old)).toEqual([]);
  });

  test("the dialogue lock holds, and a line outside it is named", () => {
    const off = edit((doc) => {
      doc.scenes[1].dialogue = [{ speaker: "Pip", line: "Fine, toaster.", at_seconds: 1 }];
    });
    expect(validateScript(off, "goal-1", { videoPrompt: MODE })).toContain(
      'scenes[1].dialogue[0] "Pip: Fine, toaster." is not one of the dialogue lock\'s lines',
    );
    const wrongSpeaker = edit((doc) => {
      doc.scenes[1].dialogue[0].speaker = "The toaster";
    });
    expect(validateScript(wrongSpeaker, "goal-1", { videoPrompt: MODE }).join(" ")).toContain(
      "is not one of the dialogue lock's lines",
    );
    const late = edit((doc) => {
      doc.scenes[1].dialogue[0].at_seconds = 3;
    });
    expect(validateScript(late, "goal-1", { videoPrompt: MODE })).toContain(
      'scenes[1].dialogue[0] speaks the locked line "Pip: Not today, toaster." at 10 s; the lock puts it at 8 s',
    );
  });

  test("no narration means no voiceover anywhere", () => {
    const narrated = edit((doc) => {
      doc.scenes[0].voiceover = "Every morning, the same toaster.";
    });
    expect(validateScript(narrated, "goal-1", { videoPrompt: MODE })).toContain(
      "scenes[0].voiceover narrates, and the dialogue lock says no narration",
    );
    // Without no_narration, a voiceover must be one of the locked lines.
    const lockedVo = edit((doc) => {
      doc.piece.dialogue_lock.no_narration = false;
      doc.scenes[0].voiceover = "Every morning, the same toaster.";
    });
    expect(validateScript(lockedVo, "goal-1", { videoPrompt: MODE })).toContain(
      'scenes[0].voiceover "Every morning, the same toaster." is not one of the dialogue lock\'s lines',
    );
  });

  test("the mode asks for the whole-piece section and keeps global settings out of scenes", () => {
    const bare = edit((doc) => {
      delete doc.piece;
    });
    expect(validateScript(bare, "goal-1", { videoPrompt: MODE }).join(" ")).toContain(
      "script needs a piece section: a single-shot video prompt states the whole piece once",
    );
    const thin = edit((doc) => {
      delete doc.piece.art_direction;
      doc.piece.negatives = [];
      delete doc.piece.punchline;
      delete doc.scenes[1].beats;
    });
    const problems = validateScript(thin, "goal-1", { videoPrompt: MODE });
    expect(problems).toContain("piece needs art_direction");
    expect(problems).toContain("piece needs negatives: at least one thing that appears nowhere");
    expect(problems).toContain("piece needs a punchline: how the last seconds land");
    expect(problems).toContain("scenes[1] needs beats: what happens, second by second");
    const noCamera = edit((doc) => {
      delete doc.scenes[0].camera;
      delete doc.scenes[0].beats[0].camera;
    });
    expect(validateScript(noCamera, "goal-1", { videoPrompt: MODE })).toContain(
      'scenes[0] needs a camera: a camera section, or camera on a beat, that names the shot or the move (not "none")',
    );
    // A writer followed by a cinematographer need not state the camera.
    expect(
      validateScript(noCamera, "goal-1", { videoPrompt: { ...MODE, requireCamera: false } }),
    ).toEqual([]);
  });

  test("a card id must be one of the layers' cards", () => {
    const unknown = edit((doc) => {
      doc.piece.cards = ["pip", "seagull"];
    });
    expect(validateScript(unknown, "goal-1", { videoPrompt: MODE })).toContain(
      'piece.cards names "seagull", which is no video_prompt card of the story\'s rules layers',
    );
  });

  test("the punchline sits inside the piece", () => {
    const over = edit((doc) => {
      doc.piece.punchline.seconds = [10, 14];
    });
    expect(validateScript(over, "goal-1", { videoPrompt: MODE })).toContain(
      "piece.punchline.seconds end at 14 s; the piece lasts 12",
    );
  });

  test("the alignment of the mode carries a video_prompt section", () => {
    const alignment = {
      schema: "bungo-alignment/v1",
      goal_ref: "goal-1",
      voice: { fit: "yes", notes: "n", markers: [] },
      goal: { fit: "yes", notes: "n" },
      facts: { kept: [], missing: [], invented: [] },
      visuals: { mismatches: [] },
      left_out: [],
    };
    expect(validateAlignment(alignment, "goal-1", { videoPrompt: true }).join(" ")).toContain(
      "video_prompt",
    );
    expect(
      validateAlignment(
        { ...alignment, video_prompt: { fit: "yes", notes: "Lands.", breaks: [] } },
        "goal-1",
        { videoPrompt: true },
      ),
    ).toEqual([]);
  });
});

describe("the layer slots and the mode's switch (D-67)", () => {
  test("the brand's anchor and the series' cards resolve with where they came from", () => {
    const resolved = slots();
    expect(resolved.art_direction).toEqual({
      text: "Flat colour, thick ink outlines, a cream palette.",
      from: { layer: "brand", layer_id: "a-brand", scope: "video_prompt.art_direction" },
    });
    expect(resolved.cards.map((c) => [c.id, c.from.layer])).toEqual([["pip", "series"]]);
  });

  test("a later card replaces an earlier one with the same id; a later anchor wins", () => {
    const layers: LayerRules[] = [
      parseLayer(
        {
          schema: "bungo-layer/v1",
          layer: "shared",
          id: "shared",
          video_prompt: {
            art_direction: "first",
            cards: [{ id: "pip", names: "Pip", text: "old" }],
          },
        },
        "shared",
      ),
      parseLayer(
        {
          schema: "bungo-layer/v1",
          layer: "series",
          id: "s",
          video_prompt: {
            art_direction: "second",
            cards: [{ id: "pip", names: "Pip", text: "new" }],
          },
        },
        "series",
      ),
    ];
    const resolved = resolveVideoPromptSlots(layers);
    expect(resolved.art_direction?.text).toBe("second");
    expect(resolved.cards.map((c) => c.text)).toEqual(["new"]);
  });

  test("a slot with an unknown key or a card without text refuses the layer", () => {
    const bad = (video_prompt: unknown): string =>
      code(() =>
        parseLayer({ schema: "bungo-layer/v1", layer: "brand", id: "b", video_prompt }, "b"),
      );
    expect(bad({ look: "x" })).toBe("invalid_layer");
    expect(bad({ cards: [{ id: "pip", names: "Pip" }] })).toBe("invalid_layer");
    expect(bad({ art_direction: "" })).toBe("invalid_layer");
    // A key a card does not have is refused, never dropped silently (D-68).
    expect(
      bad({
        cards: [{ id: "pip", names: "Pip", text: "a grey cat", expression: "deadpan" }],
      }),
    ).toBe("invalid_layer");
    expect(
      bad({
        cards: [
          {
            id: "pip",
            names: "Pip",
            text: "a grey cat",
            expressions: [{ name: "deadpan", text: "flat", when: "always" }],
          },
        ],
      }),
    ).toBe("invalid_layer");
  });

  test("a script type turns the mode on, with a free-text label", () => {
    const layers = [
      parseLayer(
        {
          schema: "bungo-layer/v1",
          layer: "shared",
          id: "shared",
          script_types: { "short-gag": { video_prompt: { label: "any video model" } } },
        },
        "shared",
      ),
    ];
    expect(resolveScriptType(layers, "short-gag")?.video_prompt).toEqual({
      label: "any video model",
    });
    expect(resolveScriptType(layers, "screenplay")).toBeNull();
  });
});

describe("assembling the prompt (D-67)", () => {
  const build = (script: unknown = piece()) =>
    buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: slots(),
      label: "any video model",
    });

  test("eight sections, in exactly this order", () => {
    const built = build();
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(built.prompt.sections.map((s) => s.title)).toEqual([
      "Art direction",
      "Character and prop cards",
      "Beats, second by second",
      "Camera",
      "Performance timing",
      "Sound and dialogue",
      "Negatives",
      "Punchline",
    ]);
    expect(VIDEO_PROMPT_SECTIONS.map((s) => s.key)).toEqual([
      "art-direction",
      "cards",
      "beats",
      "camera",
      "performance",
      "sound-dialogue",
      "negatives",
      "punchline",
    ]);
    const headings = full(built)
      .split("\n")
      .filter((line) => line.startsWith("## "));
    expect(headings).toEqual([
      "## 1. Art direction",
      "## 2. Character and prop cards",
      "## 3. Beats, second by second",
      "## 4. Camera",
      "## 5. Performance timing",
      "## 6. Sound and dialogue",
      "## 7. Negatives",
      "## 8. Punchline",
    ]);
    expect(
      full(built).startsWith(
        "# One video, 12 seconds, in one generation request\n\n2 shots over 12 seconds, generated together as one video and joined by the cuts and transitions the shots give; not one continuous take. Every second in the model prompt counts from the start of the video.\n\nFor: any video model\n",
      ),
    ).toBe(true);
    // The model prompt has its own sections (D-82, D-83), none of them for people.
    expect(built.markdown.split("\n").filter((line) => line.startsWith("## "))).toEqual([
      "## Art direction",
      "## Characters and props",
      "## Shots",
      "## Audio",
      "## Negatives",
    ]);
  });

  test("the global section and the layers' anchor and cards flow into the prompt", () => {
    const built = build();
    if (!built.ok) throw new Error(built.problems.join("; "));
    const section = (key: string) => built.prompt.sections.find((s) => s.key === key)?.parts ?? [];
    expect(section("art-direction")).toEqual([
      {
        from: "brand/a-brand: video_prompt.art_direction",
        text: "Flat colour, thick ink outlines, a cream palette.",
      },
      {
        from: "piece.art_direction",
        text: "This piece adds: a warm morning kitchen, steam in the backlight.",
      },
    ]);
    expect(section("cards").map((p) => p.text)).toEqual([
      "Pip, a small grey cat (character): round, short-legged, one white sock on the left forepaw",
      'Expression "deadpan": half-closed eyes, flat mouth',
      "the chrome toaster (prop): two slots, one dent",
    ]);
    expect(section("cards")[0]?.from).toBe("series/a-series: video_prompt.cards.pip");
    expect(section("negatives").map((p) => p.text)).toEqual([
      "captions or subtitles of any kind",
      "a second cat",
    ]);
    expect(section("performance")[0]?.text).toBe(
      "Pip is deadpan throughout; the toaster does all the moving.",
    );
    expect(built.prompt.locks.art_direction?.from).toBe(
      "brand/a-brand: video_prompt.art_direction",
    );
    expect(built.prompt.locks.cards.map((c) => c.id)).toEqual(["pip"]);
  });

  test("beats, camera, sound and the punchline are placed in the piece's seconds", () => {
    const built = build();
    if (!built.ok) throw new Error(built.problems.join("; "));
    const md = full(built);
    expect(md).toContain("- 0–7 s · scene-1: Pip sits on the counter, watching the toaster");
    expect(md).toContain("  - 3–7 s: The lever clicks down; Pip leans in.");
    expect(md).toContain("  - 10.5–12 s: The toast launches.");
    // The camera as a model reads it (D-71): no field names, no ids, no "none".
    expect(md).toContain("- 10.5–12 s: Crash zoom onto Pip's face.");
    expect(md).toContain(
      "- 0–7 s: Wide shot, locked off — Pip and the toaster facing off, neither moving. 35mm lens, the whole counter in frame. Deep focus; Pip and the toaster both sharp. Soft window light from frame right. Starts with a cut in from black; ends with a hard cut on the click.",
    );
    expect(md).toContain("  - 0–3 s: Insert on the toaster's dent.");
    expect(md).toContain("- Only these lines are spoken, word for word; nothing else is said.");
    expect(md).toContain("- No narration.");
    expect(md).toContain('  - 8 s · Pip: "Not today, toaster."');
    expect(md).toContain("- 9–12 s");
    expect(md).toContain("  - The beat: The toast launches past Pip's nose and lands in the sink.");
    expect(md).toContain("  - Reaction hold: Pip holds a deadpan stare into the lens.");
  });

  test("a script that does not hold builds nothing and says why", () => {
    const built = build(
      edit((doc) => {
        doc.scenes[0].beats[1].duration = 2;
        doc.scenes[0].voiceover = "Narrated anyway.";
      }),
    );
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.problems).toContain("scenes[0].beats add up to 5 seconds; the scene lasts 7");
    expect(built.problems).toContain(
      "scenes[0].voiceover narrates, and the dialogue lock says no narration",
    );
  });

  test("a locked line nobody speaks is a warning, not a refusal", () => {
    const built = build(
      edit((doc) => {
        doc.piece.dialogue_lock.lines.push({ speaker: "Pip", line: "Again?" });
      }),
    );
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.warnings).toEqual([
      'The dialogue lock\'s line "Pip: Again?" is spoken in no scene.',
    ]);
  });

  test("no anchor and no cards still give eight sections", () => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit((doc) => {
        delete doc.piece.cards;
        delete doc.piece.extra_cards;
      }),
      slots: { art_direction: null, cards: [], negatives: [] },
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(built.prompt.sections).toHaveLength(8);
    expect(built.prompt.sections[1]?.parts).toEqual([{ from: "none", text: "None." }]);
    expect(built.markdown).not.toContain("For:");
  });
});

describe("the scenarios of change C-29", () => {
  // Two scenes of 6 and 4 seconds; the first has a 0-2 s beat and a 4 s beat.
  function sums(total: number, lastBeat: number): Record<string, unknown> {
    return edit((doc) => {
      doc.piece.total_seconds = total;
      doc.piece.punchline.seconds = [7, 10];
      doc.piece.dialogue_lock.lines[0].at_seconds = 7;
      doc.scenes[0].timing_seconds = 6;
      doc.scenes[0].beats = [
        { seconds: [0, 2], action: "Pip stares.", performance: "Deadpan." },
        { duration: lastBeat, action: "The lever clicks down." },
      ];
      doc.scenes[1].timing_seconds = 4;
      doc.scenes[1].beats = [
        { seconds: [0, 2], action: "Pip speaks.", camera: "Slow push in" },
        { seconds: [2, 4], action: "The toast launches.", camera: "Crash zoom" },
      ];
    });
  }

  test("beats-sum", () => {
    expect(validateScript(sums(10, 4), "goal-1", { videoPrompt: MODE })).toEqual([]);
  });

  test("beats-miss", () => {
    expect(validateScript(sums(9, 3), "goal-1", { videoPrompt: MODE })).toContain(
      "scenes[0].beats add up to 5 seconds; the scene lasts 6",
    );
  });

  test("scenes-miss-total", () => {
    expect(validateScript(sums(12, 4), "goal-1", { videoPrompt: MODE })).toContain(
      "the scenes add up to 10 seconds; piece.total_seconds is 12",
    );
  });

  test("brand-anchor-and-series-cards: two series cards, word for word, with their expressions", () => {
    const layers = [
      parseLayer(
        {
          schema: "bungo-layer/v1",
          layer: "brand",
          id: "a-brand",
          video_prompt: { art_direction: "Soft pastel gouache, visible paper grain." },
        },
        "brand",
      ),
      parseLayer(
        {
          schema: "bungo-layer/v1",
          layer: "series",
          id: "a-series",
          video_prompt: {
            cards: [
              {
                id: "pip",
                names: "Pip, a small grey cat",
                text: "round, short-legged",
                expressions: [{ name: "wide-eyed", text: "eyes fully open, ears flat" }],
              },
              { id: "toaster", kind: "prop", names: "the chrome toaster", text: "one dent" },
            ],
          },
        },
        "series",
      ),
    ];
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit((doc) => {
        doc.piece.cards = ["pip", "toaster"];
        delete doc.piece.extra_cards;
      }),
      slots: resolveVideoPromptSlots(layers),
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(full(built)).toContain(
      "## 1. Art direction\n\n- Soft pastel gouache, visible paper grain.",
    );
    expect(full(built)).toContain("- Pip, a small grey cat: round, short-legged");
    expect(full(built)).toContain('  - Expression "wide-eyed": eyes fully open, ears flat');
    expect(full(built)).toContain("- the chrome toaster (prop): one dent");
  });

  test("global-section: scene 1 carries no art direction or negatives", () => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: piece(),
      slots: slots(),
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    const beats = built.prompt.sections.find((s) => s.key === "beats")?.parts ?? [];
    const text = beats.map((p) => p.text).join("\n");
    expect(text).not.toContain("warm morning kitchen");
    expect(text).not.toContain("captions");
    expect(beats.every((p) => p.from.startsWith("scenes."))).toBe(true);
  });

  test("invalid-prompt-records-nothing: no punchline and an unknown card are both named", () => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit((doc) => {
        delete doc.piece.punchline;
        doc.piece.cards = ["pip", "lighthouse"];
      }),
      slots: slots(),
      label: null,
    });
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.problems).toContain("piece needs a punchline: how the last seconds land");
    expect(built.problems).toContain(
      'piece.cards names "lighthouse", which is no video_prompt card of the story\'s rules layers',
    );
  });
});

// Review 1 (D-68): legacy scripts and styles outside the mode, the lock
// resolved once, malformed sections, and the assembly's rendering fixes.
// Every fixture is invented.
describe("scripts filed before the video fields, and styles outside the mode (D-68)", () => {
  const legacy = (scene: Record<string, unknown>): Record<string, unknown> => ({
    schema: "bungo-script/v1",
    goal_ref: "goal-1",
    scenes: [
      {
        id: "scene-1",
        picture: "A kettle",
        voiceover: "Water.",
        timing_seconds: "about 4",
        ...scene,
      },
    ],
  });
  const shapes: Record<string, unknown>[] = [
    { dialogue: "A: hi" },
    { dialogue: [{ character: "A", line: "hi" }] },
    { beats: ["one", "two"] },
    { beats: null, dialogue: null },
    { sound: { cues: "silence" } },
    {
      camera: {
        shot_size: "wide",
        camera_move: "still",
        motivation: "calm",
        lens: "35mm",
        focus: "deep",
        transition_in: "cut",
        transition_out: "cut",
        vfx: null,
        light: "window",
        colour: "warm",
      },
    },
  ];

  test("outside the mode a script without a piece section is never refused for the new fields", () => {
    for (const shape of shapes) {
      const raw = legacy(shape);
      expect(videoScriptProblems(raw)).toEqual([]);
      expect(validateScript(raw, "goal-1", { readBack: true })).toEqual([]);
    }
  });

  test("read back, what does not read is left out and the rest reads as before", () => {
    for (const shape of shapes) {
      const script = scriptOf(legacy(shape));
      const scene = script.scenes[0];
      expect(scene?.voiceover).toBe("Water.");
      // Without piece, beats and dialogue are held as filed and never read (D-71).
      if (scene === undefined) throw new Error("no scene");
      expect(scene.beats).toEqual(shape["beats"]);
      expect(scene.dialogue).toEqual(shape["dialogue"]);
      expect(beatsIn(script, scene)).toEqual([]);
      expect(linesIn(script, scene)).toEqual([]);
      // A sound or a colour is held as filed (D-73) and read through the
      // typed readers, which find none in a shape that does not read.
      expect(scene.sound).toEqual(shape["sound"]);
      expect(soundIn(scene)).toBeUndefined();
      const camera = shape["camera"] as Record<string, unknown> | undefined;
      expect((scene.camera as Record<string, unknown> | undefined)?.["colour"]).toEqual(
        camera?.["colour"],
      );
      if (scene.camera) expect(colourIn(scene.camera)).toBeUndefined();
      expect(cameraLine(scene) ?? "").not.toContain("colour");
    }
    // A whole-piece section that does not read is left out too.
    const odd = { ...legacy({}), piece: { total_seconds: "soon", negatives: "none" } };
    expect(validateScript(odd, "goal-1", { readBack: true })).toEqual([]);
    expect(scriptOf(odd).piece).toBeUndefined();
  });

  test("null is absent: a null piece, null beats and null lock fields pass", () => {
    const raw = { ...legacy({ beats: null, dialogue: null }), piece: null };
    expect(validateScript(raw, "goal-1")).toEqual([]);
    const nulls = edit((doc) => {
      doc.piece.extra_cards = null;
      doc.piece.performance = null;
      doc.piece.punchline.escalation = null;
      doc.scenes[1].dialogue[0].at_seconds = null;
    });
    expect(validateScript(nulls, "goal-1", { videoPrompt: MODE })).toEqual([]);
    expect(scriptOf(nulls).piece?.extra_cards).toBeUndefined();
  });

  test("outside the mode a script that carries a piece section is checked, only for what it has", () => {
    const raw = { ...legacy({}), piece: { negatives: ["a second kettle"], total_seconds: 9 } };
    expect(validateScript(raw, "goal-1").join(" ")).toContain(
      "scenes[0].timing_seconds must be a number of seconds when the piece has a total",
    );
    const fine = {
      ...legacy({ timing_seconds: 9 }),
      piece: { negatives: ["a second kettle"], total_seconds: 9 },
    };
    expect(validateScript(fine, "goal-1")).toEqual([]);
  });

  test("in the mode a sound or colour that does not read is a structured problem", () => {
    const sound = edit((doc) => {
      doc.scenes[0].sound = { cues: "silence" };
    });
    expect(validateScript(sound, "goal-1", { videoPrompt: MODE })).toContain(
      "scenes[0].sound must have a bed, and cues each with a sound, what it serves and at (a second) or on (a quoted span)",
    );
    const colour = edit((doc) => {
      doc.scenes[0].camera.colour = { dominant: "cream" };
    });
    expect(validateScript(colour, "goal-1", { videoPrompt: MODE })).toContain(
      "scenes[0].camera.colour must have dominant, accent and rest, and departures each with a knob, to and why",
    );
  });

  test("a line at the scene's last second is outside it", () => {
    const end = edit((doc) => {
      doc.scenes[1].dialogue[0].at_seconds = 5;
    });
    expect(validateScript(end, "goal-1", { videoPrompt: MODE })).toContain(
      "scenes[1].dialogue[0].at_seconds 5 is outside the scene's 5 seconds (from 0, before 5)",
    );
  });
});

describe("the dialogue lock is resolved once, for checking and for placing (D-68)", () => {
  const build = (script: unknown) =>
    buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: slots(),
      label: null,
    });

  test("narration is held to the locked second: a line locked at 8 s is not narrated in 0-7 s", () => {
    const early = edit((doc) => {
      doc.piece.dialogue_lock.no_narration = false;
      doc.piece.dialogue_lock.lines = [
        { speaker: "Pip", line: "Not today, toaster.", at_seconds: 8 },
      ];
      doc.scenes[0].voiceover = "Not today, toaster.";
      doc.scenes[1].dialogue = [];
    });
    expect(validateScript(early, "goal-1", { videoPrompt: MODE })).toContain(
      'scenes[0].voiceover speaks the locked line "Not today, toaster." in 0-7 s; the lock puts it at 8 s',
    );
  });

  test("an untimed line is placed at its lock line's second in the prompt", () => {
    const untimed = edit((doc) => {
      doc.scenes[1].dialogue = [{ speaker: "Pip", line: "Not today, toaster." }];
    });
    expect(validateScript(untimed, "goal-1", { videoPrompt: MODE })).toEqual([]);
    const built = build(untimed);
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(full(built)).toContain('  - 8 s · Pip: "Not today, toaster."');
    expect(full(built)).not.toContain('7–12 s · Pip: "Not today, toaster."');
  });

  test("an untimed line outside its lock line's window is refused", () => {
    const wrongScene = edit((doc) => {
      doc.scenes[1].dialogue = [];
      doc.scenes[0].dialogue = [{ speaker: "Pip", line: "Not today, toaster." }];
    });
    expect(validateScript(wrongScene, "goal-1", { videoPrompt: MODE })).toContain(
      'scenes[0].dialogue[0] speaks the locked line "Pip: Not today, toaster." in 0-7 s; the lock puts it at 8 s',
    );
  });

  test("a line that fits two lock lines at different seconds is ambiguous and refused", () => {
    const twice = edit((doc) => {
      doc.piece.dialogue_lock.lines = [
        { speaker: "Pip", line: "Mrrp.", at_seconds: 8 },
        { speaker: "Pip", line: "Mrrp.", at_seconds: 10 },
      ];
      doc.scenes[1].dialogue = [{ speaker: "Pip", line: "Mrrp." }];
    });
    expect(validateScript(twice, "goal-1", { videoPrompt: MODE })).toContain(
      "scenes[1].dialogue[0] \"Pip: Mrrp.\" fits 2 of the dialogue lock's lines (8 s, 10 s); give it its at_seconds, or give the lock's lines seconds that tell them apart",
    );
    // Given its second, it is no longer ambiguous; the other line is unspoken.
    const timed = edit((doc) => {
      doc.piece.dialogue_lock.lines = [
        { speaker: "Pip", line: "Mrrp.", at_seconds: 8 },
        { speaker: "Pip", line: "Mrrp.", at_seconds: 10 },
      ];
      doc.scenes[1].dialogue = [{ speaker: "Pip", line: "Mrrp.", at_seconds: 3 }];
    });
    expect(validateScript(timed, "goal-1", { videoPrompt: MODE })).toEqual([]);
    const built = build(timed);
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(built.warnings).toEqual([
      'The dialogue lock\'s line "Pip: Mrrp." is spoken in no scene.',
    ]);
  });

  test("a locked line is spoken once", () => {
    const again = edit((doc) => {
      doc.scenes[1].dialogue.push({ speaker: "Pip", line: "Not today, toaster.", at_seconds: 1.5 });
    });
    expect(validateScript(again, "goal-1", { videoPrompt: MODE })).toContain(
      'scenes[1].dialogue[1] "Pip: Not today, toaster." is spoken more often than the dialogue lock lists it (1 time)',
    );
  });
});

describe("the assembly's rendering (D-68)", () => {
  const build = (script: unknown, given: ResolvedVideoPromptSlots = slots()) =>
    buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: given,
      label: null,
    });
  const soundSection = (md: string): string =>
    md.slice(md.indexOf("## 6. Sound and dialogue"), md.indexOf("## 7. Negatives"));

  test("the screen-only marker is left out of the prompt", () => {
    const built = build(
      edit((doc) => {
        doc.scenes[0].on_screen = "BREAKFAST, DAY 40 (screen-only)";
      }),
    );
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(built.markdown).toContain("On screen: BREAKFAST, DAY 40");
    expect(built.markdown).not.toContain("screen-only");
  });

  test("no narration comes first, the lock's lines nest under the lock", () => {
    const built = build(piece());
    if (!built.ok) throw new Error(built.problems.join("; "));
    const section = soundSection(full(built));
    const lines = section.split("\n");
    const noNarration = lines.indexOf("- No narration.");
    const lock = lines.indexOf(
      "- Only these lines are spoken, word for word; nothing else is said.",
    );
    expect(noNarration).toBeGreaterThan(-1);
    expect(lock).toBe(noNarration + 1);
    expect(lines[lock + 1]).toBe('  - 8 s · Pip: "Not today, toaster."');
  });

  test("an empty lock, or nothing spoken, reads as no spoken words", () => {
    const silent = edit((doc) => {
      doc.piece.dialogue_lock.lines = [];
      doc.scenes[1].dialogue = [];
    });
    const built = build(silent);
    if (!built.ok) throw new Error(built.problems.join("; "));
    const section = soundSection(full(built));
    expect(section).toContain("- No narration.\n- No spoken words.");
    expect(section).not.toContain("Only these lines");
  });

  test("text of several lines stays inside its bullet", () => {
    const given = slots();
    const built = build(piece(), {
      ...given,
      art_direction: given.art_direction
        ? { ...given.art_direction, text: "Flat colour.\n## Not a heading\nThick ink outlines." }
        : null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    // Indented inside the item, "## " is still a heading in Markdown: it is escaped (D-79).
    expect(built.markdown).toContain("- Flat colour.\n  \\## Not a heading\n  Thick ink outlines.");
    expect(built.markdown).not.toMatch(/^## Not a heading/m);
  });
});

// Review 2 (D-69). Every fixture is invented.
describe("review 2 of the single-shot video prompt (D-69)", () => {
  const build = (script: unknown, label: string | null = null, given = slots()) =>
    buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: given,
      label,
    });
  const problems = (doc: Record<string, unknown>): string[] =>
    validateScript(doc, "goal-1", { videoPrompt: MODE });

  test("outside the mode a cinematographer may leave out beats and dialogue, and video_prompt: null is ignored", () => {
    const writer = scenesOf(
      edit((doc) => {
        delete doc.piece;
      }),
    );
    const handedBack = writer.map((scene) => {
      const { beats: _b, dialogue: _d, ...rest } = scene;
      return rest;
    });
    expect(
      checkCinematography({ writer, scenes: handedBack as typeof writer, techniques: [] }).filter(
        (p) => p.includes("beats") || p.includes("dialogue"),
      ),
    ).toEqual([]);
    // With piece (the mode, or a script that carries one) they are compared.
    expect(
      checkCinematography({
        writer,
        scenes: handedBack as typeof writer,
        techniques: [],
        piece: { writer: {}, scenes: {} },
      }),
    ).toContain(
      "scenes[0].beats was changed by the cinematographer; the beats and lines are the writer's",
    );
    const alignment = {
      schema: "bungo-alignment/v1",
      goal_ref: "goal-1",
      voice: { fit: "yes", notes: "n", markers: [] },
      goal: { fit: "yes", notes: "n" },
      facts: { kept: [], missing: [], invented: [] },
      visuals: { mismatches: [] },
      left_out: [],
      video_prompt: null,
    };
    expect(validateAlignment(alignment, "goal-1")).toEqual([]);
    expect(validateAlignment(alignment, "goal-1", { videoPrompt: true })).toContain(
      "video_prompt must be an object",
    );
  });

  test("every screen-only marker in a field is left out", () => {
    for (const onScreen of [
      "OPEN (screen-only)\nCLOSED (screen-only)",
      "OPEN (screen-only); SHUT (screen-only).",
    ]) {
      const built = build(
        edit((doc) => {
          doc.scenes[0].on_screen = onScreen;
        }),
      );
      if (!built.ok) throw new Error(built.problems.join("; "));
      expect(built.markdown).not.toContain("screen-only");
    }
    const built = build(
      edit((doc) => {
        doc.scenes[0].on_screen = "OPEN (screen-only); SHUT (screen-only).";
      }),
    );
    if (built.ok) expect(built.markdown).toContain("On screen: OPEN; SHUT.");
  });

  test("a repeated locked line at exact seconds matches each, an untimed and a timed lock line resolve by the second", () => {
    const repeated = edit((doc) => {
      doc.piece.dialogue_lock.lines = [
        { speaker: "Pip", line: "No!", at_seconds: 8 },
        { speaker: "Pip", line: "No!", at_seconds: 8.5 },
      ];
      doc.scenes[1].dialogue = [
        { speaker: "Pip", line: "No!", at_seconds: 1 },
        { speaker: "Pip", line: "No!", at_seconds: 1.5 },
      ];
    });
    expect(problems(repeated)).toEqual([]);
    const fast = build(repeated);
    if (!fast.ok) throw new Error(fast.problems.join("; "));
    expect(full(fast)).toContain('  - 8 s · Pip: "No!"');
    expect(full(fast)).toContain('  - 8.5 s · Pip: "No!"');
    expect(fast.warnings).toEqual([]);
    const mixed = edit((doc) => {
      doc.piece.dialogue_lock.lines = [
        { speaker: "Pip", line: "No!" },
        { speaker: "Pip", line: "No!", at_seconds: 9 },
      ];
      doc.scenes[1].dialogue = [{ speaker: "Pip", line: "No!", at_seconds: 2 }];
    });
    expect(problems(mixed)).toEqual([]);
    const built = build(mixed);
    if (!built.ok) throw new Error(built.problems.join("; "));
    // The timed lock line is spoken; the untimed one is left over.
    expect(built.warnings).toEqual(['The dialogue lock\'s line "Pip: No!" is spoken in no scene.']);
    expect(full(built)).toContain('  - 9 s · Pip: "No!"');
    // A nearest timed line in the same second is taken over one with no second.
    const near = edit((doc) => {
      doc.piece.dialogue_lock.lines = [
        { speaker: "Pip", line: "No!" },
        { speaker: "Pip", line: "No!", at_seconds: 8.6 },
      ];
      doc.scenes[1].dialogue = [{ speaker: "Pip", line: "No!", at_seconds: 1.4 }];
    });
    expect(problems(near)).toEqual([]);
  });

  test("a locked second outside the scene is refused, even in the same whole second", () => {
    const outside = edit((doc) => {
      // Scene 1 ends at 6.5 s; the line is locked at 6.7 s, in scene 2.
      doc.scenes[0].timing_seconds = 6.5;
      doc.scenes[0].beats[1].duration = 3.5;
      doc.scenes[1].timing_seconds = 5.5;
      doc.scenes[1].beats[2].seconds = [3.5, 5.5];
      doc.piece.dialogue_lock.lines = [{ speaker: "Pip", line: "Mrrp.", at_seconds: 6.7 }];
      doc.scenes[1].dialogue = [];
      doc.scenes[0].dialogue = [{ speaker: "Pip", line: "Mrrp.", at_seconds: 6.1 }];
    });
    expect(problems(outside)).toContain(
      'scenes[0].dialogue[0] speaks the locked line "Pip: Mrrp." at 6.1 s; the lock puts it at 6.7 s',
    );
  });

  test("null is absent inside cards, in a script and in a layer", () => {
    const nulls = edit((doc) => {
      doc.piece.extra_cards[0].kind = null;
      doc.piece.extra_cards[0].expressions = null;
    });
    expect(problems(nulls)).toEqual([]);
    expect(scriptOf(nulls).piece?.extra_cards?.[0]).toEqual({
      id: "toaster",
      names: "the chrome toaster",
      text: "two slots, one dent",
    });
    const layered = resolveVideoPromptSlots([
      parseLayer(
        {
          schema: "bungo-layer/v1",
          layer: "series",
          id: "s",
          video_prompt: {
            cards: [{ id: "pip", kind: null, names: "Pip", text: "a grey cat", expressions: null }],
          },
        },
        "series",
      ),
    ]);
    expect(layered.cards[0]).toMatchObject({ id: "pip", names: "Pip", text: "a grey cat" });
    expect(layered.cards[0]).not.toHaveProperty("kind");
    const built = build(nulls, null, layered);
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(built.markdown).not.toContain("null");
  });

  test("in the mode a scene's cues sit inside the scene and quote words the scene speaks", () => {
    const late = edit((doc) => {
      doc.scenes[0].sound = {
        bed: "kitchen hum",
        cues: [{ at: 22, sound: "a ding", serves: "the wait" }],
      };
    });
    expect(problems(late)).toContain(
      "scenes[0].sound.cues[0].at 22 is outside the scene's 7 seconds",
    );
    const silent = edit((doc) => {
      doc.scenes[0].sound = {
        bed: "kitchen hum",
        cues: [{ on: "the toast is ready", sound: "a ding", serves: "the wait" }],
      };
    });
    expect(problems(silent)).toContain(
      'scenes[0].sound.cues[0].on "the toast is ready" quotes words, and nothing is spoken in the scene: time it with at, in seconds',
    );
    const wrongWords = edit((doc) => {
      doc.scenes[1].sound = {
        bed: "kitchen hum",
        cues: [{ on: "Yes, toaster.", sound: "a ding", serves: "the beat" }],
      };
    });
    expect(problems(wrongWords)).toContain(
      'scenes[1].sound.cues[0].on "Yes, toaster." is not in the scene\'s voiceover or dialogue',
    );
    const spoken = edit((doc) => {
      doc.scenes[1].sound = {
        bed: "kitchen hum",
        cues: [{ on: "Not today", sound: "a ding", serves: "the beat" }],
      };
    });
    expect(problems(spoken)).toEqual([]);
  });

  test("a label is one line: a layer refuses another, and the prompt never breaks on one", () => {
    expect(() =>
      parseLayer(
        {
          schema: "bungo-layer/v1",
          layer: "shared",
          id: "shared",
          script_types: { "short-gag": { video_prompt: { label: "a model\n## 0. More" } } },
        },
        "shared",
      ),
    ).toThrow(BungoError);
    const built = build(piece(), "a model\n## 0. More");
    if (!built.ok) throw new Error(built.problems.join("; "));
    const page = sheet(built);
    expect(page).toContain("\nFor: a model ## 0. More\n");
    expect(page.split("\n").filter((l) => l.startsWith("## "))).toEqual([
      "## To check",
      "## Punchline",
    ]);
    expect(built.markdown).not.toContain("a model");
  });
});

// Review 3 (D-70). Every fixture is invented.
describe("review 3 of the single-shot video prompt (D-70)", () => {
  const problems = (doc: Record<string, unknown>): string[] =>
    validateScript(doc, "goal-1", { videoPrompt: MODE });

  test("dialogue is resolved before narration, whatever the order of the lock", () => {
    for (const order of [
      ["Pip", "Narrator"],
      ["Narrator", "Pip"],
    ]) {
      const doc = edit((doc) => {
        doc.piece.dialogue_lock.no_narration = false;
        doc.piece.dialogue_lock.lines = order.map((speaker) => ({ speaker, line: "Yes." }));
        doc.scenes[1].voiceover = "Yes.";
        doc.scenes[1].dialogue = [{ speaker: "Pip", line: "Yes." }];
      });
      expect(problems(doc), order.join(", ")).toEqual([]);
      const built = buildVideoPrompt({
        story: "a-story",
        rewrite: { id: "rewrite-1", style: "short-gag" },
        script: doc,
        slots: slots(),
        label: null,
      });
      if (!built.ok) throw new Error(built.problems.join("; "));
      expect(built.warnings).toEqual([]);
    }
  });

  test("in the mode, and so at assembly, a scene id is used once; an ordinary script is not checked for it", () => {
    const twice = edit((doc) => {
      doc.scenes[1].id = "scene-1";
    });
    expect(problems(twice)).toContain(
      'scenes[1].id "scene-1" is used by an earlier scene; each scene has its own id',
    );
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: twice,
      slots: slots(),
      label: null,
    });
    expect(built.ok).toBe(false);
    const ordinary = {
      schema: "bungo-script/v1",
      goal_ref: "goal-1",
      scenes: [
        { id: "s", picture: "A cup", voiceover: "Tea.", timing_seconds: "2" },
        { id: "s", picture: "A saucer", voiceover: "More tea.", timing_seconds: "2" },
      ],
    };
    expect(validateScript(ordinary, "goal-1")).toEqual([]);
  });

  test("outside the mode, a script with piece that places a line or a punchline in time needs numeric seconds", () => {
    const loose = {
      schema: "bungo-script/v1",
      goal_ref: "goal-1",
      piece: {
        dialogue_lock: {
          no_narration: false,
          lines: [{ speaker: "Pip", line: "Late.", at_seconds: 50 }],
        },
        punchline: { seconds: [70, 80], setup: "Waiting.", beat: "Toast.", reaction: "Stare." },
      },
      scenes: [
        { id: "scene-1", picture: "A counter", voiceover: null, timing_seconds: "about 4 s" },
        { id: "scene-2", picture: "A toaster", voiceover: null, timing_seconds: 3 },
      ],
    };
    expect(validateScript(loose, "goal-1")).toContain(
      "scenes[0].timing_seconds must be a number of seconds when the piece places a locked line or a punchline in time",
    );
    // With numbers, the windows are checked.
    const numeric = {
      ...loose,
      scenes: [{ ...loose.scenes[0], timing_seconds: 4 }, loose.scenes[1]],
    };
    const found = validateScript(numeric, "goal-1");
    expect(found).toContain(
      "piece.dialogue_lock.lines[0].at_seconds 50 is outside the piece's 7 seconds",
    );
    expect(found).toContain("piece.punchline.seconds end at 80 s; the piece lasts 7");
    // A legacy script without piece is not affected.
    const legacy = { schema: "bungo-script/v1", goal_ref: "goal-1", scenes: [loose.scenes[0]] };
    expect(validateScript(legacy, "goal-1")).toEqual([]);
  });
});

// Review 4 (D-71). Every fixture is invented.
describe("review 4 of the single-shot video prompt (D-71)", () => {
  test("equally close lock seconds are told apart by the second, never by the lock's order", () => {
    const placements: string[] = [];
    for (const reverse of [false, true])
      for (const narrated of [false, true]) {
        const doc = edit((doc) => {
          const ready = [
            { speaker: "Pip", line: "Ready.", at_seconds: 7.25 },
            { speaker: "Pip", line: "Ready.", at_seconds: 7.75 },
            ...(narrated ? [{ speaker: "Narrator", line: "Ready." }] : []),
          ];
          doc.piece.dialogue_lock.no_narration = !narrated;
          doc.piece.dialogue_lock.lines = [
            ...doc.piece.dialogue_lock.lines,
            ...(reverse ? ready.reverse() : ready),
          ];
          doc.scenes[1].dialogue = [
            ...doc.scenes[1].dialogue,
            { speaker: "Pip", line: "Ready.", at_seconds: 0.5 },
            { speaker: "Pip", line: "Ready." },
          ];
          if (narrated) doc.scenes[1].voiceover = "Ready.";
        });
        expect(
          validateScript(doc, "goal-1", { videoPrompt: MODE }),
          `${reverse} ${narrated}`,
        ).toEqual([]);
        const spoken = resolveSpoken(doc).items.filter((item) => item.line === "Ready.");
        placements.push(
          `${narrated}:` + spoken.map((item) => `${item.kind}@${String(item.at)}`).join(","),
        );
      }
    // Reversed or not, the timed line takes the earlier of the two ties, so the untimed one lands at 7.75.
    expect(placements[0]).toBe(placements[2]);
    expect(placements[1]).toBe(placements[3]);
    expect(placements[0]).toBe("false:dialogue@7.5,dialogue@7.75");
  });

  test("a scene with a line given its own second needs numeric seconds when the script carries piece", () => {
    const scene = {
      id: "scene-1",
      picture: "A bus stop",
      voiceover: null,
      timing_seconds: "about 4 s",
      dialogue: [{ speaker: "Pip", line: "Late again.", at_seconds: 50 }],
    };
    const withPiece = {
      schema: "bungo-script/v1",
      goal_ref: "goal-1",
      piece: { negatives: ["no captions"] },
      scenes: [scene],
    };
    expect(validateScript(withPiece, "goal-1")).toContain(
      "scenes[0].timing_seconds must be a number of seconds when one of its lines has at_seconds",
    );
    // With a number, the second is checked against the scene.
    const numeric = { ...withPiece, scenes: [{ ...scene, timing_seconds: 4 }] };
    expect(validateScript(numeric, "goal-1").join(" ")).toContain("at_seconds 50");
    // Without piece, as before.
    expect(validateScript({ ...withPiece, piece: undefined }, "goal-1")).toEqual([]);
  });

  test("a line in a script without piece is not the script's text; with piece it is", () => {
    const scenes = [
      {
        id: "s1",
        picture: "A shop window",
        voiceover: "Pip looks in.",
        timing_seconds: "3",
        dialogue: [{ speaker: "Pip", line: "Half price today." }],
      },
    ];
    const plain = scriptOf({ schema: "bungo-script/v1", goal_ref: "goal-1", scenes });
    expect(scriptText(plain)).not.toContain("Half price");
    const withPiece = scriptOf({
      schema: "bungo-script/v1",
      goal_ref: "goal-1",
      piece: { negatives: ["no text"] },
      scenes,
    });
    expect(scriptText(withPiece)).toContain("Half price today.");
  });
});

// The blind end-to-end test's gaps (D-71): format and warnings, no new gate.
describe("a prompt a video model reads as given (D-71)", () => {
  const build = (script: unknown = piece(), extra: Partial<ResolvedVideoPromptSlots> = {}) =>
    buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: { ...slots(), ...extra },
      label: null,
    });
  const cameraSection = (markdown: string): string =>
    markdown.slice(markdown.indexOf("## 4. Camera"), markdown.indexOf("## 5. Performance timing"));

  test("the camera section has no field names, no ids and no empty values", () => {
    const built = build(
      edit((doc) => {
        doc.scenes[0].camera = {
          shot_size: "medium",
          camera_move: "slow dolly in",
          motivation: "Pip's tail starting to twitch",
          lens: "none",
          focus: "none",
          transition_in: "none",
          transition_out: "whip pan",
          vfx: null,
          light: "N/A",
        };
      }),
    );
    if (!built.ok) throw new Error(built.problems.join("; "));
    const camera = cameraSection(full(built));
    expect(camera).toContain(
      "- 0–7 s: Medium shot, slow dolly in — Pip's tail starting to twitch. Ends with a whip pan.",
    );
    for (const leak of [
      "vfx",
      "none",
      "None",
      "in:",
      "out:",
      "scene-1",
      "scene-2",
      "lens ",
      "focus ",
      "N/A",
    ])
      expect(camera, leak).not.toContain(leak);
  });

  test("a beat's move that runs on is shown over every second it runs", () => {
    const through = (value: unknown) =>
      build(
        edit((doc) => {
          doc.scenes[1].beats[0].camera_through = value;
        }),
      );
    const toBeat = through(1);
    if (!toBeat.ok) throw new Error(toBeat.problems.join("; "));
    expect(full(toBeat)).toContain("- 7–10.5 s: Slow push in.");
    const toEnd = through("end");
    if (!toEnd.ok) throw new Error(toEnd.problems.join("; "));
    expect(full(toEnd)).toContain("- 7–12 s: Slow push in.");
    // Without it the move is the beat's own.
    const own = build();
    if (!own.ok) throw new Error(own.problems.join("; "));
    expect(full(own)).toContain("- 7–9 s: Slow push in.");
    // An earlier beat, a beat past the scene, or no camera to run on: named problems.
    for (const bad of [0, 3, "later"])
      expect(
        validateScript(
          edit((doc) => {
            doc.scenes[1].beats[0].camera_through = bad;
          }),
          "goal-1",
          { videoPrompt: MODE },
        ),
        String(bad),
      ).toContain(
        'scenes[1].beats[0].camera_through must be "end" or the index of a later beat of the scene (1 to 2)',
      );
    expect(
      validateScript(
        edit((doc) => {
          doc.scenes[1].beats[1].camera_through = "end";
        }),
        "goal-1",
        { videoPrompt: MODE },
      ),
    ).toContain("scenes[1].beats[1].camera_through needs the beat's camera: the move that runs on");
  });

  test("standing negatives of the layers come first, with where each came from", () => {
    const layers = [
      parseLayer(
        {
          schema: "bungo-layer/v1",
          layer: "brand",
          id: "a-brand",
          video_prompt: { negatives: ["a watermark or logo", "text on screen"] },
        },
        "brand",
      ),
      parseLayer(
        {
          schema: "bungo-layer/v1",
          layer: "series",
          id: "a-series",
          video_prompt: { negatives: ["text on screen", "a second cat"] },
        },
        "series",
      ),
    ];
    const resolved = resolveVideoPromptSlots(layers);
    expect(resolved.negatives).toEqual([
      {
        text: "a watermark or logo",
        from: { layer: "brand", layer_id: "a-brand", scope: "video_prompt.negatives[0]" },
      },
      {
        text: "text on screen",
        from: { layer: "brand", layer_id: "a-brand", scope: "video_prompt.negatives[1]" },
      },
      {
        text: "a second cat",
        from: { layer: "series", layer_id: "a-series", scope: "video_prompt.negatives[1]" },
      },
    ]);
    const built = build(piece(), { negatives: resolved.negatives });
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(built.prompt.sections.find((s) => s.key === "negatives")?.parts).toEqual([
      { from: "brand/a-brand: video_prompt.negatives[0]", text: "a watermark or logo" },
      { from: "brand/a-brand: video_prompt.negatives[1]", text: "text on screen" },
      { from: "series/a-series: video_prompt.negatives[1]", text: "a second cat" },
      { from: "piece.negatives[0]", text: "captions or subtitles of any kind" },
      { from: "piece.negatives[1]", text: "a second cat" },
    ]);
    const bad = (video_prompt: unknown): string =>
      code(() =>
        parseLayer({ schema: "bungo-layer/v1", layer: "brand", id: "b", video_prompt }, "b"),
      );
    expect(bad({ negatives: "no logos" })).toBe("invalid_layer");
    expect(bad({ negatives: ["  "] })).toBe("invalid_layer");
  });

  test("a punchline that ends before the piece does is told, never refused", () => {
    const early = build(
      edit((doc) => {
        doc.piece.punchline.seconds = [8, 10];
      }),
    );
    if (!early.ok) throw new Error(early.problems.join("; "));
    expect(early.warnings).toContain(
      "The punchline ends at 10 s; the piece runs 12 s. A punchline usually lands in the last seconds: check that the time after it is the reaction held, not a new beat.",
    );
    const onTime = build();
    if (!onTime.ok) throw new Error(onTime.problems.join("; "));
    expect(onTime.warnings.some((w) => w.includes("punchline"))).toBe(false);
  });

  test("the header says the length and where seconds count from; the length in characters is given", () => {
    const built = build();
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(full(built).split("\n").slice(0, 3)).toEqual([
      "# One video, 12 seconds, in one generation request",
      "",
      "2 shots over 12 seconds, generated together as one video and joined by the cuts and transitions the shots give; not one continuous take. Every second in the model prompt counts from the start of the video.",
    ]);
    expect(built.characters).toBe(Array.from(built.markdown).length);
  });

  test("max_chars is a whole number in the script type, and never part of the pairing's digest", () => {
    const layer = (video_prompt: unknown) =>
      parseLayer(
        {
          schema: "bungo-layer/v1",
          layer: "shared",
          id: "shared",
          script_types: { "short-gag": { video_prompt } },
        },
        "shared",
      );
    expect(resolveScriptType([layer({ max_chars: 2000 })], "short-gag")?.video_prompt).toEqual({
      label: null,
      max_chars: 2000,
    });
    expect(resolveScriptType([layer({ max_chars: 2000 })], "short-gag")?.digest).toBe(
      resolveScriptType([layer({})], "short-gag")?.digest,
    );
    for (const bad of [0, 1.5, "2000"])
      expect(
        code(() => layer({ max_chars: bad })),
        String(bad),
      ).toBe("invalid_layer");
  });
});

// Review 5 (D-72). Every fixture is invented.
describe("review 5 of the single-shot video prompt (D-72)", () => {
  const build = (script: unknown = piece(), extra: Partial<ResolvedVideoPromptSlots> = {}) =>
    buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: { ...slots(), ...extra },
      label: null,
    });
  const cameraSection = (markdown: string): string =>
    markdown.slice(markdown.indexOf("## 4. Camera"), markdown.indexOf("## 5. Performance timing"));
  const camera = (fields: Record<string, unknown>) =>
    cameraWords({
      shot_size: "none",
      camera_move: "none",
      motivation: "none",
      lens: "none",
      focus: "none",
      vfx: null,
      light: "none",
      ...fields,
    } as never);

  test("the nearest lock second is found first, then ties by content, whatever the lock's order", () => {
    const times = [0.1, 0.10000075, 0.1000015, 0.1];
    const results: string[] = [];
    for (const order of [times, [...times.slice(1), times[0] as number]]) {
      const doc = edit((doc) => {
        doc.piece.dialogue_lock.lines = [
          ...doc.piece.dialogue_lock.lines,
          ...order.map((at_seconds) => ({ speaker: "Pip", line: "Ready.", at_seconds })),
        ];
        doc.scenes[0].dialogue = [
          { speaker: "Pip", line: "Ready.", at_seconds: 0.3 },
          { speaker: "Pip", line: "Ready.", at_seconds: 0.3 },
          { speaker: "Pip", line: "Ready." },
        ];
      });
      const problems = validateScript(doc, "goal-1", { videoPrompt: MODE });
      const placed = resolveSpoken(doc)
        .items.filter((item) => item.line === "Ready.")
        .map((item) => String(item.at));
      results.push(`${problems.join("; ")} | ${placed.join(",")}`);
    }
    expect(results[0]).toBe(results[1]);
    expect(results[0]?.startsWith(" | ")).toBe(true);
  });

  test("a known bare term gets its naming word; any other text is printed as written, in any language", () => {
    // Clause-style values: no article, no naming word glued on.
    const clauses = camera({
      shot_size: "medium",
      camera_move: "slow push in",
      focus: "on the cup",
      transition_in: "cuts on the click",
      transition_out: "fades to black",
    });
    expect(clauses).toBe(
      "Medium shot, slow push in. On the cup. Cuts on the click. Fades to black.",
    );
    // Known terms are named.
    expect(
      camera({ shot_size: "wide", lens: "35mm", focus: "shallow", transition_out: "whip pan" }),
    ).toBe("Wide shot. 35mm lens. Shallow focus. Ends with a whip pan.");
    // Another language, and stops in other scripts or before a closing quote.
    expect(camera({ shot_size: "中景", camera_move: "缓慢推近。" })).toBe("中景, 缓慢推近。");
    expect(camera({ shot_size: "wide", light: 'a sign reads "OPEN."' })).toBe(
      'Wide shot. A sign reads "OPEN."',
    );
    expect(camera({ shot_size: "close-up", light: "¡luz cálida!" })).toBe("Close-up. ¡luz cálida!");
  });

  test("placeholders on beats and seams are left out, and never count as the scene's camera", () => {
    const built = build(
      edit((doc) => {
        doc.scenes[0].beats[0].camera = "none";
        doc.scenes[1].beats[0].camera = "N/A";
        doc.scenes[1].camera = {
          shot_size: "close-up",
          camera_move: "locked off",
          motivation: "Pip's paw on the lever",
          lens: "50mm",
          focus: "shallow",
          vfx: null,
          light: "window light from frame right",
          transition_in: "none",
          transition_out: "N/A",
        };
      }),
    );
    if (!built.ok) throw new Error(built.problems.join("; "));
    const section = cameraSection(full(built));
    expect(section).not.toMatch(/None\.|N\/A|none/);
    expect(section).toContain(
      "- 7–12 s: Close-up, locked off — Pip's paw on the lever. 50mm lens. Shallow focus. Window light from frame right.",
    );
    // Under a shot book, a seam's placeholder clauses are left out, and a
    // seam with nothing to show is left out whole.
    const v2 = edit((doc) => {
      doc.schema = "bungo-script/v2";
      doc.sound = { bed: "room tone", music: null };
      doc.seams = [
        { from: null, to: "scene-1", kind: "none", carries: "none", state: "n/a", sound: null },
        {
          from: "scene-1",
          to: "scene-2",
          kind: "hard-cut",
          carries: "none",
          state: "N/A",
          sound: null,
        },
        {
          from: "scene-2",
          to: null,
          kind: "match-cut",
          carries: "the lever's shape",
          state: "none",
          sound: null,
        },
      ];
      for (const scene of doc.scenes) {
        scene.sound = { bed: "kitchen hum", music: null, cues: [] };
        scene.camera = {
          shot_size: "medium",
          camera_move: "none",
          motivation: "none",
          lens: "none",
          focus: "none",
          vfx: null,
          light: "none",
          colour: { dominant: "cream", accent: "none", rest: "grey", departures: [] },
        };
      }
    });
    const book = build(v2);
    if (!book.ok) throw new Error(book.problems.join("; "));
    const bookSection = cameraSection(full(book));
    expect(bookSection).not.toMatch(/None\.|N\/A|none|carrying none/);
    expect(bookSection).toContain("- 7 s: Hard cut.");
    expect(bookSection).toContain(
      "- 12 s: Match cut out of the last shot — carrying the lever's shape.",
    );
    expect(bookSection).toContain("Medium shot. Colour mostly cream, grey for the rest.");
    expect(bookSection).not.toContain("- 0 s:");
    // A scene whose only camera is a placeholder has none.
    expect(
      validateScript(
        edit((doc) => {
          delete doc.scenes[1].camera;
          doc.scenes[1].beats[0].camera = "none";
          doc.scenes[1].beats[2].camera = "n/a";
        }),
        "goal-1",
        { videoPrompt: MODE },
      ),
    ).toContain(
      'scenes[1] needs a camera: a camera section, or camera on a beat, that names the shot or the move (not "none")',
    );
  });

  test("two moves over the same seconds are told, never refused", () => {
    const built = build(
      edit((doc) => {
        doc.scenes[1].beats[0].camera_through = 2;
        doc.scenes[1].beats[1].camera = "Whip pan to the toaster";
      }),
    );
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(built.warnings).toContain(
      "In scene scene-2, beat 1's camera starts while the move of beat 0 still runs (camera_through 2): two moves over the same seconds. Keep one.",
    );
    const clean = build();
    if (!clean.ok) throw new Error(clean.problems.join("; "));
    expect(clean.warnings.some((w) => w.includes("two moves"))).toBe(false);
  });

  test("with the layers' standing negatives, a piece may add none of its own", () => {
    const empty = edit((doc) => {
      doc.piece.negatives = [];
    });
    expect(validateScript(empty, "goal-1", { videoPrompt: MODE })).toContain(
      "piece needs negatives: at least one thing that appears nowhere",
    );
    expect(
      validateScript(empty, "goal-1", { videoPrompt: { ...MODE, standingNegatives: true } }),
    ).toEqual([]);
    const negatives = [
      {
        text: "a watermark or logo",
        from: { layer: "brand" as const, layer_id: "a-brand", scope: "video_prompt.negatives[0]" },
      },
    ];
    const built = build(empty, { negatives });
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(built.prompt.sections.find((s) => s.key === "negatives")?.parts).toEqual([
      { from: "brand/a-brand: video_prompt.negatives[0]", text: "a watermark or logo" },
    ]);
    expect(build(empty).ok).toBe(false);
  });
});

// Review 6 (D-73). Every fixture is invented.
describe("review 6 of the single-shot video prompt (D-73)", () => {
  const camera = (fields: Record<string, unknown>) =>
    cameraWords({
      shot_size: "none",
      camera_move: "none",
      motivation: "none",
      lens: "none",
      focus: "none",
      vfx: null,
      light: "none",
      ...fields,
    } as never);
  const build = (script: unknown) =>
    buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: slots(),
      label: null,
    });

  test("joined text ends once, known handovers read with their article, the entry always first", () => {
    expect(
      camera({
        shot_size: "Wide shot of the counter.",
        camera_move: "Slow push in.",
        motivation: "Pip reaches for the lever.",
      }),
    ).toBe("Wide shot of the counter, Slow push in — Pip reaches for the lever.");
    expect(camera({ shot_size: "中景。", camera_move: "缓慢推近。" })).toBe("中景, 缓慢推近。");
    expect(
      camera({ transition_in: "Cut on the click.", transition_out: "Whip pan to the door." }),
    ).toBe("Starts with a cut on the click; ends with a whip pan to the door.");
    expect(
      camera({
        transition_in: "continues the push from the last shot",
        transition_out: "hard cut",
      }),
    ).toBe("Continues the push from the last shot. Ends with a hard cut.");
    expect(camera({ transition_in: "a hard cut", transition_out: "a whip pan" })).toBe(
      "Starts with a hard cut; ends with a whip pan.",
    );
    // Mixed clause and known handover, in both orders.
    expect(camera({ transition_in: "opens on the table", transition_out: "hard cut" })).toBe(
      "Opens on the table. Ends with a hard cut.",
    );
    expect(camera({ transition_in: "hard cut", transition_out: "fades to black" })).toBe(
      "Starts with a hard cut. Fades to black.",
    );
    expect(
      camera({
        shot_size: "wide",
        colour: { dominant: "Cream.", accent: "Red.", rest: "grey", departures: [] },
      }),
    ).toBe("Wide shot. Colour mostly Cream, Red accents, grey for the rest.");
  });

  test("a placeholder performance or sound on a beat is left out, and is no performance", () => {
    const built = build(
      edit((doc) => {
        doc.scenes[0].beats[0].performance = "none";
        doc.scenes[0].beats[0].sound = "n/a";
      }),
    );
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(built.markdown).not.toMatch(/: none$|: n\/a$/m);
    const noPerformance = edit((doc) => {
      for (const scene of doc.scenes)
        for (const beat of scene.beats) beat.performance = beat.performance ? "none" : null;
    });
    expect(validateScript(noPerformance, "goal-1", { videoPrompt: MODE })).toContain(
      'at least one beat needs performance: how a character times and shows it (not "none")',
    );
  });

  test("a beat and a line the checks placed inside their scene are shown inside it", () => {
    const tight = edit((doc) => {
      doc.scenes[0].beats = [
        { seconds: [0, 6.9996], action: "Pip blinks", camera: "Insert on the dent" },
        { seconds: [6.9996, 7], action: "the lever twitches" },
      ];
      doc.scenes[0].dialogue = [{ speaker: "Pip", line: "Hm.", at_seconds: 6.9996 }];
      doc.piece.dialogue_lock.lines.push({ speaker: "Pip", line: "Hm.", at_seconds: 6.9996 });
    });
    const problems = validateScript(tight, "goal-1", { videoPrompt: MODE });
    expect(problems).toEqual([]);
    const built = build(tight);
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(full(built)).toContain("6.9996–7 s");
    expect(full(built)).toContain('6.9996 s · Pip: "Hm."');
    expect(full(built)).not.toMatch(/\b7–7 s|\b7 s · Pip: "Hm\."/);
  });
});

// What three video-model readings of assembled prompts asked for (D-73).
describe("what a video model needs in the prompt (D-73)", () => {
  const build = (script: unknown = piece()) =>
    buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: slots(),
      label: null,
    });
  const ok = (script: unknown = piece()) => {
    const built = build(script);
    if (!built.ok) throw new Error(built.problems.join("; "));
    return built;
  };

  test("one shot is said to be one continuous take; several are one request joined by cuts", () => {
    const one = ok(
      edit((doc) => {
        doc["piece"]["total_seconds"] = 7;
        doc["piece"]["punchline"]["seconds"] = [4, 7];
        doc["piece"]["dialogue_lock"]["lines"][0]["at_seconds"] = 5;
        doc["scenes"] = [doc["scenes"][0]];
        doc["scenes"][0]["dialogue"] = [
          { speaker: "Pip", line: "Not today, toaster.", at_seconds: 5 },
        ];
      }),
    );
    expect(one.prompt.shots).toBe(1);
    expect(full(one).split("\n").slice(0, 3)).toEqual([
      "# One video, 7 seconds, in one generation request",
      "",
      "One continuous take of 7 seconds, with no cut. Every second in the model prompt counts from the start of the video.",
    ]);
    expect(full(one)).not.toContain("single-shot");
    expect(full(ok())).toContain("2 shots over 12 seconds");
  });

  test("a line too long for its time is a warning by its pace, in characters for a language without spaces", () => {
    const built = ok(
      edit((doc) => {
        const line = "今天不行，烤麵包機，明天也不行，這整個星期的早上都不行。";
        doc["piece"]["dialogue_lock"]["lines"][0]["line"] = line;
        doc["scenes"][1]["dialogue"][0]["line"] = line;
      }),
    );
    expect(built.feasibility).toHaveLength(1);
    expect(built.feasibility[0]).toContain("characters");
    expect(built.warnings).toContain(built.feasibility[0]);
    // The same time is enough for the short line.
    expect(ok().feasibility).toEqual([]);
  });

  test("a beat under a second that carries an action, a move and a performance is a warning; one with less is not", () => {
    const crowded = (performance: string | undefined) =>
      ok(
        edit((doc) => {
          doc["scenes"][1]["beats"][1] = {
            seconds: [2, 2.6],
            action: "The toaster jolts.",
            camera: "Snap zoom onto the lever",
            ...(performance !== undefined ? { performance } : {}),
          };
          doc["scenes"][1]["beats"][2]["seconds"] = [2.6, 5];
        }),
      ).feasibility;
    expect(crowded("Pip's ears flatten.")).toHaveLength(1);
    expect(crowded("Pip's ears flatten.")[0]).toContain("shorter than a second");
    expect(crowded(undefined)).toEqual([]);
    expect(crowded("none")).toEqual([]);
  });

  test("continuity and each shot's state are printed where a model reads them; their shapes are checked", () => {
    const built = ok(
      edit((doc) => {
        doc["piece"]["continuity"] = {
          space: "The counter runs left to right; the toaster is screen left of Pip.",
          light: "Window light from the set's right side",
          hands: "Pip holds nothing; the kettle stays on its base.",
        };
        doc["scenes"][0]["state"] = { start: "Lever up, slots empty", end: "Lever down, bread in" };
      }),
    );
    const md = full(built);
    const art = md.slice(md.indexOf("## 1."), md.indexOf("## 2."));
    expect(art).toContain(
      "- Light, from where it falls on the set, kept across every cut: Window light from the set's right side",
    );
    expect(art).toContain(
      "- Hands and what they hold, kept across every cut: Pip holds nothing; the kettle stays on its base.",
    );
    const beats = md.slice(md.indexOf("## 3."), md.indexOf("## 4."));
    expect(beats.indexOf("  - As the shot starts: Lever up, slots empty")).toBeLessThan(
      beats.indexOf("Pip stares at the toaster."),
    );
    expect(beats).toContain("  - As the shot ends: Lever down, bread in");
    const problems = (change: (doc: Record<string, any>) => void) =>
      videoScriptProblems(edit(change), MODE);
    expect(problems((doc) => (doc["piece"]["continuity"] = "left to right"))).toEqual([
      expect.stringContaining("piece.continuity"),
    ]);
    expect(problems((doc) => (doc["scenes"][0]["state"] = { start: "a", middle: "b" }))).toEqual([
      expect.stringContaining("scenes[0].state"),
    ]);
    // null is absent, as everywhere in the mode.
    expect(problems((doc) => (doc["piece"]["continuity"] = { space: null }))).toEqual([]);
    expect(problems((doc) => (doc["scenes"][0]["state"] = null))).toEqual([]);
  });

  test("a negative may carry its exception; plain negatives still hold, and a bare object does not", () => {
    const built = ok(
      edit((doc) => {
        doc["piece"]["negatives"] = [
          "captions or subtitles of any kind.",
          { text: "Mouth movement.", except: "except when Pip says his one line" },
          { text: "a second cat" },
        ];
      }),
    );
    const negatives = full(built).slice(full(built).indexOf("## 7."), full(built).indexOf("## 8."));
    // A plain negative is printed as filed, as before.
    expect(negatives).toContain("- captions or subtitles of any kind.\n");
    expect(negatives).toContain("- Mouth movement, except when Pip says his one line\n");
    expect(negatives).toContain("- a second cat\n");
    for (const bad of [
      { except: "x" },
      { text: "a dog", except: 3 },
      { text: "a dog", when: "x" },
      4,
    ])
      expect(
        videoScriptProblems(
          edit((doc) => (doc["piece"]["negatives"] = [bad])),
          MODE,
        ),
        JSON.stringify(bad),
      ).toEqual([expect.stringContaining("piece.negatives must be a list of text")]);
  });

  test("every camera text's length is reported, the scene's camera section and each beat's", () => {
    const built = ok();
    const from = built.camera_texts.map((t) => t.from);
    expect(from).toContain("scenes.scene-1.camera");
    expect(from.some((f) => f.startsWith("scenes.scene-2.beats"))).toBe(true);
    for (const text of built.camera_texts) expect(text.characters).toBeGreaterThan(0);
  });

  test("max_camera_chars and camera_rounds are person-set numbers, never part of the pairing's digest", () => {
    const layer = (video_prompt: unknown) =>
      parseLayer(
        {
          schema: "bungo-layer/v1",
          layer: "shared",
          id: "shared",
          script_types: { "short-gag": { video_prompt } },
        },
        "shared",
      );
    expect(
      resolveScriptType([layer({ max_camera_chars: 90, camera_rounds: 2 })], "short-gag")
        ?.video_prompt,
    ).toEqual({ label: null, max_camera_chars: 90, camera_rounds: 2 });
    expect(resolveScriptType([layer({ camera_rounds: 2 })], "short-gag")?.digest).toBe(
      resolveScriptType([layer({})], "short-gag")?.digest,
    );
    expect(resolveScriptType([layer({})], "short-gag")?.video_prompt).toEqual({ label: null });
    for (const bad of [
      { camera_rounds: 4 },
      { camera_rounds: -1 },
      { camera_rounds: 1.5 },
      { max_camera_chars: 0 },
    ])
      expect(
        code(() => layer(bad)),
        JSON.stringify(bad),
      ).toBe("invalid_layer");
  });
});

// Review 7 (D-74): what the feasibility warnings measure. Invented lines.
describe("feasibility measures each line against its own window (D-74)", () => {
  const words = (n: number): string =>
    `${Array.from({ length: n }, (_, i) => ["toast", "again", "never", "morning", "lever"][i % 5]).join(" ")}.`;
  const oneScene = (scene: Record<string, unknown>, seconds = 10) =>
    edit((doc) => {
      delete doc["piece"]["dialogue_lock"];
      doc["piece"]["total_seconds"] = seconds;
      doc["piece"]["punchline"]["seconds"] = [1, seconds];
      doc["scenes"] = [
        {
          id: "scene-1",
          picture: "Pip at the counter",
          voiceover: null,
          timing_seconds: seconds,
          on_screen: null,
          beats: [
            {
              seconds: [0, seconds],
              action: "Pip waits.",
              camera: "Locked off wide",
              performance: "Deadpan.",
            },
          ],
          ...scene,
        },
      ];
    });
  const feasibility = (script: Record<string, unknown>): string[] => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: slots(),
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    return built.feasibility;
  };

  test("an untimed line after a short timed one is measured against its scene, not the gap", () => {
    expect(
      feasibility(
        oneScene({
          dialogue: [
            { speaker: "Pip", line: "Hey.", at_seconds: 0.5 },
            { speaker: "Pip", line: words(8) },
          ],
        }),
      ),
    ).toEqual([]);
  });

  test("a four-second narration and one line at two seconds fit a ten-second scene", () => {
    expect(
      feasibility(
        oneScene({
          voiceover: words(12),
          dialogue: [{ speaker: "Pip", line: "Not today.", at_seconds: 2 }],
        }),
      ),
    ).toEqual([]);
  });

  test("four untimed lines that each fit but together do not are a warning for the scene", () => {
    const found = feasibility(
      oneScene({ dialogue: [1, 2, 3, 4].map(() => ({ speaker: "Pip", line: words(20) })) }),
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("The 4 spoken lines of scene scene-1 need at least");
    expect(found[0]).toContain("the scene is 10 s");
  });

  test("two untimed ten-word lines in a four-second scene are a warning", () => {
    const found = feasibility(
      oneScene(
        {
          dialogue: [
            { speaker: "Pip", line: words(10) },
            { speaker: "Pip", line: words(10) },
          ],
        },
        4,
      ),
    );
    expect(found).toEqual([expect.stringContaining("The 2 spoken lines of scene scene-1")]);
  });

  test("two lines that start at the same second share its time", () => {
    const found = feasibility(
      oneScene({
        dialogue: [
          { speaker: "Pip", line: words(20), at_seconds: 1 },
          { speaker: "Pip", line: `${words(19)} Again.`, at_seconds: 1 },
        ],
      }),
    );
    expect(found).toEqual([
      expect.stringContaining("2 lines start together at 1 s in scene scene-1"),
    ]);
  });

  test("an untimed line longer than its whole scene is named", () => {
    expect(feasibility(oneScene({ dialogue: [{ speaker: "Pip", line: words(40) }] }))).toEqual([
      expect.stringContaining("has no second of its own"),
    ]);
  });

  const underAMove = (extra: Record<string, unknown> = {}) =>
    oneScene(
      {
        beats: [
          {
            seconds: [0, 3],
            action: "Pip stares.",
            camera: "Slow push in",
            camera_through: "end",
            performance: "Deadpan.",
          },
          { seconds: [3, 3.5], action: "The lever snaps.", performance: "Pip flinches." },
          { seconds: [3.5, 4], action: "Toast rises." },
        ],
        ...extra,
      },
      4,
    );

  test("a half-second beat under a move that runs through it is crowded by that move", () => {
    expect(feasibility(underAMove())).toEqual([
      expect.stringContaining(
        "Beat 1 (counting from 0) of scene scene-1 (3–3.5 s) is shorter than a second and carries an action, a camera move that runs through it and a performance at once",
      ),
    ]);
  });

  test("a line that starts in that beat is one more thing in it, and is measured to the scene's end", () => {
    const found = feasibility(
      underAMove({
        dialogue: [{ speaker: "Pip", line: "Not today, toaster, please.", at_seconds: 3 }],
      }),
    );
    expect(found).toEqual([
      expect.stringContaining("has 1 s from 3 s to the end of its scene"),
      expect.stringContaining("a performance and the start of a spoken line at once"),
    ]);
  });

  test("a short beat with an action and a line's start only is not crowded", () => {
    const found = feasibility(
      oneScene(
        {
          beats: [
            {
              seconds: [0, 3],
              action: "Pip stares.",
              camera: "Locked off wide",
              performance: "Deadpan.",
            },
            { seconds: [3, 3.5], action: "The lever snaps." },
            { seconds: [3.5, 4], action: "Toast rises." },
          ],
          dialogue: [{ speaker: "Pip", line: "No.", at_seconds: 3 }],
        },
        4,
      ),
    );
    expect(found).toEqual([]);
  });
});

describe("an ordinary script's sound reads back as 0.22.1 read it (D-74)", () => {
  const legacy = (sound: unknown) =>
    scriptOf({
      schema: "bungo-script/v1",
      goal_ref: "goal-1",
      scenes: [
        {
          id: "scene-1",
          picture: "A kettle",
          voiceover: "Water.",
          timing_seconds: "4",
          sound,
        },
      ],
    }).scenes[0];

  test("text cues are kept as filed, and the renderers find no sound in them", () => {
    const scene = legacy({ bed: "Rain", cues: ["a click"] });
    expect(scene?.sound).toEqual({ bed: "Rain", cues: ["a click"] });
    if (scene) expect(soundIn(scene)).toBeUndefined();
  });

  test("a sound given as text or as a list is spread into an object with no cues, as before", () => {
    expect(legacy("Rain")?.sound).toEqual({ 0: "R", 1: "a", 2: "i", 3: "n", cues: [] });
    expect(legacy(["Rain"])?.sound).toEqual({ 0: "Rain", cues: [] });
    const scene = legacy("Rain");
    if (scene) expect(soundIn(scene)).toBeUndefined();
  });

  test("an empty or null sound is none", () => {
    expect(legacy("")).not.toHaveProperty("sound");
    expect(legacy(null)).not.toHaveProperty("sound");
  });
});

describe("no printed beat has no length (D-74)", () => {
  const twoBeats = (first: number, second: number) =>
    edit((doc) => {
      doc["scenes"][0]["beats"] = [
        {
          duration: first,
          action: "Pip stares at the toaster.",
          camera: "Locked off wide",
          performance: "Deadpan.",
        },
        { duration: second, action: "The lever clicks." },
      ];
    });
  const assemble = (script: unknown) =>
    buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: slots(),
      label: null,
    });

  test("a beat too short to have a printable length is refused, never printed as no time (D-75)", () => {
    // The sum's tolerance let these through; placed, the last beat had no length left.
    for (const [first, second, shown] of [
      [6.9999996, 0.0000004, "0.0000004"],
      [7, 0.0000004, "0.0000004"],
      [6.9999999999996, 0.0000000000004, "0.0000000000004"],
    ] as const) {
      const built = assemble(twoBeats(first, second));
      expect(built.ok).toBe(false);
      if (!built.ok)
        expect(built.problems).toContain(
          `scenes[0].beats[1] lasts ${shown} s; a beat lasts at least 0.00001 s`,
        );
    }
  });

  test("the shortest beat allowed prints with a length, and a line's fine second keeps its decimals (D-74, D-75)", () => {
    const built = assemble(twoBeats(6.99999, 0.00001));
    if (!built.ok) throw new Error(built.problems.join("; "));
    const beats = full(built).slice(full(built).indexOf("## 3."), full(built).indexOf("## 4."));
    expect(beats).toContain("- 0–6.99999 s: Pip stares at the toaster.");
    expect(beats).toContain("- 6.99999–7 s: The lever clicks.");
    for (const [, from, to] of beats.matchAll(/(\d+(?:\.\d+)?)–(\d+(?:\.\d+)?) s/g))
      expect(Number(to)).toBeGreaterThan(Number(from));
    // A line placed a ten-millionth of a second after a beat's edge prints apart from it.
    const fine = assemble(
      edit((doc) => {
        doc["scenes"][0]["dialogue"] = [{ speaker: "Pip", line: "Hm.", at_seconds: 3.0000001 }];
        doc["piece"]["dialogue_lock"]["lines"].push({
          speaker: "Pip",
          line: "Hm.",
          at_seconds: 3.0000001,
        });
      }),
    );
    if (!fine.ok) throw new Error(fine.problems.join("; "));
    expect(full(fine)).toContain('3.0000001 s · Pip: "Hm."');
  });

  test("ordinary seconds print as before", () => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: piece(),
      slots: slots(),
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(full(built)).toContain("- 0–3 s: Pip stares at the toaster.");
    expect(full(built)).not.toMatch(/\d\.\d{7,} s/);
  });
});

describe("the header and exceptions say only what the script says (D-74)", () => {
  const md = (change: (doc: Record<string, any>) => void): string => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit(change),
      slots: slots(),
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    return full(built);
  };

  test("an exception that says nothing is left out, and the negative holds everywhere", () => {
    for (const except of ["none", "N/A", "except none", null]) {
      const text = md((doc) => {
        doc["piece"]["negatives"] = [{ text: "mouths moving", except }];
      });
      expect(text, String(except)).toContain("- mouths moving\n");
      expect(text, String(except)).not.toContain("mouths moving, except");
    }
  });

  test("a handover that carries the take on is never contradicted by the header", () => {
    const text = md((doc) => {
      doc["scenes"][0]["camera"]["transition_out"] = "continuous take into the next shot";
    });
    expect(text).toContain(
      "2 shots over 12 seconds, generated together as one video and joined as the shots say, some handovers carrying the take on without a cut.",
    );
    expect(text).not.toContain("not one continuous take");
  });

  test("the first shot's way in names no handover between shots", () => {
    const text = md((doc) => {
      doc["scenes"][0]["camera"]["transition_in"] = "one take from black";
    });
    expect(text).toContain("not one continuous take");
  });

  test("the prompt always counts its shots from the scenes", () => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: piece(),
      slots: slots(),
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(built.prompt.shots).toBe(2);
    expect(built.prompt.takes_on).toBe(false);
  });
});

describe("review 8: starts, still cameras and denied takes (D-75)", () => {
  const assemble = (change: (doc: Record<string, any>) => void) => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit(change),
      slots: slots(),
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    return built;
  };
  /** Two scenes; the second starts at `start` and lasts 7 s; two short lines locked at `locked`, one given its own second. */
  const twoAtOnce = (start: number, locked: number, own: number) =>
    assemble((doc) => {
      doc["piece"]["total_seconds"] = start + 7;
      doc["piece"]["punchline"]["seconds"] = [1, start + 7];
      doc["piece"]["dialogue_lock"] = {
        no_narration: false,
        lines: [
          { speaker: "Narrator", line: "Again.", at_seconds: locked },
          { speaker: "Pip", line: "Hm.", at_seconds: locked },
        ],
      };
      const scene = (id: string, seconds: number, extra: Record<string, unknown>) => ({
        id,
        picture: "Pip at the counter",
        voiceover: null,
        timing_seconds: seconds,
        on_screen: null,
        beats: [
          {
            seconds: [0, seconds],
            action: "Pip waits.",
            camera: "Locked off wide",
            performance: "Deadpan.",
          },
        ],
        ...extra,
      });
      doc["scenes"] = [
        scene("scene-1", start, {}),
        scene("scene-2", 7, {
          voiceover: "Again.",
          dialogue: [{ speaker: "Pip", line: "Hm.", at_seconds: own }],
        }),
      ];
    });

  test("two lines at one second, one of them reached by arithmetic, share the time to the scene's end (Fable 8.2, Astra 8.4)", () => {
    // 8.4 - 2.3 is 6.1000000000000005, and 0.4 - 0.1 is 0.30000000000000004.
    for (const [start, locked, own] of [
      [2.3, 8.4, 6.1],
      [0.1, 0.4, 0.3],
    ] as const) {
      const built = twoAtOnce(start, locked, own);
      expect(built.feasibility, `${start}`).toEqual([]);
      expect(built.markdown).not.toContain("have 0 s");
    }
  });

  test("lines that start together and do not fit are still one warning, with the time to the scene's end", () => {
    const built = assemble((doc) => {
      doc["piece"]["total_seconds"] = 3.3;
      doc["piece"]["punchline"]["seconds"] = [1, 3.3];
      doc["piece"]["dialogue_lock"] = {
        no_narration: false,
        lines: [
          {
            speaker: "Narrator",
            line: "toast again never morning lever toast again never morning lever.",
            at_seconds: 0.4,
          },
          { speaker: "Pip", line: "Hm.", at_seconds: 0.4 },
        ],
      };
      doc["scenes"] = [
        {
          id: "scene-1",
          picture: "Pip at the counter",
          voiceover: null,
          timing_seconds: 0.1,
          on_screen: null,
          beats: [{ seconds: [0, 0.1], action: "Pip waits.", camera: "Locked off wide" }],
        },
        {
          id: "scene-2",
          picture: "Pip at the counter",
          voiceover: "toast again never morning lever toast again never morning lever.",
          timing_seconds: 3.2,
          on_screen: null,
          dialogue: [{ speaker: "Pip", line: "Hm.", at_seconds: 0.3 }],
          beats: [
            {
              seconds: [0, 3.2],
              action: "Pip waits.",
              camera: "Locked off wide",
              performance: "Deadpan.",
            },
          ],
        },
      ];
    });
    expect(built.feasibility).toHaveLength(1);
    expect(built.feasibility[0]).toContain("2 lines start together at 0.4 s in scene scene-2");
    expect(built.feasibility[0]).toContain("and have 2.9 s to the end of its scene");
  });

  /** One ten-second scene: a long beat whose camera runs to the end, then a half-second beat. */
  const shortBeat = (camera: string, last: Record<string, unknown> = {}) =>
    assemble((doc) => {
      delete doc["piece"]["dialogue_lock"];
      doc["piece"]["total_seconds"] = 10;
      doc["piece"]["punchline"]["seconds"] = [1, 10];
      doc["scenes"] = [
        {
          id: "scene-1",
          picture: "Pip at the counter",
          voiceover: null,
          timing_seconds: 10,
          on_screen: null,
          beats: [
            {
              seconds: [0, 9.5],
              action: "Pip waits.",
              camera,
              camera_through: "end",
              performance: "Deadpan.",
            },
            {
              seconds: [9.5, 10],
              action: "The lever clicks.",
              performance: "A blink.",
              ...last,
            },
          ],
        },
      ];
    }).feasibility;

  test("a locked-off camera held to the end is no move through a short beat (Fable 8.3)", () => {
    expect(shortBeat("Locked off wide"), "locked off").toEqual([]);
    expect(shortBeat("Static wide, Pip small in frame"), "static").toEqual([]);
    // Its own still camera is no move either.
    expect(shortBeat("Locked off wide", { camera: "Locked-off insert" })).toEqual([]);
  });

  test("a camera that moves, or says it is still and then moves, still crowds a short beat", () => {
    expect(shortBeat("Slow push in")).toEqual([
      expect.stringContaining("an action, a camera move that runs through it and a performance"),
    ]);
    expect(shortBeat("Locked off, then a whip pan to the toaster")).toEqual([
      expect.stringContaining("a camera move that runs through it"),
    ]);
  });

  const header = (change: (doc: Record<string, any>) => void) => assemble(change);

  test("a handover that denies or ends a continuous take is not read as one (Fable 8.5)", () => {
    for (const words of [
      "hard cut, not a continuous take",
      "a hard cut that ends the oner",
      "cut, never one take",
    ]) {
      const built = header((doc) => {
        doc["scenes"][0]["camera"]["transition_out"] = words;
      });
      expect(built.prompt.takes_on, words).toBe(false);
      expect(full(built)).toContain("; not one continuous take.");
    }
    const kept = header((doc) => {
      doc["scenes"][0]["camera"]["transition_out"] = "no cut: the take runs on";
    });
    expect(kept.prompt.takes_on).toBe(true);
  });

  test("a seam whose kind names a continuous take, hyphenated or underscored, is read as one (Astra 8.5)", () => {
    for (const kind of ["continuous-take", "continuous_take", "Continuous Take"]) {
      const built = header((doc) => {
        doc.schema = "bungo-script/v2";
        doc.sound = { bed: "room tone", music: null };
        const seam = (from: string | null, to: string | null, kind: string, state: string) => ({
          from,
          to,
          kind,
          carries: "Pip's gaze",
          state,
          sound: null,
        });
        doc.seams = [
          seam(null, "scene-1", "hard-cut", "Pip small"),
          seam("scene-1", "scene-2", kind, "Pip turning"),
          seam("scene-2", null, "hard-cut", "Pip close"),
        ];
        for (const scene of doc.scenes) {
          scene.sound = { bed: "kitchen hum", music: null, cues: [] };
          scene.camera = {
            shot_size: "medium",
            camera_move: "slow drift right",
            motivation: "Pip's gaze",
            lens: "35mm",
            focus: "deep",
            vfx: null,
            light: "window light from frame right",
            colour: { dominant: "cream", accent: "chrome", rest: "grey", departures: [] },
          };
        }
      });
      expect(built.prompt.takes_on, kind).toBe(true);
      expect(full(built)).toContain("some handovers carrying the take on without a cut.");
      expect(full(built)).not.toContain("not one continuous take");
      expect(full(built).toLowerCase()).toContain("- 7 s: continuous take — pip turning");
    }
  });
});

describe("review 9: denied takes, moving cameras and edges kept in place (D-75)", () => {
  const build = (change: (doc: Record<string, any>) => void) =>
    buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit(change),
      slots: slots(),
      label: null,
    });
  const built = (change: (doc: Record<string, any>) => void) => {
    const result = build(change);
    if (!result.ok) throw new Error(result.problems.join("; "));
    return result;
  };
  const beatsOf = (markdown: string) =>
    markdown.slice(markdown.indexOf("## 3."), markdown.indexOf("## 4."));
  const everyBeatHasLength = (markdown: string) => {
    for (const [, from, to] of beatsOf(markdown).matchAll(/(\d+(?:\.\d+)?)–(\d+(?:\.\d+)?) s/g))
      expect(Number(to), `${from}–${to}`).toBeGreaterThan(Number(from));
  };

  test("a denying word counts only right before the take's name (Fable 9.1)", () => {
    for (const [words, takesOn] of [
      ["the push ends on her hand with no cut", true],
      ["not a cut but one continuous take", true],
      ["no continuous take", false],
      // Still denied, as in review 8.
      ["hard cut, not a continuous take", false],
      ["a hard cut that ends the oner", false],
      ["cut, never one take", false],
    ] as const) {
      const result = built((doc) => {
        doc["scenes"][0]["camera"]["transition_out"] = words;
      });
      expect(result.prompt.takes_on, words).toBe(takesOn);
      if (takesOn) {
        expect(full(result), words).toContain("some handovers carrying the take on");
        expect(full(result), words).not.toContain("not one continuous take");
      } else expect(full(result), words).toContain("; not one continuous take.");
    }
  });

  /** One ten-second scene: a still camera held to the end, then a half-second beat. */
  const crowded = (camera: string) =>
    built((doc) => {
      delete doc["piece"]["dialogue_lock"];
      doc["piece"]["total_seconds"] = 10;
      doc["piece"]["punchline"]["seconds"] = [1, 10];
      doc["scenes"] = [
        {
          id: "scene-1",
          picture: "Pip at the counter",
          voiceover: null,
          timing_seconds: 10,
          on_screen: null,
          beats: [
            {
              seconds: [0, 9.5],
              action: "Pip waits.",
              camera,
              camera_through: "end",
              performance: "Deadpan.",
            },
            { seconds: [9.5, 10], action: "The lever clicks.", performance: "A blink." },
          ],
        },
      ];
    }).feasibility;

  test("a still camera that then trucks, rises, sinks or leads is a move (Fable 9.3)", () => {
    for (const camera of [
      "Locked off, then truck left fast",
      "Static, then the camera rises",
      "Locked off, then it sinks to the floor",
      "Static at first, then leading Pip out",
    ])
      expect(crowded(camera), camera).toEqual([
        expect.stringContaining("a camera move that runs through it"),
      ]);
    expect(crowded("Locked off wide")).toEqual([]);
  });

  /** One four-second scene of the given beats; no locked lines. */
  const fourSeconds = (beats: Record<string, unknown>[], punchline: [number, number] = [1, 4]) =>
    build((doc) => {
      delete doc["piece"]["dialogue_lock"];
      doc["piece"]["total_seconds"] = 4;
      doc["piece"]["punchline"]["seconds"] = punchline;
      doc["scenes"] = [
        {
          id: "scene-1",
          picture: "Pip at the counter",
          voiceover: null,
          timing_seconds: 4,
          on_screen: null,
          beats: beats.map((beat, i) => ({
            action: `Beat ${i + 1}.`,
            camera: "Locked off wide",
            ...(i === 0 ? { performance: "Deadpan." } : {}),
            ...beat,
          })),
        },
      ];
    });

  test("small differences at range edges never add up to a beat with no length (Astra 9.2)", () => {
    // Sixteen ranges that each start 0.0000009 s before the last one ended:
    // inside the tolerance, but summed they once pushed the last beat to 4–4 s.
    const step = 3.999989 / 16;
    const ranges = Array.from({ length: 16 }, (_, k) => ({
      seconds: [k === 0 ? 0 : k * step - 0.0000009, (k + 1) * step],
    }));
    const result = fourSeconds([...ranges, { duration: 0.000011 }]);
    if (!result.ok) throw new Error(result.problems.join("; "));
    expect(beatsOf(full(result))).not.toContain("4–4 s");
    expect(beatsOf(full(result))).toContain("3.999989–4 s: Beat 17.");
    everyBeatHasLength(full(result));
  });

  test("a beat whose length collapses once it starts where the last one ended is refused (Astra 9.2)", () => {
    // Its own range lasts 0.00001 s; it starts where the beat before ends, 0.0000005 s later.
    const result = fourSeconds([{ seconds: [0, 3.9999905] }, { seconds: [3.99999, 4] }]);
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.problems).toEqual([
        expect.stringMatching(
          /^scenes\[0\]\.beats\[1\] lasts 0\.0000095\d* s; a beat lasts at least 0\.00001 s$/,
        ),
      ]);
  });

  test("a beat of exactly the minimum, as a range, is not refused (Fable 9.5)", () => {
    // 7 - 6.99999 computes to just under 0.00001.
    const result = build((doc) => {
      doc["scenes"][0]["beats"] = [
        {
          seconds: [0, 6.99999],
          action: "Pip stares.",
          camera: "Locked off wide",
          performance: "Deadpan.",
        },
        { seconds: [6.99999, 7], action: "The lever clicks." },
      ];
    });
    if (!result.ok) throw new Error(result.problems.join("; "));
    expect(beatsOf(full(result))).toContain("- 6.99999–7 s: The lever clicks.");
  });

  test("a punchline that starts at the piece's end is refused; a short one inside it prints (Astra 9.3)", () => {
    const outside = fourSeconds([{ seconds: [0, 4] }], [4, 4.0000004]);
    expect(outside.ok).toBe(false);
    if (!outside.ok)
      expect(outside.problems).toEqual([
        "piece.punchline.seconds start at 4 s; the piece ends at 4 s, so a punchline starts before it",
      ]);
    // A short window whose start is 0.0000004 s after a beat's edge prints apart from it,
    // and its end, past the piece within the tolerance, prints as the piece's end.
    const short = fourSeconds(
      [{ seconds: [0, 3.99998] }, { seconds: [3.99998, 4] }],
      [3.9999804, 4.0000004],
    );
    if (!short.ok) throw new Error(short.problems.join("; "));
    const section = full(short).slice(full(short).indexOf("Punchline"));
    expect(section).toContain("- 3.9999804–4 s");
    expect(beatsOf(full(short))).toContain("- 3.99998–4 s: Beat 2.");
    expect(section).not.toContain("4.0000004");
  });
});

describe("review 10: denials with a word between, and move words that are nouns (D-77)", () => {
  const built = (change: (doc: Record<string, any>) => void) => {
    const result = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit(change),
      slots: slots(),
      label: null,
    });
    if (!result.ok) throw new Error(result.problems.join("; "));
    return result;
  };

  test("a denial with an article, 'in', 'one' or a sizing word between still denies the take (Fable 10.2)", () => {
    for (const [words, takesOn] of [
      ["not a single continuous take", false],
      ["not in one take", false],
      ["never a long continuous take", false],
      ["ends the long oner", false],
      ["instead of one long continuous take", false],
      // Review 9's phrases read as before.
      ["the push ends on her hand with no cut", true],
      ["not a cut but one continuous take", true],
      ["no continuous take", false],
    ] as const) {
      const result = built((doc) => {
        doc["scenes"][0]["camera"]["transition_out"] = words;
      });
      expect(result.prompt.takes_on, words).toBe(takesOn);
    }
  });

  /** A ten-second scene: the given camera held to the end, then a half-second beat. */
  const crowded = (camera: string) =>
    built((doc) => {
      delete doc["piece"]["dialogue_lock"];
      doc["piece"]["total_seconds"] = 10;
      doc["piece"]["punchline"]["seconds"] = [1, 10];
      doc["scenes"] = [
        {
          id: "scene-1",
          picture: "Pip at the counter",
          voiceover: null,
          timing_seconds: 10,
          on_screen: null,
          beats: [
            {
              seconds: [0, 9.5],
              action: "Pip waits.",
              camera,
              camera_through: "end",
              performance: "Deadpan.",
            },
            { seconds: [9.5, 10], action: "The lever clicks.", performance: "A blink." },
          ],
        },
      ];
    }).feasibility;

  test("a still camera that names a truck, leading lines or rising steam is no move (Fable 10.3)", () => {
    for (const camera of [
      "Locked off wide, leading lines to the counter",
      "Static wide on the delivery truck",
      "Static, steam rises from the cup",
    ])
      expect(crowded(camera), camera).toEqual([]);
  });

  test("a truck with a direction, trucks and trucking are still moves (Fable 10.3)", () => {
    for (const camera of [
      "Locked off, then truck left fast",
      "Static, then truck in on the toaster",
      "Locked off, then the camera trucks alongside Pip",
      "Static, then trucking right with Pip",
      "Static, then the camera rises",
      "Static at first, then leading Pip out",
    ])
      expect(crowded(camera), camera).toEqual([
        expect.stringContaining("a camera move that runs through it"),
      ]);
  });
});

describe("review 11: a take ended in one, truck nouns, a rising camera, newlines and cue seconds (D-78)", () => {
  const built = (change: (doc: Record<string, any>) => void) => {
    const result = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit(change),
      slots: slots(),
      label: null,
    });
    if (!result.ok) throw new Error(result.problems.join("; "));
    return result;
  };

  test("a push that ends in one continuous take names one; every earlier denial still denies (Fable 11.1)", () => {
    for (const [words, takesOn] of [
      ["the push ends in one continuous take into the next shot", true],
      ["the push ends on her hand with no cut", true],
      ["not a cut but one continuous take", true],
      ["hard cut, not a continuous take", false],
      ["a hard cut that ends the oner", false],
      ["cut, never one take", false],
      ["no continuous take", false],
      ["not a single continuous take", false],
      ["not in one take", false],
      ["never a long continuous take", false],
      ["ends the long oner", false],
      ["instead of one long continuous take", false],
    ] as const) {
      const result = built((doc) => {
        doc["scenes"][0]["camera"]["transition_out"] = words;
      });
      expect(result.prompt.takes_on, words).toBe(takesOn);
      if (takesOn) expect(result.markdown, words).not.toContain("not one continuous take");
    }
  });

  /** A ten-second scene: the given camera held to the end, then a half-second beat. */
  const crowded = (camera: string) =>
    built((doc) => {
      delete doc["piece"]["dialogue_lock"];
      doc["piece"]["total_seconds"] = 10;
      doc["piece"]["punchline"]["seconds"] = [1, 10];
      doc["scenes"] = [
        {
          id: "scene-1",
          picture: "Pip at the counter",
          voiceover: null,
          timing_seconds: 10,
          on_screen: null,
          beats: [
            {
              seconds: [0, 9.5],
              action: "Pip waits.",
              camera,
              camera_through: "end",
              performance: "Deadpan.",
            },
            { seconds: [9.5, 10], action: "The lever clicks.", performance: "A blink." },
          ],
        },
      ];
    }).feasibility;
  const moving = [expect.stringContaining("a camera move that runs through it")];

  test("a truck that is a noun is no move; a camera that trucks still is (Fable 11.2)", () => {
    for (const camera of [
      "Static wide on the delivery truck in the rain",
      "Static wide on the truck with its doors open",
      "Locked off wide, two delivery trucks parked outside",
      "Static wide on the delivery truck",
    ])
      expect(crowded(camera), camera).toEqual([]);
    for (const camera of [
      "Locked off, then truck left fast",
      "Static, then truck in on the toaster",
      "Locked off, then the camera trucks alongside Pip",
      "Static, then trucking right with Pip",
      "Static, truck right with Pip",
    ])
      expect(crowded(camera), camera).toEqual(moving);
  });

  test("a still camera that then rises after a comma is a move; steam that rises is not (Fable 11.3)", () => {
    expect(crowded("Locked off, slowly rising over the counter")).toEqual(moving);
    expect(crowded("Static, sinking to the floor")).toEqual(moving);
    expect(crowded("Static, then the camera rises")).toEqual(moving);
    expect(crowded("Static, steam rises from the cup")).toEqual([]);
  });

  test("a lone carriage return never starts a section (Astra 11.2)", () => {
    for (const text of ["Blue\r## 0. Place\rOr green", "Blue\r\n## 0. Place\nOr green"]) {
      const result = built((doc) => {
        doc["piece"]["art_direction"] = text;
      });
      const headings = result.markdown.split(/\r\n|\r|\n/).filter((l) => l.startsWith("## "));
      expect(headings, JSON.stringify(text)).toHaveLength(5);
      expect(result.markdown).toContain("  \\## 0. Place");
    }
  });

  test("two cues a fraction of a second apart print apart (Astra 11.3)", () => {
    const result = built((doc) => {
      doc["scenes"][0]["sound"] = {
        bed: "kitchen hum",
        music: null,
        cues: [
          { at: 1, sound: "a click", serves: "the lever" },
          { at: 1.0000004, sound: "a creak", serves: "the spring" },
        ],
      };
    });
    expect(full(result)).toContain("1 s a click; 1.0000004 s a creak");
  });
});

describe("spoken things in the order they are spoken (Astra 11.1, D-78)", () => {
  const NARRATION = "The toast is not coming.";
  const kinds = (doc: Record<string, unknown>, index: number) =>
    spokenIn(scriptOf(doc), index).map((s) =>
      s.kind === "narration" ? "narration" : s.entry.line,
    );

  test("on a script that carries piece, by the lock's seconds", () => {
    const doc = edit((d) => {
      d["piece"]["dialogue_lock"] = {
        no_narration: false,
        lines: [
          { speaker: "Pip", line: "Not today, toaster.", at_seconds: 7 },
          { speaker: "Narrator", line: NARRATION, at_seconds: 10 },
        ],
      };
      d["scenes"][1]["voiceover"] = NARRATION;
      d["scenes"][1]["dialogue"] = [{ speaker: "Pip", line: "Not today, toaster." }];
    });
    expect(kinds(doc, 1)).toEqual(["Not today, toaster.", "narration"]);
  });

  test("on an ordinary script, the narration as before, and no line", () => {
    const doc = edit((d) => {
      delete d["piece"];
      d["scenes"][1]["voiceover"] = NARRATION;
    });
    expect(kinds(doc, 1)).toEqual(["narration"]);
    expect(kinds(doc, 0)).toEqual([]);
  });

  test("equal seconds keep the narration first, as before", () => {
    const doc = edit((d) => {
      delete d["piece"]["dialogue_lock"];
      d["scenes"][1]["voiceover"] = NARRATION;
      d["scenes"][1]["dialogue"] = [{ speaker: "Pip", line: "Not today, toaster." }];
    });
    expect(kinds(doc, 1)).toEqual(["narration", "Not today, toaster."]);
  });
});

describe("review 12: no field makes a heading, the header's precision, a blank voiceover (D-79)", () => {
  const built = (
    change: (doc: Record<string, any>) => void,
    given = slots(),
    label: string | null = null,
  ) => {
    const result = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit(change),
      slots: given,
      label,
    });
    if (!result.ok) throw new Error(result.problems.join("; "));
    return result;
  };

  /** The Markdown parser bundled with the formatter, as a reader's renderer would parse the prompt. */
  const parseMarkdown = async (text: string): Promise<unknown> => {
    const dist = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
      "node_modules",
      "oxfmt",
      "dist",
    );
    const file = fs.readdirSync(dist).find((name) => /^markdown-.*\.js$/.test(name));
    expect(file, "the formatter's bundled Markdown parser").toBeDefined();
    const plugin = (await import(pathToFileURL(path.join(dist, file as string)).href)) as {
      parsers: { markdown: { parse: (text: string, options: object) => unknown } };
    };
    return plugin.parsers.markdown.parse(text, {});
  };
  /** Every heading of a parsed document, and every HTML node that holds a heading tag. */
  const headingsOf = (node: any): string[] => [
    ...(node.type === "heading" ? [`h${node.depth}`] : []),
    ...(node.type === "html" && /<h[1-6](?:[\s>/]|$)/im.test(node.value) ? ["html heading"] : []),
    ...((node.children ?? []) as unknown[]).flatMap(headingsOf),
  ];

  test("no field's text, however it is indented or nested, adds a heading (Astra 12.2)", async () => {
    const texts = [
      "Blue\r## 0. Place\rOr green",
      "## At the start",
      "Blue\n## Indented inside the item",
      "Blue\n   ### Three spaces in",
      "Blue\n- ## In a nested list",
      "Blue\n1. ## In a numbered list",
      "Blue\n> ## In a quote",
      "Blue\n>## In a quote, no space",
      "Blue\n> - ## In a list in a quote",
      "A setext heading\n===",
      "A setext heading\n---",
      "A setext heading\n  ---",
      "Blue\n<h2>An HTML heading</h2>",
      "Blue <h3>inline</h3> green",
      // Review 13 (D-80): a bare tag split across lines, and tags inside raw HTML blocks.
      "Blue\n<h2\nclass=x>T</h2>",
      "<h2\nclass=x>T</h2>",
      "<div><h2>Extra</h2></div>",
      "Blue\n<div><h2>Extra</h2></div>",
      "Blue\n<div>\n<h2>Extra</h2>\n</div>",
      "Blue\n<H2 CLASS=x>Shouted</H2>",
    ];
    for (const text of texts) {
      const given = slots();
      const result = built(
        (doc) => {
          doc["piece"]["art_direction"] = text;
          doc["scenes"][0]["beats"][0]["action"] = text;
        },
        {
          ...given,
          art_direction: given.art_direction ? { ...given.art_direction, text } : null,
        },
      );
      // The opening line, five sections and a heading for each shot; nothing else.
      expect(headingsOf(await parseMarkdown(result.markdown)), JSON.stringify(text)).toEqual(
        MODEL_HEADINGS,
      );
    }
    // Nor does a punchline, a warning or a text left out, on the sheet (D-82).
    for (const text of texts) {
      const result = built((doc) => {
        doc["piece"]["punchline"]["beat"] = text;
        doc["piece"]["performance"] = `${text}\nPip is calm all along.`;
        doc["scenes"][0]["beats"][0]["performance"] = `${text}\nPip is calm all along.`;
      });
      const page = alignmentMarkdown({ ...result.alignment, measures: [], warnings: [text] });
      expect(headingsOf(await parseMarkdown(page)), JSON.stringify(text)).toEqual([
        "h1",
        "h2",
        "h2",
        "h2",
      ]);
    }
    // The label, given on the command line, makes no heading either (Astra 13.1, Fable 13.1).
    for (const label of [
      "<h2>Extra</h2>",
      "<div><h2>Extra</h2></div>",
      "A piece <h2\nclass=x>T</h2>",
      "# Not a title",
    ]) {
      const result = built(() => {}, slots(), label);
      expect(headingsOf(await parseMarkdown(sheet(result))), JSON.stringify(label)).toEqual([
        "h1",
        "h2",
        "h2",
      ]);
      expect(headingsOf(await parseMarkdown(result.markdown)), JSON.stringify(label)).toEqual(
        MODEL_HEADINGS,
      );
    }
    // Text that only looks like a marker is left as written.
    const plain = built((doc) => {
      doc["piece"]["art_direction"] = "Shot #2 of 3 - keep it - warm\nC# and F# notes";
    });
    expect(plain.markdown).toContain("Shot #2 of 3 - keep it - warm");
    expect(plain.markdown).toContain("  C# and F# notes");
  });

  test("the title and the header give the length as finely as the sections (Astra 12.3)", () => {
    const result = built((doc) => {
      delete doc["piece"]["dialogue_lock"];
      doc["piece"]["total_seconds"] = 5.0000004;
      doc["piece"]["punchline"]["seconds"] = [1, 5.0000004];
      doc["scenes"] = [
        {
          id: "scene-1",
          picture: "Pip at the counter",
          voiceover: null,
          timing_seconds: 5.0000004,
          on_screen: null,
          beats: [
            {
              seconds: [0, 5.0000004],
              action: "Pip waits.",
              camera: "Locked off wide",
              performance: "Deadpan.",
            },
          ],
          sound: {
            bed: "kitchen hum",
            music: null,
            cues: [{ at: 4.9999999, sound: "a click", serves: "the lever" }],
          },
        },
      ];
    });
    expect(full(result)).toContain("0–5.0000004 s");
    expect(full(result)).toContain("# One video, 5.0000004 seconds, in one generation request");
    expect(full(result)).toContain("One continuous take of 5.0000004 seconds, with no cut.");
    expect(full(result)).not.toMatch(/\b5 seconds/);
    expect(result.markdown).toContain(
      "One video of 5.0000004 seconds: one continuous take, no cut.",
    );
    expect(result.markdown).toContain("### Shot 1 (0–5.0000004 s)");
  });

  test("a voiceover of only spaces under no_narration narrates nothing: the lines keep the lock's order (Astra 12.1)", () => {
    const doc = edit((d) => {
      d["piece"]["dialogue_lock"] = {
        no_narration: true,
        lines: [
          { speaker: "Pip", line: "Fine.", at_seconds: 7 },
          { speaker: "Pip", line: "Not today, toaster.", at_seconds: 10 },
        ],
      };
      d["scenes"][1]["voiceover"] = "  ";
      d["scenes"][1]["dialogue"] = [
        { speaker: "Pip", line: "Not today, toaster." },
        { speaker: "Pip", line: "Fine." },
      ];
    });
    const assembled = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: doc,
      slots: slots(),
      label: null,
    });
    if (!assembled.ok) throw new Error(assembled.problems.join("; "));
    expect(
      spokenIn(scriptOf(doc), 1).map((s) => (s.kind === "narration" ? "narration" : s.entry.line)),
    ).toEqual(["Fine.", "Not today, toaster."]);
    // An ordinary script shows such a voiceover as it did.
    const ordinary = edit((d) => {
      delete d["piece"];
      d["scenes"][1]["voiceover"] = "  ";
    });
    expect(spokenIn(scriptOf(ordinary), 1)).toEqual([{ kind: "narration", line: "  " }]);
  });
});

describe("quotes follow the order things are spoken (Astra 13.2, D-80)", () => {
  // Pip's two lines are written in reverse; the lock speaks "Fine." at 7 s first.
  const reversed = (keepPiece = true) =>
    edit((d) => {
      d["piece"]["dialogue_lock"] = {
        no_narration: true,
        lines: [
          { speaker: "Pip", line: "Fine.", at_seconds: 7 },
          { speaker: "Pip", line: "Not today, toaster.", at_seconds: 10 },
        ],
      };
      d["scenes"][1]["voiceover"] = "";
      d["scenes"][1]["dialogue"] = [
        { speaker: "Pip", line: "Not today, toaster." },
        { speaker: "Pip", line: "Fine." },
      ];
      if (!keepPiece) delete d["piece"];
    });
  const marker = (found: string) => ({ marker: "m", found }) as VoiceMarker;

  test("the spoken sequence is quoted; the order the lines are written in is not", () => {
    const text = scriptText(scriptOf(reversed()));
    expect(text).toMatch(/Fine\.\nNot today, toaster\./);
    const checked = checkVoiceMarkers({
      script: text,
      markers: [marker("Fine. Not today, toaster."), marker("Not today, toaster. Fine.")],
    });
    expect(checked.found.map((m) => m.found)).toEqual(["Fine. Not today, toaster."]);
    expect(checked.missing.map((m) => m.found)).toEqual(["Not today, toaster. Fine."]);
  });

  test("an ordinary script flattens as before: picture, voiceover, on-screen text", () => {
    const script = scriptOf(reversed(false));
    expect(scriptText(script)).toBe(
      script.scenes
        .map((scene) => `${scene.picture}\n${scene.voiceover}\n${scene.on_screen ?? ""}`)
        .join("\n"),
    );
  });
});

describe("one spoken order for every reader (Astra 14, D-81)", () => {
  const marker = (found: string) => ({ marker: "m", found }) as VoiceMarker;
  const order = (doc: Record<string, unknown>, scene: number): string[] =>
    spokenIn(scriptOf(doc), scene).map((s) =>
      s.kind === "narration" ? `narration: ${s.line}` : `${s.entry.speaker}: ${s.entry.line}`,
    );

  test("an earlier scene's descriptive timing: lines keep their order within the scene (Astra 14.1)", () => {
    const doc = edit((d) => {
      d["scenes"][0]["timing_seconds"] = "about 7 s";
      // Outside the mode a scene may go without beats, and a piece without a
      // total; then a scene's timing may be words.
      delete d["scenes"][0]["beats"];
      delete d["piece"]["total_seconds"];
      delete d["piece"]["punchline"];
      d["piece"]["dialogue_lock"]["lines"] = [
        { speaker: "Pip", line: "Fine." },
        { speaker: "Pip", line: "Not today, toaster." },
      ];
      // Written at 3 s then 1 s within the scene.
      d["scenes"][1]["dialogue"] = [
        { speaker: "Pip", line: "Fine.", at_seconds: 3 },
        { speaker: "Pip", line: "Not today, toaster.", at_seconds: 1 },
      ];
    });
    expect(validateScript(doc, "goal-1")).toEqual([]);
    expect(order(doc, 1)).toEqual(["Pip: Not today, toaster.", "Pip: Fine."]);
    const checked = checkVoiceMarkers({
      script: scriptText(scriptOf(doc)),
      markers: [marker("Not today, toaster. Fine."), marker("Fine. Not today, toaster.")],
    });
    expect(checked.found.map((m) => m.found)).toEqual(["Not today, toaster. Fine."]);
    expect(checked.missing.map((m) => m.found)).toEqual(["Fine. Not today, toaster."]);
  });

  // The second scene starts at 0.3 s; Pip speaks 0.6 s into it, which is
  // 0.8999999999999999 by arithmetic, and the narration is locked at 0.9 s.
  const tie = () =>
    edit((d) => {
      d["piece"]["total_seconds"] = 5.3;
      d["piece"]["punchline"]["seconds"] = [4, 5.3];
      d["piece"]["dialogue_lock"] = {
        no_narration: false,
        lines: [
          { speaker: "Narrator", line: "The toaster has plans.", at_seconds: 0.9 },
          { speaker: "Pip", line: "Not today, toaster.", at_seconds: 0.9 },
        ],
      };
      d["scenes"][0]["timing_seconds"] = 0.3;
      d["scenes"][0]["beats"] = [
        {
          seconds: [0, 0.3],
          action: "Pip stares at the toaster.",
          performance: "Deadpan.",
        },
      ];
      d["scenes"][1]["voiceover"] = "The toaster has plans.";
      d["scenes"][1]["dialogue"] = [
        { speaker: "Pip", line: "Not today, toaster.", at_seconds: 0.6 },
      ];
    });

  test("seconds that print as one are one: the narration first in the prompt, the display and the quoted text (Astra 14.2)", () => {
    const doc = tie();
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: doc,
      slots: slots(),
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    // The prompt.
    const narration = full(built).indexOf('0.9 s · narration: "The toaster has plans."');
    const line = full(built).indexOf('0.9 s · Pip: "Not today, toaster."');
    expect(narration).toBeGreaterThan(-1);
    expect(line).toBeGreaterThan(narration);
    // The spoken display.
    expect(order(doc, 1)).toEqual([
      "narration: The toaster has plans.",
      "Pip: Not today, toaster.",
    ]);
    // The quoted text.
    const checked = checkVoiceMarkers({
      script: scriptText(scriptOf(doc)),
      markers: [
        marker("The toaster has plans. Not today, toaster."),
        marker("Not today, toaster. The toaster has plans."),
      ],
    });
    expect(checked.found.map((m) => m.found)).toEqual([
      "The toaster has plans. Not today, toaster.",
    ]);
    expect(checked.missing.map((m) => m.found)).toEqual([
      "Not today, toaster. The toaster has plans.",
    ]);
  });

  test("seconds a printed digit apart still order by their value", () => {
    const doc = tie();
    (doc as any)["piece"]["dialogue_lock"]["lines"][0]["at_seconds"] = 0.9000004;
    expect(order(doc, 1)).toEqual([
      "Pip: Not today, toaster.",
      "narration: The toaster has plans.",
    ]);
  });

  test("asOneSecond takes a run of seconds within 1e-12 as one, and no more", () => {
    const key = asOneSecond([0.9, 0.3 + 0.6, 0.9000004, 1]);
    expect(key(0.3 + 0.6)).toBe(key(0.9));
    expect(key(0.9000004)).toBeGreaterThan(key(0.9));
    expect(key(1)).toBeGreaterThan(key(0.9000004));
  });
});

describe("the model prompt and the alignment sheet (D-82)", () => {
  const build = (change: (doc: Record<string, any>) => void = () => {}) => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit(change),
      slots: slots(),
      label: "Kling 4.5",
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    return built;
  };
  const shotOf = (markdown: string, n: number): string => {
    const from = markdown.indexOf(`### Shot ${n} (`);
    const next = markdown.indexOf("\n##", from);
    return markdown.slice(from, next === -1 ? undefined : next);
  };
  const scene2Camera = {
    shot_size: "medium",
    camera_move: "slow push in",
    motivation: "Pip leaning closer",
    lens: "35mm, the whole counter in frame",
    focus: "deep; Pip and the toaster both sharp",
    transition_in: "hard cut",
    transition_out: "cut to black",
    vfx: null,
    light: "Soft window light from frame right.",
  };

  test("the model prompt is one list of shots, each with its picture, action, camera, performance, sound and lines", () => {
    expect(build().markdown).toBe(
      `One video of 12 seconds, 2 shots.

## Art direction

- Flat colour, thick ink outlines, a cream palette.
- This piece adds: a warm morning kitchen, steam in the backlight.

## Characters and props

- Pip, a small grey cat (character): round, short-legged, one white sock on the left forepaw
  - Expression "deadpan": half-closed eyes, flat mouth
- the chrome toaster (prop): two slots, one dent

## Shots

- Performance throughout: Pip is deadpan throughout; the toaster does all the moving.

### Shot 1 (0–7 s)

- Pip sits on the counter, watching the toaster
- Starts with a cut in from black.
- Camera: Wide shot, locked off — Pip and the toaster facing off, neither moving. 35mm lens, the whole counter in frame. Deep focus; Pip and the toaster both sharp. Soft window light from frame right.
- Action: Pip stares at the toaster.
  - Camera: Insert on the toaster's dent.
  - Performance: Deadpan; one slow blink at 2 s.
- From 3 s: The lever clicks down; Pip leans in.
  - Sound: a click
- Ends with a hard cut on the click.

### Shot 2 (7–12 s)

- The toaster fires; toast flies
- Action: Pip speaks to the toaster.
  - Camera: Slow push in.
  - Pip at 8 s: "Not today, toaster."
- From 9 s: Silence; the toaster trembles.
  - Performance: Anticipation: the toaster crouches on its springs.
- From 10.5 s: The toast launches.
  - Camera: Crash zoom onto Pip's face.
  - Performance: Pip does not flinch; hold.

## Audio

- Throughout: Room tone of a quiet kitchen; no music until the beat.
- No narration.
- Only the lines given in the shots are spoken, word for word; nothing else is said.

## Negatives

${NEGATIVES_LEAD}captions or subtitles of any kind; a second cat.
`,
    );
  });

  test("what is for the person is on the sheet only", () => {
    const built = build((doc) => {
      doc.scenes[0].camera.vfx = { technique: "speed ramp", serves: "the lever's snap" };
    });
    const page = sheet(built);
    for (const text of [
      "One video, 12 seconds, in one generation request",
      "not one continuous take",
      "For: Kling 4.5",
      "## Punchline",
      "Setup: Pip waits for toast that never comes.",
      "Silence before the beat: Room tone drops out for half a second.",
      "Callback: The dent from the opening insert faces the camera.",
      "speed ramp: the lever's snap",
      "Shot 1 (0–7 s): scene-1",
    ]) {
      expect(page).toContain(text);
      expect(built.markdown).not.toContain(text);
    }
    expect(built.markdown).not.toMatch(/punchline|scene-\d|Warning/i);
    expect(page).toContain(
      "The text to paste is the final-pass copy, filed beside this sheet once the pass is made: final-prompt.md, or, when the pass was made again, the copy bungo filed last (final-prompt-2.md comes after it).",
    );
    expect(page).toContain("video-prompt.md is the assembled draft it is cut from: do not paste");
  });

  test("a second is written once: a shot's range in its heading, a later beat's start on the beat", () => {
    const { markdown } = build();
    const seconds = [...markdown.matchAll(/(\d+(?:\.\d+)?)(?:–(\d+(?:\.\d+)?))? s\b/g)]
      .map((m) => m[0])
      // A writer's own second inside a field's text stays as written.
      .filter((text) => text !== "2 s");
    expect(seconds).toEqual(["0–7 s", "3 s", "7–12 s", "8 s", "9 s", "10.5 s"]);
  });

  test("a move in the shot and in its one beat without another camera, a cut in two shots, and a state carried over are each said once, and the sheet lists them", () => {
    const built = build((doc) => {
      doc.scenes[1].camera = scene2Camera;
      doc.scenes[1].beats[0].camera = "slow push in";
      doc.scenes[1].beats[1].camera = "Insert on the dent";
      doc.scenes[0].state = { start: "Lever up", end: "Toast down in the slots" };
      doc.scenes[1].state = { start: "Toast down in the slots.", end: "Toast in the sink" };
    });
    const second = shotOf(built.markdown, 2);
    expect(second).toContain("  - Camera: Slow push in — Pip leaning closer.");
    expect(second).toContain("- Camera: Medium shot.");
    expect(second).not.toContain("Starts with");
    expect(second).not.toContain("As the shot starts");
    expect(shotOf(built.markdown, 1)).toContain("- As the shot ends: Toast down in the slots");
    expect(built.markdown.match(/push in/gi)).toHaveLength(1);
    expect(built.markdown.match(/hard cut/gi)).toHaveLength(1);
    expect(built.prompt.model.left_out).toEqual([
      {
        from: "scenes.scene-2.camera.camera_move",
        text: "slow push in",
        said_in: "scenes.scene-2.beats[0].camera",
      },
      {
        from: "scenes.scene-2.camera.transition_in",
        text: "hard cut",
        said_in: "scenes.scene-1.camera.transition_out",
      },
      {
        from: "scenes.scene-2.state.start",
        text: "Toast down in the slots.",
        said_in: "scenes.scene-1.state.end",
      },
    ]);
    expect(sheet(built)).toContain(
      '- "hard cut" (scenes.scene-2.camera.transition_in): said in scenes.scene-1.camera.transition_out',
    );
    // The full record keeps every field as filed.
    expect(full(built)).toContain("Medium shot, slow push in — Pip leaning closer.");
  });

  test("what is left out is always said where the sheet says it is", () => {
    const built = build((doc) => {
      doc.piece.art_direction = "Flat colour, thick ink outlines, a cream palette";
      doc.piece.continuity = { space: "The counter runs left to right.", light: null };
      doc.piece.negatives = ["no second cat", "no second cat."];
      doc.scenes[1].camera = scene2Camera;
      doc.scenes[0].state = { start: null, end: "The lever is down" };
      doc.scenes[1].state = { start: "The lever is down.", end: "The lever is down" };
    });
    const said = new Set(
      built.prompt.model.sections.flatMap((s) => [
        ...s.parts.map((p) => p.from),
        ...(s.shots ?? []).flatMap((shot) => shot.parts.map((p) => p.from)),
      ]),
    );
    const { left_out } = built.prompt.model;
    expect(left_out.map((l) => l.from)).toEqual([
      "piece.art_direction",
      "scenes.scene-2.camera.transition_in",
      "scenes.scene-2.state.start",
      "piece.negatives[1]",
    ]);
    for (const one of left_out) {
      expect(said.has(one.said_in), one.said_in).toBe(true);
      expect(said.has(one.from), one.from).toBe(false);
    }
    // The shot's last state is its own moment, in whatever words.
    expect(built.markdown.match(/As the shot ends: The lever is down/g)).toHaveLength(2);
  });

  test("a move that runs the whole shot is said by the shot, and one that runs on says how far", () => {
    const whole = build((doc) => {
      doc.scenes[1].camera = scene2Camera;
      doc.scenes[1].beats[0].camera = "slow push in";
      doc.scenes[1].beats[0].camera_through = "end";
      delete doc.scenes[1].beats[2].camera;
    });
    const second = shotOf(whole.markdown, 2);
    expect(second).toContain("- Camera: Medium shot, slow push in — Pip leaning closer.");
    expect(second.match(/push in/gi)).toHaveLength(1);
    const on = build((doc) => {
      doc.scenes[1].beats[0].camera_through = 1;
    });
    expect(on.markdown).toContain("  - Camera, on through the next beat: Slow push in.");
    const end = build((doc) => {
      doc.scenes[1].beats[0].camera_through = "end";
    });
    expect(end.markdown).toContain("  - Camera, on to the end of the shot: Slow push in.");
  });

  test("camera settings and sound every shot shares are said once for all shots", () => {
    const built = build((doc) => {
      doc.scenes[1].camera = { ...scene2Camera, light: doc.scenes[0].camera.light };
      doc.scenes[0].sound = { bed: "kitchen hum", music: null, cues: [] };
      doc.scenes[1].sound = { bed: "kitchen hum", music: null, cues: [] };
    });
    expect(built.markdown).toContain(
      "- Camera in every shot: 35mm lens, the whole counter in frame. Deep focus; Pip and the toaster both sharp. Soft window light from frame right.",
    );
    expect(built.markdown.match(/35mm/g)).toHaveLength(1);
    expect(built.markdown).toContain("- Sound bed in every shot: kitchen hum");
    expect(built.markdown.match(/kitchen hum/gi)).toHaveLength(1);
    // A setting only one shot differs in stays with each shot.
    const own = build((doc) => {
      doc.scenes[1].camera = { ...scene2Camera, lens: "85mm" };
    });
    expect(shotOf(own.markdown, 1)).toContain("35mm lens");
    expect(shotOf(own.markdown, 2)).toContain("85mm lens");
  });

  test("a whole-piece sentence restated in a shot stays, with a pointer on the sheet", () => {
    const built = build((doc) => {
      doc.scenes[0].beats[0].performance =
        "Pip is deadpan throughout; the toaster does all the moving. One slow blink.";
      doc.scenes[0].picture = "Pip sits on the counter. Pip stares at the toaster.";
    });
    const first = shotOf(built.markdown, 1);
    expect(first).toContain(
      "  - Performance: Pip is deadpan throughout; the toaster does all the moving. One slow blink.",
    );
    expect(first).toContain("- Pip sits on the counter. Pip stares at the toaster.");
    expect(built.prompt.model.left_out).toEqual([]);
    const repeats = built.prompt.model.near_repeats;
    expect(repeats.find((r) => r.from === "piece.performance")?.again[0]).toMatchObject({
      from: "scenes.scene-1.beats[0].performance",
      same_words: true,
    });
    expect(sheet(built)).toContain("## Said more than once? Pointers for the final pass");
  });

  test("the same words in two beats, two cues or two lines are two events, never repeats", () => {
    const built = build((doc) => {
      doc.scenes[0].beats[0].performance = "One slow blink, then still.";
      doc.scenes[0].beats[1].performance = "One slow blink, then still.";
      doc.scenes[0].sound = {
        bed: "kitchen hum",
        music: null,
        cues: [
          { at: 1, sound: "a dry little click", serves: "the lever" },
          { at: 2, sound: "a dry little click", serves: "the lever" },
        ],
      };
      doc.piece.dialogue_lock.lines = [
        { speaker: "Pip", line: "No.", at_seconds: 7 },
        { speaker: "Pip", line: "No.", at_seconds: 8 },
      ];
      doc.scenes[1].dialogue = [
        { speaker: "Pip", line: "No.", at_seconds: 0 },
        { speaker: "Pip", line: "No.", at_seconds: 1 },
      ];
    });
    expect(built.markdown.match(/One slow blink, then still/g)).toHaveLength(2);
    expect(built.markdown).toContain("  - Sound at 1 s: a dry little click");
    expect(built.markdown).toContain("  - Sound at 2 s: a dry little click");
    expect(built.markdown).toContain('  - Pip: "No."\n  - Pip at 8 s: "No."');
    expect(built.prompt.model.left_out).toEqual([]);
    expect(built.prompt.model.near_repeats).toEqual([]);
    // A thing said for the beat and again at a second in it is pointed to, with its second.
    const both = build((doc) => {
      doc.scenes[0].beats[0].action = "The brass lever makes a dry little click";
      doc.scenes[0].sound = {
        bed: "kitchen hum",
        music: null,
        cues: [{ at: 1, sound: "the brass lever makes a dry little click", serves: "the lever" }],
      };
    });
    expect(both.prompt.model.near_repeats.flatMap((n) => n.again.map((a) => a.where))).toEqual([
      "Shot 1 at 1 s, sound",
    ]);
    // Nor is the state a shot starts in, said again of how it ends.
    const states = build((doc) => {
      const text = "Both big round eyes are wide open";
      doc.scenes[0].state = { start: text, end: text };
      doc.scenes[0].beats[0].performance = "Closes them";
    });
    expect(states.prompt.model.near_repeats).toEqual([]);
  });

  test("a short name or word is no repeat by itself", () => {
    const built = build((doc) => {
      doc.piece.performance = "Mr. Pip is calm all along. Hold.";
      doc.scenes[0].beats[0].performance = "Mr. Pip blinks once.";
      doc.scenes[0].beats[0].camera = "Hold";
    });
    expect(built.markdown).toContain("  - Performance: Mr. Pip blinks once.");
    expect(built.markdown).toContain("  - Camera: Hold.");
  });

  test("a repeat in a script written without spaces is pointed to, and stays", () => {
    const built = build((doc) => {
      doc.piece.performance = "小灰全程面無表情。烤麵包機負責所有動作。";
      doc.scenes[0].beats[0].performance = "小灰全程面無表情。慢慢眨一次眼。";
    });
    expect(shotOf(built.markdown, 1)).toContain(
      "  - Performance: 小灰全程面無表情。慢慢眨一次眼。",
    );
    expect(sheet(built)).toContain(
      '- Shots, for every shot: "小灰全程面無表情". Again, in the same words: Shot 1, performance.',
    );
  });

  test("a thing with no second of its own stands with its shot, a cue on a quote with the line", () => {
    const built = build((doc) => {
      delete doc.piece.dialogue_lock;
      doc.scenes[1].dialogue = [{ speaker: "Pip", line: "Not today, toaster." }];
      doc.scenes[1].sound = {
        bed: "kitchen hum",
        music: null,
        cues: [{ on: "Not today", sound: "a sniff", serves: "Pip's mood" }],
      };
    });
    const second = shotOf(built.markdown, 2);
    expect(second).toContain(
      '\n- Sound on "Not today": a sniff\n- Pip: "Not today, toaster."\n- Action:',
    );
  });

  test("the negatives stand as written under one neutral lead, and an equal one is listed once", () => {
    const built = build((doc) => {
      doc.piece.negatives = [
        "a second cat",
        "no subtitles",
        "a second cat.",
        "no background music",
      ];
    });
    expect(built.markdown).toContain(
      `\n## Negatives\n\n${NEGATIVES_LEAD}a second cat; no subtitles; no background music.\n`,
    );
  });
});

describe("what is never left out, and where each thing stands (D-84)", () => {
  const build = (
    change: (doc: Record<string, any>) => void = () => {},
    given: ResolvedVideoPromptSlots = slots(),
  ) => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit(change),
      slots: given,
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    return built;
  };
  const camera = {
    shot_size: "medium",
    camera_move: "handheld follow",
    motivation: "Pip",
    lens: "50mm",
    focus: "deep",
    transition_in: "hard cut",
    transition_out: "cut to black",
    vfx: null,
    light: "window light",
  };

  /** The same piece as a script under a shot book: its sound, its seams, no cut in a camera. */
  const shotBook = (doc: Record<string, any>, music: string | null): void => {
    const seam = { kind: "hard-cut", carries: "none", state: "none", sound: null };
    doc.schema = "bungo-script/v2";
    doc.sound = { bed: "room tone", music };
    doc.seams = [
      { ...seam, from: null, to: "scene-1" },
      { ...seam, from: "scene-1", to: "scene-2" },
      { ...seam, from: "scene-2", to: null },
    ];
    for (const scene of doc.scenes) {
      const { transition_in: _in, transition_out: _out, ...kept } = scene.camera ?? camera;
      scene.camera = {
        ...kept,
        colour: { dominant: "cream", accent: "red", rest: "grey", departures: [] },
      };
      scene.sound = { bed: "kitchen hum", music: null, cues: [] };
    }
  };

  test("a performance and a sound of a beat stay, whatever a card or the whole piece says", () => {
    const built = build((doc) => {
      doc.piece.extra_cards[0].expressions = [
        { name: "alarm", text: "Eyes wide open. Fur standing on end." },
      ];
      doc.piece.performance = "Pip is calm. The fur lies flat.";
      doc.piece.sound = "Room tone. The toaster dings once.";
      doc.scenes[0].beats[1].performance = "Fur standing on end.";
      doc.scenes[1].beats[0].performance = "Pip is calm. The fur lies flat.";
      doc.scenes[1].beats[1].sound = "The toaster dings once.";
    });
    expect(built.markdown).toContain("  - Performance: Fur standing on end.");
    expect(built.markdown).toContain("  - Performance: Pip is calm. The fur lies flat.");
    expect(built.markdown).toContain("  - Sound: The toaster dings once.");
    expect(built.prompt.model.left_out).toEqual([]);
  });

  test("text on screen never stands in for a sound in the same words", () => {
    const { markdown } = build((doc) => {
      doc.scenes[0].on_screen = "A distant bell rings";
      doc.scenes[0].beats[1].sound = "A distant bell rings";
    });
    expect(markdown).toContain("- On screen: A distant bell rings");
    expect(markdown).toContain("  - Sound: A distant bell rings");
  });

  test("a shot's states stay when a beat, or its other end, says the same words", () => {
    const eyes = build((doc) => {
      doc.scenes[0].state = { start: "Both eyes open", end: "Both eyes open" };
      doc.scenes[0].beats[0].action = "Pip closes both eyes.";
    }).markdown;
    expect(eyes).toContain("- As the shot starts: Both eyes open");
    expect(eyes).toContain("- As the shot ends: Both eyes open");
    const jump = build((doc) => {
      doc.scenes[0].state = { start: "Pip jumps to the floor.", end: "Pip sits on the counter." };
      doc.scenes[0].beats[0].action = "Pip sits on the counter.";
      doc.scenes[0].beats[1].action = "Pip jumps to the floor.";
    }).markdown;
    expect(jump).toContain("- As the shot starts: Pip jumps to the floor.");
    expect(jump).toContain("- As the shot ends: Pip sits on the counter.");
  });

  test("a shot's move stays for the beats that have none; only a beat's copy that says nothing more goes", () => {
    const shot = (change: (scene: Record<string, any>) => void) => {
      const built = build((doc) => {
        doc.scenes[1].camera = { ...camera };
        for (const beat of doc.scenes[1].beats) delete beat.camera;
        change(doc.scenes[1]);
      });
      return { text: built.markdown, left: built.prompt.model.left_out.map((l) => l.from) };
    };
    const middle = shot((scene) => (scene.beats[1].camera = "handheld follow"));
    expect(middle.text).toContain("- Camera: Medium shot, handheld follow — Pip.");
    expect(middle.text).toContain("  - Camera: Handheld follow.");
    expect(middle.left).not.toContain("scenes.scene-2.camera.camera_move");
    const running = shot((scene) => {
      scene.beats[0].camera = "handheld follow";
      scene.beats[0].camera_through = "end";
    });
    expect(running.text.match(/handheld follow/gi)).toHaveLength(1);
    expect(running.left).toContain("scenes.scene-2.beats[0].camera");
    const twice = shot((scene) => {
      scene.beats[0].camera = "handheld follow";
      scene.beats[1].camera = "handheld follow";
      scene.beats[2].camera = "insert on the sink";
    });
    expect(twice.text.match(/handheld follow/gi)).toHaveLength(3);
  });

  test("two settings are the same only when every sign and word is", () => {
    const built = build((doc) => {
      doc.scenes[0].camera.light = "-2 EV";
      doc.scenes[1].camera = { ...camera, light: "+2 EV" };
    });
    expect(built.markdown).toContain("-2 EV.");
    expect(built.markdown).toContain("+2 EV.");
    expect(built.markdown).not.toContain("in every shot: -2 EV");
    expect(sameKey("-2 EV")).not.toBe(sameKey("+2 EV"));
    expect(sameKey("A wait...")).not.toBe(sameKey("A wait."));
    expect(sameKey("Kitchen  hum.")).toBe(sameKey("Kitchen\nhum"));
    // No capital is set aside, not even a first word's (D-90).
    for (const [a, b] of [
      ["MΩ readings", "mΩ readings"],
      ["MA scale glowing", "mA scale glowing"],
      ["Ma on the dial", "ma on the dial"],
      ["A scale glowing", "a scale glowing"],
      ["Polish on the shelf", "polish on the shelf"],
      ["Mochi on a plate", "mochi on a plate"],
      ["Жар", "жар"],
      ["No music", "no music"],
    ])
      expect(sameKey(a as string), a).not.toBe(sameKey(b as string));
  });

  test("a cut stands in for another only when it says all of it", () => {
    const cut = (out: string, into: string) => {
      const built = build((doc) => {
        doc.scenes[0].camera.transition_out = out;
        doc.scenes[1].camera = { ...camera, transition_in: into };
      });
      return built.prompt.model.left_out.map((l) => l.from);
    };
    const into = "scenes.scene-2.camera.transition_in";
    const out = "scenes.scene-1.camera.transition_out";
    expect(cut("hard cut on the click", "a hard cut")).toEqual([into]);
    expect(cut("hard cut", "hard cut on the click")).toEqual([out]);
    expect(cut("fade to black and white", "fade to black")).toEqual([]);
    expect(cut("fade to black", "fade to black and white")).toEqual([]);
    expect(cut("cut to black", "cut")).toEqual([]);
  });

  test("what is heard stands in the order it is heard, and one second is written once", () => {
    const { markdown } = build((doc) => {
      doc.scenes[1].sound = {
        bed: "kitchen hum",
        music: null,
        cues: [
          { at: 1.5, sound: "a spoon falls", serves: "x" },
          { at: 1, sound: "a dry click", serves: "x" },
          { at: 5, sound: "a door shuts", serves: "x" },
        ],
      };
    });
    expect(markdown).toContain(
      `  - At 8 s:
    - Sound: a dry click
    - Pip: "Not today, toaster."
  - Sound at 8.5 s: a spoon falls
`,
    );
    expect(markdown).toContain("  - Sound as the shot ends: a door shuts");
    expect(markdown.match(/\b8 s/g)).toHaveLength(1);
  });

  test("a line with no second never comes before a line spoken as the shot starts, written before it", () => {
    const { markdown } = build((doc) => {
      delete doc.piece.dialogue_lock;
      doc.scenes[1].dialogue = [
        { speaker: "Pip", line: "First.", at_seconds: 0 },
        { speaker: "Pip", line: "Second." },
        { speaker: "Pip", line: "Third.", at_seconds: 3 },
      ];
    });
    expect(markdown).toContain(
      '- Pip as the shot starts: "First."\n- Pip: "Second."\n- Action: Pip speaks',
    );
    expect(markdown.indexOf('"Third."')).toBeGreaterThan(markdown.indexOf('"Second."'));
  });

  test("a cue on quoted words stands with the line that says them, as the check finds it", () => {
    const sniff = (doc: Record<string, any>, on: string) => {
      doc.scenes[1].sound = {
        bed: "hum",
        music: null,
        cues: [{ on, sound: "a sniff", serves: "x" }],
      };
    };
    // The check takes a quote that is wrapped otherwise; so does the placing.
    const wrapped = build((doc) => sniff(doc, "Not today,\n  toaster")).markdown;
    expect(wrapped).toMatch(/  - At 8 s:\n    - Sound on "Not today,/);
    // Words said at two seconds name neither: the cue says its words and no second.
    const twice = build((doc) => {
      sniff(doc, "Not today");
      doc.piece.dialogue_lock.lines = [
        { speaker: "Pip", line: "Not today.", at_seconds: 8 },
        { speaker: "Pip", line: "Not today!", at_seconds: 10 },
      ];
      doc.scenes[1].dialogue = [
        { speaker: "Pip", line: "Not today.", at_seconds: 1 },
        { speaker: "Pip", line: "Not today!", at_seconds: 3 },
      ];
    }).markdown;
    expect(twice).toContain('\n- Sound on "Not today": a sniff\n');
    // Under a shot book a quote is of the narration, never of a line of dialogue.
    const narrated = build((doc) => {
      shotBook(doc, null);
      sniff(doc, "Not today");
      doc.piece.dialogue_lock = {
        no_narration: false,
        lines: [
          { speaker: "Pip", line: "Not today.", at_seconds: 8 },
          { speaker: "Narrator", line: "Not today.", at_seconds: 10 },
        ],
      };
      doc.scenes[1].dialogue = [{ speaker: "Pip", line: "Not today.", at_seconds: 1 }];
      doc.scenes[1].voiceover = "Not today.";
    }).markdown;
    expect(narrated).toMatch(/  - At 10 s:\n    - Sound on "Not today": a sniff\n    - Narration:/);
  });

  test("a scene named by its id is named by its shot number; nothing the model reads is left unexplained", () => {
    const built = build((doc) => {
      shotBook(doc, "strings enter at scene-1 and stop at scene 2");
      doc.piece.continuity = { space: "Scene-2 keeps the layout of scene-1." };
    });
    expect(built.markdown).toContain("- Music: strings enter at shot 1 and stop at shot 2");
    expect(built.markdown).toContain("Shot 2 keeps the layout of shot 1.");
    expect(built.markdown).not.toMatch(/scene[- ]\d/i);
    expect(full(built)).toContain("strings enter at scene-1");
    expect(built.warnings.join("\n")).not.toContain("also the id of shot");
    const names = shotNames(["kitchen", "s1", "scene-12", "scene-1"]);
    expect(names("kitchen hum over scene kitchen, then scene s1")).toBe(
      "kitchen hum over shot 1, then shot 2",
    );
    expect(names("s1 of the scene kitchen noises")).toBe("s1 of the scene kitchen noises");
    expect(names("scene-12 and scene-1")).toBe("shot 3 and shot 4");
    // One name nobody can tell keeps the whole field as it was (D-88).
    expect(names("scene-12 and scene-1, not scene-123 or s10")).toBe(
      "scene-12 and scene-1, not scene-123 or s10",
    );
    // An id that may be a plain phrase is not guessed at: the person is told.
    const told = build((doc) => {
      doc.scenes[0].id = "cold-open";
      doc.piece.sound = "Strings enter after the cold-open";
    });
    expect(told.markdown).toContain("after the cold-open");
    expect(told.warnings.join("\n")).toContain('says "cold-open", which is also the id of shot 1');
  });

  test("an id that is also content stays as written, and one that may mean a shot is told (D-85)", () => {
    const tile = build((doc) => {
      doc.scenes[0].id = "A1";
      doc.scenes[0].beats[0].action = "Mochi steps on tile A1";
      doc.scenes[1].picture = "The same counter as in scene A1";
    });
    expect(tile.markdown).toContain("Mochi steps on tile A1");
    expect(tile.markdown).toContain("The same counter as in shot 1");
    expect(tile.warnings.join("\n")).toContain(
      'says "A1", which is also the id of shot 1 (scenes.A1.beats[0].action)',
    );
    // Plain words as ids, in the music the shot book's packet asks to place by scene.
    const music = (text: string) =>
      build((doc) => {
        shotBook(doc, text);
        doc.scenes[0].id = "bridge";
        doc.scenes[1].id = "chorus";
        for (const seam of doc.seams) {
          if (seam.from !== null) seam.from = seam.from === "scene-1" ? "bridge" : "chorus";
          if (seam.to !== null) seam.to = seam.to === "scene-1" ? "bridge" : "chorus";
        }
      });
    const bare = music("strings enter at bridge and stop at chorus");
    expect(bare.markdown).toContain("- Music: strings enter at bridge and stop at chorus");
    expect(bare.warnings.join("\n")).toContain('says "bridge", which is also the id of shot 1');
    expect(bare.warnings.join("\n")).toContain('says "chorus", which is also the id of shot 2');
    const clear = music("strings enter at scene bridge and stop at scene chorus");
    expect(clear.markdown).toContain("- Music: strings enter at shot 1 and stop at shot 2");
    expect(clear.warnings.join("\n")).not.toContain("also the id of");
    // "Shot 2" is the model's own second shot, whatever id looks like it.
    const shots = shotNames(["shot-2", "shot-1"]);
    expect(shots("shot-2, then shot 2")).toBe("shot-2, then shot 2");
    expect(shots("scene shot-2, then scene shot-1")).toBe("shot 1, then shot 2");
    // A plain word that is only content is no reason for a warning.
    const hum = build((doc) => {
      doc.scenes[0].id = "kitchen";
      doc.piece.sound = "A kitchen hum.";
    });
    expect(hum.warnings.join("\n")).not.toContain("also the id of");
  });

  test("the same sound at two cuts is two events, and its place is given with its second (D-86)", () => {
    const cuts = build((doc) => {
      shotBook(doc, "none");
      for (const seam of doc.seams) seam.sound = "a heavy wooden shutter slams hard behind Pip";
    });
    expect(cuts.markdown.match(/a heavy wooden shutter slams hard/g)?.length).toBeGreaterThan(1);
    expect(cuts.prompt.model.near_repeats.filter((n) => n.text.includes("shutter"))).toEqual([]);
    const seams = build((doc) => {
      shotBook(doc, "none");
      doc.seams[1].sound = "a heavy wooden shutter slams hard behind Pip";
      doc.piece.sound = "A heavy wooden shutter slams hard behind Pip";
    });
    expect(
      seams.prompt.model.near_repeats.flatMap((n) => [n.where, ...n.again.map((a) => a.where)]),
    ).toContain("Shot 1 at 7 s, sound");
  });

  test("a scene reference is read whole, and never guessed between two ids that read alike (D-86, D-88)", () => {
    const music = (a: string, b: string, text: string) =>
      build((doc) => {
        shotBook(doc, text);
        for (const seam of doc.seams) {
          if (seam.from !== null) seam.from = seam.from === "scene-1" ? a : b;
          if (seam.to !== null) seam.to = seam.to === "scene-1" ? a : b;
        }
        doc.scenes[0].id = a;
        doc.scenes[1].id = b;
      });
    const twins = music("scene-1", "scene_1", "Music swells at scene-1, stops at scene_1");
    expect(twins.markdown).toContain("- Music: Music swells at scene-1, stops at scene_1");
    expect(twins.warnings.join("\n")).toContain("could be the scene of shot 1 or shot 2");
    const either = music("scene-1", "scene_1", "Music swells at scene 1");
    expect(either.markdown).toContain("- Music: Music swells at scene 1");
    expect(either.warnings.join("\n")).toContain(
      'says "scene 1" (sound.music), which could be the scene of shot 1 or shot 2',
    );
    const letters = music("A1", "a1", "Music swells at scene A1, stops at scene a1");
    expect(letters.markdown).toContain("- Music: Music swells at scene A1, stops at scene a1");
    const asked = music(
      "scene-1",
      "scene-2",
      "Music swells at scene scene-2. Scene scene-1 is quiet",
    );
    expect(asked.markdown).toContain("- Music: Music swells at shot 2. Shot 1 is quiet");
    const number = shotNames(["1", "scene-1"]);
    expect(number("at scene 1, at scene-1")).toBe("at scene 1, at scene-1");
    expect(shotNames(["scene-02", "x"])("at scene 2")).toBe("at shot 1");
    // A list of scenes is not read, and each id in it is told.
    const list = music("bridge", "chorus", "Strings through scenes bridge and chorus");
    expect(list.markdown).toContain("scenes bridge and chorus");
    expect(list.warnings.join("\n")).toContain('says "chorus"');
  });

  test("the whole of a scene's name is read, in the text as it was written (D-87)", () => {
    const of = (a: string, b: string, change: (doc: Record<string, any>) => void) =>
      build((doc) => {
        shotBook(doc, null);
        for (const seam of doc.seams) {
          if (seam.from !== null) seam.from = seam.from === "scene-1" ? a : b;
          if (seam.to !== null) seam.to = seam.to === "scene-1" ? a : b;
        }
        doc.scenes[0].id = a;
        doc.scenes[1].id = b;
        change(doc);
      });
    const music = (a: string, b: string, text: string) =>
      of(a, b, (doc) => {
        doc.sound.music = text;
      });
    // A dotted id, beside the id it begins with.
    const dotted = music("scene-1", "scene-1.red", "Music enters at scene scene-1.red");
    expect(dotted.markdown).toContain("- Music: Music enters at shot 2\n");
    expect(dotted.warnings.join("\n")).not.toContain("also the id of");
    // The same name when no scene has it is nobody's.
    const unknown = music("scene-1", "scene-2", "Music enters at scene-1.red");
    expect(unknown.markdown).toContain("- Music: Music enters at scene-1.red\n");
    expect(unknown.warnings.join("\n")).toContain('says "scene-1", which is also the id of shot 1');
    // Ids of several words.
    const words = music(
      "bridge",
      "bridge two",
      "Music enters at scene bridge two, stops at scene bridge",
    );
    expect(words.markdown).toContain(
      "- Music: Music enters at scene bridge two, stops at scene bridge\n",
    );
    expect(words.warnings.join("\n")).toContain(
      'says "scene bridge two" (sound.music), which could be the scene of shot 1 or shot 2',
    );
    expect(shotNames(["scene 1", "scene 1 red"])("at scene 1 red")).toBe("at scene 1 red");
    expect(shotNames(["bridge two", "hall"])("at scene bridge two, then at scene hall")).toBe(
      "at shot 1, then at shot 2",
    );
    // A capital bungo adds never makes one id another.
    const pan = of("scene-1", "Scene-1", (doc) => {
      doc.scenes[1].beats[0].camera = "scene-1 slow pan";
    });
    expect(pan.markdown).toContain("  - Camera: scene-1 slow pan.");
    expect(pan.warnings.join("\n")).toContain('says "scene-1" (scenes.Scene-1.beats[0].camera)');
    const bare = of("A1", "a1", (doc) => {
      doc.scenes[1].beats[0].camera = "a1 slow pan";
    });
    expect(bare.markdown).toContain("  - Camera: a1 slow pan.");
    expect(bare.warnings.join("\n")).toContain('says "a1", which is also the id of shot 2');
    expect(bare.warnings.join("\n")).not.toContain('says "A1"');
    // Two fields that name two scenes are two fields, resolved or not.
    for (const [a, b, one, two] of [
      ["scene-1", "Scene-1", "scene-1 theme", "Scene-1 theme"],
      ["A1", "a1", "A1 theme", "a1 theme"],
    ] as const) {
      const themes = of(a, b, (doc) => {
        doc.scenes[0].sound.music = `${a} theme`;
        doc.scenes[1].sound.music = `${b} theme`;
      });
      expect(themes.markdown).not.toContain("Music in every shot");
      expect(themes.markdown).toContain(`- Music: ${one}`);
      expect(themes.markdown).toContain(`- Music: ${two}`);
      expect(JSON.stringify(themes.prompt)).not.toContain("\uFDD0");
      expect(themes.markdown).not.toContain("\uFDD0");
    }
    // The same scene in two spellings is one setting.
    const same = of("scene-1", "scene-2", (doc) => {
      doc.scenes[0].sound.music = "scene-1 theme";
      doc.scenes[1].sound.music = "scene scene-1 theme";
    });
    expect(same.markdown).toContain("- Music in every shot: shot 1 theme");
    // A card and the person's anchor stay as written, and are told.
    const card = of("scene-1", "scene-2", (doc) => {
      doc.piece.extra_cards[0].text = "two slots, as in scene-2";
    });
    expect(card.markdown).toContain("two slots, as in scene-2");
    expect(card.warnings.join("\n")).toContain('says "scene-2", which is also the id of shot 2');
  });

  test("whatever the ids are, a name is given its own shot, or left and told; never another shot (D-87)", () => {
    const ids = [
      "scene-1",
      "scene_1",
      "Scene-1",
      "scene-1.red",
      "scene-1.red.2",
      "scene 1 red",
      "scene-10",
      "scene-02",
      "shot-3",
      "shot 4",
      "A1",
      "a1",
      "A1.b",
      "A1-b",
      "bridge",
      "bridge two",
      "Bridge",
      "cold-open",
      "1",
      "act/2",
      "廚房",
      "廚房 二",
      "scene-bridge",
    ];
    const { read } = sceneReader(ids);
    const clean = (text: string): string => text.replace(/^\uFDD0/, "");
    for (const [k, id] of ids.entries())
      for (const [before, after] of [
        ["at scene ", ""],
        ["at scene ", ", then a pause"],
        ["at scene ", ". Then a pause"],
        ["at scene ", "'s end"],
        ["(scene ", ")"],
        ["在 scene ", " 進入"],
        ["Scene ", "; quiet"],
      ] as const) {
        const given = `${before}${id}${after}`;
        const { text, told } = read(given, "piece.sound");
        const right = new RegExp(`(?:^|[^\\p{L}])shot ${k + 1}(?!\\d)`, "iu").test(text);
        // Only the number of its own shot, or the text as it was and a word about it.
        if (right) expect(text.match(/shot \d+/gi), given).toHaveLength(1);
        else {
          expect(clean(text), given).toBe(given);
          expect(told.length, given).toBeGreaterThan(0);
        }
      }
    // With ids that no other is like, every one of those names is read.
    const plain = [
      "scene-1",
      "scene-10",
      "shot-3",
      "A2",
      "cold-open",
      "kitchen",
      "act 1.2",
      "廚房",
    ];
    for (const [k, id] of plain.entries())
      for (const [before, after] of [
        ["at scene ", ""],
        ["at scene ", ", then a pause"],
        ["From scene ", " to the end"],
        ["(scene ", ")"],
      ] as const)
        expect(
          sceneReader(plain).read(`${before}${id}${after}`, "piece.sound"),
          `${before}${id}${after}`,
        ).toEqual({ text: `${before.replace("scene ", "")}shot ${k + 1}${after}`, told: [] });
    // A name that goes on past every id is nobody's.
    for (const id of ids)
      for (const more of ["x", "9", ".zz", "-zz", "_zz", "/zz", ":zz"]) {
        const given = `at scene ${id}${more}`;
        if (ids.includes(`${id}${more}`)) continue;
        expect(clean(read(given, "piece.sound").text), given).toBe(given);
      }
  });

  test("a name beside a number, inside another name, in quotes or in a longer phrase stays, with a warning (D-88)", () => {
    // Ids out of step with the shots, as when a scene was taken out.
    const ids = ["scene-1", "scene-3", "scene-4", "alternate scene-4", "kitchen", "hall"];
    const { read } = sceneReader(ids);
    for (const text of [
      "strings from scene 3 and 4",
      "scene-3 and 4",
      "scene 3 to 4",
      "scenes 3 and 4",
      "scenes 3-4",
      "scene-3, 4",
      "scene-3 – 4",
      "scene-3–4",
      "scene-3 & #4",
      "scene-3/4",
      "scene 3 and three",
      "scene 3 and the 4th",
      "scene 3's and 4's",
      "scene-3 and, if the cup holds, 4",
      "1, 3 and scene-1",
      "scene-3和4",
      // One name of the field in doubt keeps the others too.
      "at scene-1, then scene 3 and 4",
      "enter at scene kitchen and hall",
      "When scene alternate scene-4 starts, play a chime.",
      "alternate scene-4",
      "crime scene-1 tape",
      "a crime scene 1",
      "at scene 1 cup falls",
      "the scene kitchen noises",
      "at scene kitchen light",
      "a slate marked ‘Scene 1’",
      "a slate marked ' Scene 1 '",
      'a 5" tile marked "Scene 1"',
      "a slate marked “Scene 1",
      "牌子寫著「Scene 1」",
      "牌子寫著'Scene 1'3次",
      "[scene-1]",
      "scene-1@2x",
      "pre-scene-1",
      "scene 9",
    ]) {
      const { text: made, told } = read(text, "piece.sound");
      expect(made.replace(/^\uFDD0/, "")).toBe(text);
      expect(told.length, text).toBeGreaterThan(0);
    }
    for (const [text, made] of [
      ["strings from scene 3 and scene-1", "strings from shot 2 and shot 1"],
      ["from scene-3 to scene scene-1", "from shot 2 to shot 1"],
      ["scene-3 with 2 ducks at 5 s", "shot 2 with 2 ducks at 5 s"],
      ["hits at 3 s, then scene-3", "hits at 3 s, then shot 2"],
      ["Pip's cup, as in scene-3", "Pip's cup, as in shot 2"],
      ["enter at scene kitchen, stop at scene hall", "enter at shot 5, stop at shot 6"],
    ])
      expect(read(text as string, "piece.sound")).toEqual({ text: made, told: [] });
    // In the prompt: a slate that reads "Scene 1" is no reference, wherever it is told of.
    const slate = build((doc) => {
      doc.scenes[0].picture = "A slate marked ‘Scene 1’ on the counter";
      doc.scenes[0].on_screen = "Scene 1";
      doc.scenes[0].beats[0].action = "Pip points at Scene 1";
      doc.scenes[1].beats[0].action = "The counter of scene-2, empty";
    });
    expect(slate.markdown).toContain("A slate marked ‘Scene 1’ on the counter");
    expect(slate.markdown).toContain("- Action: Pip points at Scene 1\n");
    expect(slate.markdown).toContain("On screen: Scene 1");
    expect(slate.markdown).toContain("The counter of shot 2, empty");
    expect(slate.warnings.join("\n")).toContain("because it stands in quotes");
    expect(slate.warnings.join("\n")).toContain("because the piece also has these words as text");
    const kids = build((doc) => {
      doc.scenes[0].picture = "牌子寫著‘Kids’ club, Scene 2, toast’3次。";
    });
    expect(kids.markdown).toContain("牌子寫著‘Kids’ club, Scene 2, toast’3次。");
    expect(kids.warnings.join("\n")).toContain("because it stands in quotes");
    const sound = build((doc) => {
      doc.piece.sound = "strings from scene 2 and 3";
    });
    expect(sound.markdown).toContain("- Throughout: strings from scene 2 and 3");
    expect(sound.warnings.join("\n")).toContain("a number or another id is listed with it");
  });

  test("the same words under the space and under the light are two rules (D-85)", () => {
    const built = build((doc) => {
      doc.piece.continuity = {
        space: "Screen left.",
        light: "Screen left.",
        hands: "Screen left.",
      };
    });
    expect(built.markdown).toContain(
      "- Space and screen direction, kept across every cut: Screen left.",
    );
    expect(built.markdown).toContain(
      "- Light, from where it falls on the set, kept across every cut: Screen left.",
    );
    expect(built.markdown).toContain(
      "- Hands and what they hold, kept across every cut: Screen left.",
    );
    expect(built.prompt.model.left_out).toEqual([]);
    // A ban that means one thing under the sound and another in the negatives stays in both.
    const bells = build((doc) => {
      doc.piece.sound = "A hum. No bells. No music.";
      doc.piece.negatives = ["no bells", "no music"];
    });
    expect(bells.markdown).toContain(`${NEGATIVES_LEAD}no bells; no music.`);
    // "No music." beside other words may hold for less than the piece (D-88).
    expect(bells.prompt.model.left_out).toEqual([]);
  });

  test("seconds that differ only by arithmetic are one second in the prompt, the narration first (D-81, D-85)", () => {
    const built = build((doc) => {
      doc.piece.total_seconds = 5.1;
      doc.piece.punchline.seconds = [3, 5.1];
      doc.piece.dialogue_lock = {
        no_narration: false,
        lines: [
          { speaker: "Narrator", line: "Morning.", at_seconds: 0.6000005 },
          { speaker: "Pip", line: "Not today.", at_seconds: 0.1 + 0.5000005 },
        ],
      };
      const [a, b] = doc.scenes;
      a.timing_seconds = 0.1;
      a.beats = [{ seconds: [0, 0.1], action: "Black", performance: "Pip blinks." }];
      a.dialogue = [];
      a.voiceover = "";
      b.timing_seconds = 5;
      b.beats = [{ seconds: [0, 5], action: "Pip looks at the toaster", camera: "Slow push in" }];
      b.voiceover = "Morning.";
      b.dialogue = [{ speaker: "Pip", line: "Not today.", at_seconds: 0.5000005 }];
    });
    const narration = built.markdown.indexOf('"Morning."');
    const line = built.markdown.indexOf('"Not today."');
    expect(narration).toBeGreaterThan(0);
    expect(line).toBeGreaterThan(narration);
    expect(built.markdown).toContain(
      '  - At 0.6 s:\n    - Narration: "Morning."\n    - Pip: "Not today."',
    );
    expect(built.markdown).not.toContain("0.600001");
  });

  test("two texts that differ in a capital that counts both stay (D-89)", () => {
    const units = build((doc) => {
      doc.piece.negatives = ["MΩ readings", "mΩ readings", "a second cat", "A second cat"];
    });
    expect(units.markdown).toContain(
      `${NEGATIVES_LEAD}MΩ readings; mΩ readings; a second cat; A second cat.`,
    );
    expect(units.prompt.model.left_out).toEqual([]);
    const state = (end: string, start: string) =>
      build((doc) => {
        doc.scenes[0].state = { start: "lever up", end };
        doc.scenes[1].state = { start, end: "lever down" };
      }).markdown;
    const meter = state("mA scale glowing.", "MA scale glowing.");
    expect(meter).toContain("As the shot ends: mA scale glowing.");
    expect(meter).toContain("As the shot starts: MA scale glowing.");
    // A name is a name wherever else the piece writes it, or nowhere (D-90).
    for (const picture of [
      "The counter, with Mochi on it",
      "A tabby named “Mochi” is on the counter.",
      'A tabby named "Mochi" is on the counter.',
      "A tabby — Mochi — is on the counter.",
      "Mochi is on the counter.",
      "The counter.",
    ]) {
      const cat = build((doc) => {
        doc.scenes[0].picture = picture;
        doc.scenes[0].state = { start: "lever up", end: "Mochi on the plate" };
        doc.scenes[1].state = { start: "mochi on the plate", end: "lever down" };
      });
      expect(cat.markdown, picture).toContain("As the shot ends: Mochi on the plate");
      expect(cat.markdown, picture).toContain("As the shot starts: mochi on the plate");
      expect(cat.prompt.model.left_out.map((l) => l.text)).not.toContain("mochi on the plate");
    }
    // In the same letters it is still said once.
    expect(state("Toast in the slots.", "Toast in  the slots")).not.toContain(
      "As the shot starts: Toast in",
    );
  });

  test("what a capital keeps from being left out stays in both places (D-90)", () => {
    const built = build((doc) => {
      doc.scenes[1].beats[1].camera = "Insert on the dent";
      doc.scenes[1].camera = { ...camera, camera_move: "slow push in" };
      doc.scenes[0].sound = { bed: "Kitchen hum", music: null, cues: [] };
      doc.scenes[1].sound = { bed: "kitchen hum", music: null, cues: [] };
      doc.piece.negatives = ["a second cat", "A second cat"];
    });
    expect(built.prompt.model.left_out.map((l) => l.text)).toEqual(["hard cut"]);
    expect(built.markdown.match(/kitchen hum/gi)).toHaveLength(2);
    // Nothing of it goes unsaid: the pass is shown each pair, however short.
    const pairs = built.prompt.model.near_repeats.flatMap((n) =>
      n.again.map((a) => [n.text, a.text, a.same_words]),
    );
    expect(pairs).toEqual(
      expect.arrayContaining([
        ["Kitchen hum", "kitchen hum", false],
        ["a second cat", "A second cat", false],
        ["slow push in", "Slow push in", false],
      ]),
    );
    const states = build((doc) => {
      doc.scenes[0].state = { start: "lever up", end: "Mochi sits" };
      doc.scenes[1].state = { start: "mochi sits", end: "lever down" };
    });
    expect(
      states.prompt.model.near_repeats.find((n) => n.text === "Mochi sits")?.again[0],
    ).toMatchObject({ from: "scenes.scene-2.state.start", text: "mochi sits", same_words: false });
  });

  test("a setting that prints the same in every shot is said once, whatever its first capital (D-91)", () => {
    const built = build((doc) => {
      doc.scenes[0].camera = {
        ...doc.scenes[0].camera,
        light: "Morning light through the blind.",
        lens: "50mm lens",
        focus: "Deep focus",
        vfx: { technique: "Speed ramp", serves: "the snap" },
      };
      doc.scenes[1].camera = {
        ...camera,
        light: "morning light through the blind",
        lens: "50mm",
        focus: "deep",
        vfx: { technique: "speed ramp", serves: "the pop" },
      };
    });
    expect(built.markdown).toContain(
      "- Camera in every shot: 50mm lens. Deep focus. Morning light through the blind. Speed ramp.",
    );
    for (const text of [/morning light/gi, /50mm/g, /deep focus/gi, /speed ramp/gi])
      expect(built.markdown.match(text)).toHaveLength(1);
    // A capital that still shows in the prompt is a difference.
    const inside = build((doc) => {
      doc.scenes[0].camera.light = "light on Mochi";
      doc.scenes[1].camera = { ...camera, light: "light on mochi" };
    });
    expect(inside.markdown).toContain("Light on Mochi.");
    expect(inside.markdown).toContain("Light on mochi.");
  });

  test("an inch mark inside a quote never ends it (D-91)", () => {
    const pictured = (picture: string) =>
      build((doc) => {
        doc.scenes[0].picture = picture;
      });
    for (const text of [
      'A placard reads "Small 5" frame, Scene 2, large 8" frame".',
      'A placard reads "Small 5 " frame, Scene 2, large 8 " frame".',
      "A placard reads “Small 5” frame, Scene 2, large 8” frame”.",
      "A placard reads „Small 5“ frame, Scene 2, large 8“ frame“.",
      "A placard reads 'Small 5' frame, Scene 2, 'large' 8' frame'.",
      'A placard reads "Say "yes, Scene 2, no" now".',
    ]) {
      const built = pictured(text);
      expect(built.markdown, text).toContain(text);
      expect(built.warnings.join("\n"), text).toContain("because it stands in quotes");
    }
    for (const [o, c, i] of [
      ['"', '"', '"'],
      ["“", "”", "”"],
      ["“", "”", '"'],
      ["'", "'", "'"],
    ]) {
      const built = pictured(`A menu reads ${o}5${i} pie\n- toast\n- 7${i} pie${c}.`);
      const text = built.markdown.replace("  - toast\n", "");
      expect(text).not.toBe(built.markdown);
      const { problems } = checkFinalPrompt({
        draft: built.markdown,
        model: built.prompt.model,
        text,
      });
      expect(problems.join("\n"), o).toContain("A quote or a bracket runs over the lines");
    }
    for (const [from, to] of [
      ['- A sign "5" pie, tea, 7" pie" hangs.', '- A sign "5" pie, 7" pie" hangs.'],
      ["- A sign “5” pie, tea, 7” pie” hangs.", "- A sign “5” pie, 7” pie” hangs."],
      ['- A sign "Tea 5", cake, toast 7", jam" hangs.', '- A sign "Tea 5", toast 7", jam" hangs.'],
    ] as const)
      expect(isCutOf(from, to), from).toBe(false);
    // A quote that can only have closed ends there, and its neighbours can still go.
    for (const [from, to] of [
      [
        '- A sign "Tea" hangs, a cup tips, a tag "Jam" turns.',
        '- A sign "Tea" hangs, a tag "Jam" turns.',
      ],
      [
        "- A sign “Tea” hangs, a cup tips, a 5” tile turns.",
        "- A sign “Tea” hangs, a 5” tile turns.",
      ],
      ['- A sign "Route 5" hangs, a cup tips, Pip waits.', '- A sign "Route 5" hangs, Pip waits.'],
    ] as const)
      expect(isCutOf(from, to), from).toBe(true);
  });

  test("a quote inside a quote never ends it, in any script (D-92)", () => {
    const pictured = (picture: string) =>
      build((doc) => {
        doc.scenes[0].picture = picture;
      });
    for (const [text, less] of [
      [
        '海報上寫著"今晚放映："紅茶、Scene 2、吐司"特輯"。',
        '海報上寫著"今晚放映："紅茶、吐司"特輯"。',
      ],
      [
        "海報上寫著'今晚放映：'紅茶、Scene 2、吐司'特輯'。",
        "海報上寫著'今晚放映：'紅茶、吐司'特輯'。",
      ],
      [
        "海報上寫著“今晚放映：”紅茶、Scene 2、吐司”特輯”。",
        "海報上寫著“今晚放映：”紅茶、吐司”特輯”。",
      ],
      [
        "海報上寫著「今晚放映：」紅茶、Scene 2、吐司」特輯」。",
        "海報上寫著「今晚放映：」紅茶、吐司」特輯」。",
      ],
      ["海報上寫著‘今晚’紅茶、‘Scene 2、吐司’特輯’。", "海報上寫著‘今晚’紅茶、‘Scene 2’特輯’。"],
      [
        '海報上寫著"今晚放映：" 紅茶、Scene 2、吐司 "特輯"。',
        '海報上寫著"今晚放映：" 紅茶、吐司 "特輯"。',
      ],
      [
        '看板に"今夜："紅茶、Scene 2、トースト"特集"とある。',
        '看板に"今夜："紅茶、トースト"特集"とある。',
      ],
      [
        '간판에 "오늘:"홍차, Scene 2, 토스트"특집"이 있다.',
        '간판에 "오늘:"홍차, 토스트"특집"이 있다.',
      ],
      [
        'A card reads "Menu:"🍵 tea, Scene 2, jam" today".',
        'A card reads "Menu:"🍵 tea, jam" today".',
      ],
      ['牌子寫著"小五" 框、Scene 2、大八" 框"。', '牌子寫著"小五" 框、大八" 框"。'],
    ] as const) {
      const built = pictured(text);
      expect(built.markdown).toContain(text);
      expect(built.warnings.join("\n"), text).toContain("because it stands in quotes");
      const { problems } = checkFinalPrompt({
        draft: built.markdown,
        model: built.prompt.model,
        text: built.markdown.replace(text, less),
      });
      expect(problems, text).not.toEqual([]);
    }
    // Two quotes side by side are two, and what stands between them can go.
    for (const [from, to] of [
      ['- 牌子寫著"紅茶"，桌上有杯子，旁邊寫著"吐司"。', '- 牌子寫著"紅茶"，旁邊寫著"吐司"。'],
      [
        "- 牌子寫著「紅茶」，桌上有杯子，旁邊寫著「吐司」。",
        "- 牌子寫著「紅茶」，旁邊寫著「吐司」。",
      ],
    ] as const)
      expect(isCutOf(from, to), from).toBe(true);
  });

  test("a sign, a list mark or a space in quoted text never changes silently (D-92)", () => {
    const check = (picture: string, from: string, to: string) => {
      const built = build((doc) => {
        doc.scenes[0].picture = picture;
      });
      const text = built.markdown.replace(from, to);
      expect(text, from).not.toBe(built.markdown);
      return checkFinalPrompt({ draft: built.markdown, model: built.prompt.model, text });
    };
    const freezer = "A freezer display reads “Temperatures\n- 1 °C\n- 2 °C\n- 3 °C”.";
    for (const [from, to] of [
      ["  - 2 °C\n", "  2 °C\n"],
      ["  - 2 °C\n", "    2 °C\n"],
      ["  - 2 °C\n", "  -  2 °C\n"],
      ["  - 2 °C\n", "  - 2  °C\n"],
      ["  - 2 °C\n", "\n  - 2 °C\n"],
      ["  - 2 °C\n", "  -2 °C\n"],
    ] as const)
      expect(check(freezer, from, to).problems, to).not.toEqual([]);
    for (const [picture, from, to] of [
      // Outside a quote a list mark may be a sign too.
      ["Readings:\n- 1 °C\n- 2 °C", "  - 2 °C\n", "  2 °C\n"],
      ["A board reads “A  B”, a cup tips.", "“A  B”", "“A B”"],
      ["A board reads “A B”, a cup tips.", "“A B”", "“A  B”"],
      ["A board reads “Tea\n-2 °C\n  3 °C”.", "    3 °C", "  3 °C"],
      ["A board reads “Tea\n\nJam”.", "“Tea\n\n  Jam”", "“Tea\n  Jam”"],
    ] as const)
      expect(check(picture, from, to).problems, picture).not.toEqual([]);
    // What is written the same passes, and cuts beside such a quote do.
    expect(check("A board reads “A  B”, a cup tips, Pip waits.", " a cup tips,", "")).toMatchObject(
      {
        problems: [],
      },
    );
    expect(check(freezer + " A cup.", " A cup.", "").problems).not.toEqual([]);
    // A copy only cuts: spaces between words stay too (D-94).
    expect(check("A  cup on “A  B”. Pip waits.", "A  cup", "A cup").problems).not.toEqual([]);
  });

  test("cutting the never-cut one of two equal lines is told as that (D-92)", () => {
    const built = build((doc) => {
      doc.scenes[0].picture = "On screen: TEA";
      doc.scenes[0].on_screen = "TEA (screen-only)";
    });
    const line = "- On screen: TEA\n";
    const first = built.markdown.indexOf(line);
    const last = built.markdown.lastIndexOf(line);
    expect(last).toBeGreaterThan(first + line.length);
    const without = (at: number) =>
      checkFinalPrompt({
        draft: built.markdown,
        model: built.prompt.model,
        text: built.markdown.slice(0, at) + built.markdown.slice(at + line.length),
      }).problems;
    expect(without(first)).toEqual([]);
    const told = without(last);
    expect(told).toHaveLength(1);
    expect(told[0]).toContain(
      'A spoken line or text on screen is never cut, and "On screen: TEA" stands twice in the draft: keep the later one, after "Camera: ',
    );
    expect(told[0]).toContain("and cut the earlier one, which may go.");
  });

  test("a line keeps its indent and the space after its bullet, which say what it is under (D-93)", () => {
    const built = build((doc) => {
      doc.scenes[0].picture = "A board\n  over two lines\n\nand a last line.";
      doc.scenes[0].sound = {
        bed: "kitchen hum",
        music: null,
        cues: [{ at: 5, sound: "clack", serves: "the beat" }],
      };
      doc.piece.dialogue_lock.lines = [{ speaker: "Pip", line: "Now.", at_seconds: 5 }];
      doc.scenes[0].dialogue = [{ speaker: "Pip", line: "Now.", at_seconds: 5 }];
      doc.scenes[1].dialogue = [];
    });
    const second = "  - At 5 s:\n    - Sound: clack\n";
    expect(built.markdown).toContain(second);
    const problems = (from: string, to: string) => {
      const text = built.markdown.replace(from, to);
      expect(text, to).not.toBe(built.markdown);
      return checkFinalPrompt({ draft: built.markdown, model: built.prompt.model, text }).problems;
    };
    for (const to of [
      "   - At 5 s:\n",
      "  -  At 5 s:\n",
      "  -   At 5 s:\n",
      "  -\tAt 5 s:\n",
      " - At 5 s:\n",
      "\t- At 5 s:\n",
    ])
      expect(problems("  - At 5 s:\n", to), JSON.stringify(to)).not.toEqual([]);
    expect(problems("  - At 5 s:\n", "   - At 5 s:\n").join("\n")).toContain(
      '"At 5 s:" differs from the draft in its spaces, its indent or its "- " only: write it as the draft has it.',
    );
    expect(problems("    - Sound: clack\n", "     - Sound: clack\n")).not.toEqual([]);
    expect(problems("    over two lines", "        over two lines")).not.toEqual([]);
    expect(problems("- A board", "-  A board")).not.toEqual([]);
    // Spaces at a line's end are the page's, as before; those between its words are not (D-94).
    expect(problems("  - At 5 s:\n", "  - At 5 s:  \n")).toEqual([]);
    expect(problems("over two lines", "over  two lines")).not.toEqual([]);
  });

  test("a bracket or a quote never closes inside what another one holds (D-93)", () => {
    const pictured = (picture: string) =>
      build((doc) => {
        doc.scenes[0].picture = picture;
      });
    for (const [text, less] of [
      [
        "A menu (reading “1) Tea, 2) Cake, 3) Jam”) hangs above the stove.",
        "A menu (reading “1) Tea, 3) Jam”) hangs above the stove.",
      ],
      [
        'A menu (reading "1) Tea, 2) Cake, 3) Jam") hangs above the stove.',
        'A menu (reading "1) Tea, 3) Jam") hangs above the stove.',
      ],
      [
        "A menu (reading '1) Tea, 2) Cake, 3) Jam') hangs above the stove.",
        "A menu (reading '1) Tea, 3) Jam') hangs above the stove.",
      ],
      ["菜單（寫著「1）茶，2）蛋糕，3）果醬」）掛著。", "菜單（寫著「1）茶，3）果醬」）掛著。"],
      ["A key [a “]”, tea, jam] glows.", "A key [a “]”, jam] glows."],
      ["A sign “press (”), tea, jam” glows.", "A sign “press (”), jam” glows."],
      ['A sign "press “"”, tea, jam", red" glows.', 'A sign "press “"”, jam", red" glows.'],
      // Nobody can tell where the bracket ends: its quote never does.
      [
        'A menu (reading "1) Tea, 2) Cake, 3) Jam) hangs.',
        'A menu (reading "1) Tea, 3) Jam) hangs.',
      ],
    ] as const) {
      const built = pictured(text);
      expect(built.markdown).toContain(text);
      const { problems } = checkFinalPrompt({
        draft: built.markdown,
        model: built.prompt.model,
        text: built.markdown.replace(text, less),
      });
      expect(problems, text).not.toEqual([]);
    }
    for (const text of [
      "A placard [reading “Type ], Scene 2, then Enter”]",
      'A placard [reading "Type ], Scene 2, then Enter"]',
      "A placard (reading “Type ), Scene 2, then Enter”)",
      "A placard “press [”], Scene 2, then Enter”",
      "A placard «press “»”, Scene 2, then Enter»",
    ]) {
      const built = pictured(text);
      expect(built.markdown, text).toContain(text);
      expect(built.warnings.join("\n"), text).toContain("because it stands in quotes");
    }
    // An aside and an inch in it are cut as before.
    expect(isCutOf('- A menu (red, 5" wide) hangs. Pip waits.', "- A menu hangs. Pip waits.")).toBe(
      true,
    );
    expect(
      isCutOf("- A menu (a “red” one) hangs, a cup tips.", "- A menu (a “red” one) hangs."),
    ).toBe(true);
  });

  test("each quote that stays is compared with the one in its place (D-93)", () => {
    const both = "The display changes from “NO  ENTRY” to “NO ENTRY”.";
    const built = build((doc) => {
      doc.scenes[0].picture = `${both} Pip waits.`;
    });
    const check = (to: string) =>
      checkFinalPrompt({
        draft: built.markdown,
        model: built.prompt.model,
        text: built.markdown.replace(both, to),
      }).problems;
    expect(check(both)).toEqual([]);
    for (const to of [
      "The display changes from “NO ENTRY” to “NO ENTRY”.",
      "The display changes from “NO  ENTRY” to “NO  ENTRY”.",
      "The display changes from “NO ENTRY” to “NO  ENTRY”.",
    ])
      expect(check(to).join("\n"), to).toContain("differs from the draft in its spaces");
    // Also where one of them was cut.
    expect(isCutOf("- A “GO  SLOW” sign, a “GO SLOW” sign.", "- A “GO SLOW” sign.")).toBe(false);
    expect(isCutOf("- A “GO  SLOW” sign, a “GO SLOW” sign.", "- A “GO  SLOW” sign.")).toBe(true);
  });

  test("two texts whose quotes differ in their spaces or lines both stay (D-93)", () => {
    const states = (end: string, start: string) =>
      build((doc) => {
        doc.scenes[0].state = { start: "lever up", end };
        doc.scenes[1].state = { start, end: "lever down" };
      });
    for (const [end, start] of [
      ["“NO ENTRY”", "“NO\nENTRY”"],
      ["“NO ENTRY”", "“NO  ENTRY”"],
      ['The display reads "NO ENTRY"', 'The display reads "NO\nENTRY"'],
    ] as const) {
      const built = states(end, start);
      expect(built.markdown).toContain("As the shot starts: ");
      expect(built.markdown.match(/As the shot starts: .*NO/g), start).toHaveLength(1);
      expect(built.prompt.model.left_out.map((l) => l.from)).not.toContain(
        "scenes.scene-2.state.start",
      );
      // The pair is listed all the same.
      expect(built.prompt.model.near_repeats.flatMap((n) => n.again.map((a) => a.from))).toContain(
        "scenes.scene-2.state.start",
      );
    }
    // Outside quotes a line break is only the page's.
    expect(states("The lever is\ndown", "The lever is down").markdown).not.toContain(
      "As the shot starts: The lever",
    );
    expect(sameKey("A  board “A  B”.")).toBe(sameKey("A board “A  B”"));
    expect(sameKey("“A  B”")).not.toBe(sameKey("“A B”"));
    expect(sameKey("“A\r\nB”")).toBe(sameKey("“A\nB”"));
  });

  test("an equal line in another shot is never named as the one to cut (D-93)", () => {
    const built = build((doc) => {
      doc.scenes[0].picture = "On screen: TEA";
      doc.scenes[1].on_screen = "TEA (screen-only)";
    });
    const at = built.markdown.lastIndexOf("- On screen: TEA\n");
    expect(at).toBeGreaterThan(built.markdown.indexOf("### Shot 2"));
    const { problems } = checkFinalPrompt({
      draft: built.markdown,
      model: built.prompt.model,
      text: built.markdown.slice(0, at) + built.markdown.slice(at + "- On screen: TEA\n".length),
    });
    expect(problems).toEqual([
      'A spoken line or text on screen is never cut, and this is missing: "On screen: TEA"',
    ]);
  });

  test("a line of very many equal parts is read in little time (D-93)", () => {
    const ticks = (n: number) => `- ${"tick, ".repeat(n)}tock.`;
    const began = performance.now();
    expect(isCutOf(ticks(120), ticks(120).replace("tock", "tack"))).toBe(false);
    expect(isCutOf(ticks(800), ticks(800).replace("tock", "tack"))).toBe(false);
    expect(isCutOf(ticks(800), ticks(799))).toBe(true);
    expect(isCutOf(ticks(800), ticks(3))).toBe(true);
    expect(performance.now() - began).toBeLessThan(10_000);
  });

  test("no space or tab of a line is ever changed, only words are cut (D-94)", () => {
    const built = build((doc) => {
      doc.scenes[0].picture = "A board over the stove, a red cup.\n  Two spoons, a fork.";
      doc.scenes[0].beats = [
        { seconds: [0, 4], action: "Pip waits" },
        { seconds: [4, 7], action: "Pip turns, slowly", performance: "brows up" },
      ];
      doc.scenes[0].sound = {
        bed: "kitchen hum",
        music: null,
        cues: [{ at: 5, sound: "clack", serves: "the beat" }],
      };
      doc.piece.dialogue_lock.lines = [{ speaker: "Pip", line: "Now.", at_seconds: 5 }];
      doc.scenes[0].dialogue = [{ speaker: "Pip", line: "Now.", at_seconds: 5 }];
      doc.scenes[1].dialogue = [];
    });
    const draft = built.markdown;
    const problems = (text: string) =>
      checkFinalPrompt({ draft, model: built.prompt.model, text }).problems;
    const beat = draft.split("\n").find((line) => /^ *- From 4 s: /.test(line)) ?? "";
    expect(beat).not.toBe("");
    const after = draft.slice(draft.indexOf(beat) + beat.length + 1).split("\n");
    const under = /^ */.exec(beat)?.[0].length ?? 0;
    for (const n of [0, 1, 2])
      expect(/^ */.exec(after[n] ?? "")?.[0].length, after[n]).toBeGreaterThan(under);
    for (const gap of [" \t", "\t", "  ", "\t ", " \u00a0", "\u00a0", "\u3000", ""]) {
      const text = draft.replace(beat, beat.replace("- ", `-${gap}`));
      expect(text).not.toBe(draft);
      expect(problems(text), JSON.stringify(gap)).not.toEqual([]);
    }
    expect(problems(draft.replace(beat, beat.replace("- ", "- \t"))).join("\n")).toContain(
      "differs from the draft in its spaces",
    );
    // The same in a line that is cut as well, after its lead, and where its first part goes.
    for (const [from, to] of [
      ["- From 4 s: Pip turns, slowly", "- \tFrom 4 s: Pip turns"],
      ["- From 4 s: Pip turns, slowly", "- From 4 s: \tPip turns"],
      ["- A board over the stove, a red cup.", "- \tA board over the stove."],
      ["- A board over the stove, a red cup.", "-  A red cup."],
      ["    Two spoons, a fork.", "  \tTwo spoons."],
    ] as const) {
      expect(draft).toContain(from);
      expect(problems(draft.replace(from, to)), JSON.stringify(to)).not.toEqual([]);
    }
    expect(problems(draft.replace("Pip turns, slowly", "Pip turns"))).toEqual([]);
    // By construction: a space or a tab more, at any place of any line but its end, is refused.
    const lines = draft.trimEnd().split("\n");
    for (const [n, line] of lines.entries())
      for (let i = 0; i < line.length; i += 1)
        if (i === 0 || /\s/.test(line[i - 1] ?? ""))
          for (const more of [" ", "\t"]) {
            const text = lines.with(n, line.slice(0, i) + more + line.slice(i)).join("\n");
            expect(problems(text), JSON.stringify(text.split("\n")[n])).not.toEqual([]);
          }
  });

  test("a line of a text stays as far in as the draft has it when what is before it goes (D-94)", () => {
    const from = "- A pan,\n  a lid,\n    a red cup, a fork.";
    expect(isCutOf(from, "- A pan,\n    a red cup, a fork.")).toBe(true);
    expect(isCutOf(from, "- A pan,\n    a fork.")).toBe(true);
    expect(isCutOf(from, "- A pan,\n  a red cup, a fork.")).toBe(false);
    expect(isCutOf(from, "- A pan, a red cup, a fork.")).toBe(false);
  });

  test("a quote that opens after a letter or a number is a quote (D-94)", () => {
    const pictured = (picture: string) =>
      build((doc) => {
        doc.scenes[0].picture = picture;
      });
    for (const [open, close] of [
      ['r"', '"'],
      ["r'", "'"],
      ["r`", "`"],
      ["rb“", "”"],
      ['版本8"', '"'],
      ['5 "', '"'],
    ]) {
      const named = `The screen [shows ${open}Type ], Scene 2, then Enter${close}]`;
      const built = pictured(named);
      expect(built.markdown).toContain(named);
      expect(built.warnings.join("\n"), named).toContain("because it stands in quotes");
      const menu = `The screen (shows ${open}1) Tea, 2) Cake, 3) Jam${close})`;
      const listed = pictured(menu);
      expect(listed.markdown).toContain(menu);
      const { problems } = checkFinalPrompt({
        draft: listed.markdown,
        model: listed.prompt.model,
        text: listed.markdown.replace(" 2) Cake,", ""),
      });
      expect(problems, menu).not.toEqual([]);
    }
    // An inch, a foot and an apostrophe hold nothing.
    for (const [from, to] of [
      ['- A menu (red, 5" wide) hangs. Pip waits.', "- A menu hangs. Pip waits."],
      ['- A tray (5" by 7") tips, a cup falls.', '- A tray (5" by 7") tips.'],
      ["- O'Brien waves, a cup tips.", "- O'Brien waves."],
      ["- Pip's cup (the cat's) tips, a spoon falls.", "- Pip's cup (the cat's) tips."],
      ["- The dogs' bowl (the kids') tips, a cup falls.", "- The dogs' bowl (the kids') tips."],
      ["- L'eau monte, la tasse tombe.", "- L'eau monte."],
    ] as const)
      expect(isCutOf(from, to), from).toBe(true);
  });

  test("a negative keeps the spaces and the lines of what it quotes (D-94)", () => {
    const banned = (...negatives: unknown[]) =>
      build((doc) => {
        doc.piece.negatives = negatives;
      });
    const spaces = banned(
      { text: "no  sign\nat all", except: "the one reading “NO  ENTRY”" },
      "a sign “NO  ENTRY”",
      "a sign “NO ENTRY”",
    );
    expect(spaces.markdown).toContain(
      "no sign at all, except the one reading “NO  ENTRY”; a sign “NO  ENTRY”; a sign “NO ENTRY”.",
    );
    const lines = banned("a sign “NO\nENTRY”", "a sign “NO ENTRY”", "a\nsign  “NO ENTRY”", "a hat");
    expect(lines.markdown).toContain("a sign “NO\n  ENTRY”; a sign “NO ENTRY”; a hat.");
    expect(lines.prompt.model.left_out.map((l) => l.from)).toEqual(["piece.negatives[2]"]);
    const check = (built: typeof lines, from: string, to: string) => {
      expect(built.markdown).toContain(from);
      return checkFinalPrompt({
        draft: built.markdown,
        model: built.prompt.model,
        text: built.markdown.replace(from, to),
      }).problems;
    };
    expect(check(lines, "", "")).toEqual([]);
    expect(check(lines, "; a hat", "")).toEqual([]);
    expect(check(lines, " a sign “NO ENTRY”;", "")).toEqual([]);
    expect(check(lines, " a sign “NO\n  ENTRY”;", "")).toEqual([]);
    expect(check(lines, "“NO\n  ENTRY”", "“NO ENTRY”")).not.toEqual([]);
    expect(check(spaces, "“NO  ENTRY”; a", "“NO ENTRY”; a")).not.toEqual([]);
    // A list, a blank line or a heading in the quote is the quote's.
    const list = banned("a hat", "a menu “Tea\n- 1 °C\n\n# Cake”", "a cup");
    expect(list.markdown).toContain("a menu “Tea\n  - 1 °C\n\n  \\# Cake”; a cup.");
    expect(check(list, "", "")).toEqual([]);
    expect(check(list, "  - 1 °C\n", "")).not.toEqual([]);
  });

  test("a pointer says when only the spaces in quotes differ (D-94)", () => {
    const told = "in the same words, but with other spaces or lines inside its quotes";
    for (const [end, start] of [
      ["The display reads “NO ENTRY”", "The display reads “NO\nENTRY”"],
      ["The display reads “NO ENTRY”", "The display reads “NO  ENTRY”"],
      ["The big red display now reads “NO ENTRY”", "The big red display now reads “NO\nENTRY”"],
      ["“NO ENTRY”", "“NO\nENTRY”"],
    ] as const) {
      const built = build((doc) => {
        doc.scenes[0].state = { start: "lever up", end };
        doc.scenes[1].state = { start, end: "lever down" };
      });
      const again = built.prompt.model.near_repeats
        .flatMap((n) => n.again)
        .filter((a) => a.from === "scenes.scene-2.state.start");
      expect(again, start).toHaveLength(1);
      expect(again[0], start).toMatchObject({ same_words: false, text: start });
      expect(sheet(built), start).toContain(told);
    }
    const plain = build((doc) => {
      doc.scenes[0].state = {
        start: "lever up",
        end: "The big red lever  is\ndown, the lamp glows",
      };
      doc.scenes[1].state = { start: "The big red lever is down; smoke", end: "lever down" };
    });
    expect(sheet(plain)).not.toContain(told);
  });

  test("of two equal lines the one that is never cut is the one that stays (D-91)", () => {
    const built = build((doc) => {
      doc.scenes[0].picture = "On screen: TEA";
      doc.scenes[0].on_screen = "TEA (screen-only)";
      doc.scenes[0].camera = undefined;
    });
    const line = "- On screen: TEA\n";
    expect(built.markdown).toContain(line + line);
    const check = (text: string) =>
      checkFinalPrompt({ draft: built.markdown, model: built.prompt.model, text });
    expect(check(built.markdown).problems).toEqual([]);
    const once = check(built.markdown.replace(line, ""));
    expect(once.problems).toEqual([]);
    expect(once.cuts).toEqual([{ from: "- On screen: TEA", to: null }]);
    expect(check(built.markdown.replace(line + line, "")).problems.join("\n")).toContain(
      'A spoken line or text on screen is never cut, and this is missing: "On screen: TEA"',
    );
  });

  test("a ban wrapped over two lines is the ban it reads as (D-90)", () => {
    const wrapped = (sound: string) =>
      build((doc) => {
        doc.piece.sound = sound;
        doc.piece.negatives = ["No\nmusic", "a second cat"];
      });
    const whole = wrapped("No music.");
    expect(whole.markdown).toContain(`${NEGATIVES_LEAD}a second cat.`);
    expect(whole.prompt.model.left_out.map((l) => l.from)).toEqual(["piece.negatives[0]"]);
    const held = wrapped("No music before the cut.");
    expect(held.markdown).toContain(`${NEGATIVES_LEAD}No music; a second cat.`);
    const pairs = held.prompt.model.near_repeats.filter((n) => n.from === "piece.sound");
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.again.map((a) => a.text)).toEqual(["No music"]);
    // All of both texts is one listed ban: only there the capital of its "no" is set aside.
    const capital = build((doc) => {
      doc.piece.sound = "No music.";
      doc.piece.negatives = ["no music", "no subtitles", "No subtitles", "no Music"];
    });
    expect(capital.markdown).toContain(`${NEGATIVES_LEAD}no subtitles; no Music.`);
    expect(capital.prompt.model.left_out.map((l) => l.text)).toEqual(["no music", "No subtitles"]);
  });

  test("the words a sound stands on are never cut (D-90)", () => {
    const cue = 'Sound on "Listen: red, tea, green": clack, then a low hum, then a ring';
    const ok = (to: string) => isCutOf(`- ${cue}`, `- ${to}`);
    expect(ok('Sound on "Listen: red, green": clack, then a low hum, then a ring')).toBe(false);
    expect(ok('Sound on "Listen: red, tea, green": clack, then a ring')).toBe(true);
    for (const [from, to] of [
      ['Sound on "Say "a: b, c, d": now": clack', 'Sound on "Say "a: b, d": now": clack'],
      ['Sound on "It\'s 5": red, tea, green": clack', 'Sound on "It\'s 5": red, green": clack'],
      ["Music from “red: tea, milk, jam”: soft", "Music from “red: tea, jam”: soft"],
      ["Sound (a bell: low, dry, far): soft", "Sound (a bell: low, far): soft"],
    ])
      expect(isCutOf(`- ${from}`, `- ${to}`), from).toBe(false);
    const built = build((doc) => {
      delete doc.piece.dialogue_lock;
      doc.scenes[1].dialogue = [{ speaker: "Pip", line: "Listen: red, tea, green" }];
      doc.scenes[1].sound = {
        bed: "kitchen hum",
        music: null,
        cues: [{ on: "Listen: red, tea, green", sound: "clack", serves: "the beat" }],
      };
    });
    const line = 'Sound on "Listen: red, tea, green": clack';
    expect(built.markdown).toContain(line);
    const problems = (to: string) =>
      checkFinalPrompt({
        draft: built.markdown,
        model: built.prompt.model,
        text: built.markdown.replace(line, to),
      }).problems;
    expect(problems(line)).toEqual([]);
    expect(problems('Sound on "Listen: red, green": clack')).not.toEqual([]);
  });

  test("a quote that runs over several lines stays whole, or goes with all of them (D-90)", () => {
    const check = (picture: string, from: string, to: string): string[] => {
      const built = build((doc) => {
        doc.scenes[0].picture = picture;
      });
      const text = built.markdown.replace(from, to);
      expect(text, from).not.toBe(built.markdown);
      return checkFinalPrompt({ draft: built.markdown, model: built.prompt.model, text }).problems;
    };
    const menu = "A menu reads “Tea\n- toast\n- butter”.\n- A cup beside it.\n- A spoon.";
    expect(check(menu, "  - toast\n", "").join("\n")).toContain(
      "A quote or a bracket runs over the lines",
    );
    expect(check(menu, "  - butter”.\n", "")).not.toEqual([]);
    expect(check(menu, "  - toast\n  - butter”.\n", "")).not.toEqual([]);
    // What stands after the quote is the field's own, and the whole may go.
    expect(check(menu, "  - A spoon.\n", "")).toEqual([]);
    expect(check(menu, "  - A cup beside it.\n  - A spoon.\n", "")).toEqual([]);
    expect(
      check(
        menu,
        "- A menu reads “Tea\n  - toast\n  - butter”.\n  - A cup beside it.\n  - A spoon.\n",
        "",
      ),
    ).toEqual([]);
    for (const [picture, line] of [
      ["A menu reads ‘Tea\n- toast\n- butter’.", "  - toast\n"],
      ['A menu reads "Tea\n\n- toast\n- butter".', "  - toast\n"],
      ["A menu: 「茶\n- 吐司\n- 奶油」。", "  - 吐司\n"],
      ["A shelf (a cup\n- a spoon\n- a jar) in sun.", "  - a spoon\n"],
      ["A menu reads “Tea\nand jam\n- toast\nand milk\n- butter”.", "  - toast\n  and milk\n"],
    ] as const)
      expect(check(picture, line, ""), picture).not.toEqual([]);
    // A list with no quote around it is cut as before.
    expect(check("A menu.\n- “toast”\n- “butter”", "  - “toast”\n", "")).toEqual([]);
  });

  test("a ban under the hands, the space or a part of the sound is no ban of the whole piece (D-89)", () => {
    for (const [change, kept] of [
      [
        (doc: any) => (doc.piece.continuity = { hands: "No logos." }),
        "- Hands and what they hold, kept across every cut: No logos.",
      ],
      [
        (doc: any) => (doc.piece.continuity = { space: "No logos." }),
        "- Space and screen direction, kept across every cut: No logos.",
      ],
      [(doc: any) => (doc.piece.performance = "No logos."), "- Performance throughout: No logos."],
    ] as const) {
      const built = build((doc) => {
        change(doc);
        doc.piece.negatives = ["no logos", "a second cat"];
      });
      expect(built.markdown).toContain(kept);
      expect(built.markdown).toContain(`${NEGATIVES_LEAD}no logos; a second cat.`);
      expect(built.prompt.model.left_out).toEqual([]);
      expect(
        built.prompt.model.near_repeats.filter((n) => n.again.some((a) => a.text === "no logos")),
      ).toHaveLength(1);
    }
    const look = build((doc) => {
      doc.piece.art_direction = "No logos.";
      doc.piece.negatives = ["no logos", "a second cat"];
    });
    expect(look.prompt.model.left_out.map((l) => l.text)).toEqual(["no logos"]);
  });

  test("a ban inside a longer sentence of the whole piece is listed beside the negative (D-89)", () => {
    for (const [sound, shown] of [
      ["No music until shot 4.", "No music until shot 4."],
      ["A low hum. No music before the cut.", "No music before the cut."],
      ["A hum with no\nmusic under it", "A hum with no music under it"],
    ] as const) {
      const built = build((doc) => {
        doc.piece.sound = sound;
        doc.piece.negatives = ["No music"];
      });
      expect(built.markdown).toContain(`${NEGATIVES_LEAD}No music.`);
      expect(
        built.prompt.model.near_repeats.filter((n) => n.again.some((a) => a.text === "No music")),
        sound,
      ).toEqual([
        {
          from: "piece.sound",
          where: "Audio",
          text: shown,
          again: [
            { from: "piece.negatives[0]", where: "Negatives", text: "No music", same_words: false },
          ],
        },
      ]);
      expect(sheet(built)).toContain('Again, as "No music": Negatives.');
    }
    // Only the whole phrase counts.
    const other = build((doc) => {
      doc.piece.sound = "Piano musical phrases, no musicians seen.";
      doc.piece.negatives = ["No music"];
    });
    expect(
      other.prompt.model.near_repeats.filter((n) => n.again.some((a) => a.text === "No music")),
    ).toEqual([]);
  });

  test("an id of any characters is read once and never hangs the assembly (D-89)", () => {
    const { read } = sceneReader(["𠮷", "🎬", "👩", "scene-🎬", "𠮷野"]);
    for (const [text, made] of [
      ["Chime at scene 🎬", "Chime at scene 🎬"],
      ["Chime at scene 👩.", "Chime at shot 3."],
      // A longer character, or a longer word, is another name.
      ["Chime at scene 👩\u200D🍳.", "Chime at scene 👩\u200D🍳."],
      ["Chime at scene 𠮷野家.", "Chime at scene 𠮷野家."],
    ] as const) {
      const { text: got, told } = read(text, "piece.sound");
      expect(got).toBe(made);
      if (got === text) expect(told.length, text).toBeGreaterThan(0);
    }
    const alone = sceneReader(["𠮷", "🎬"]).read;
    expect(alone("Chime at scene 𠮷.", "x").text).toBe("Chime at shot 1.");
    expect(alone("Chime at scene 🎬, then at scene 𠮷", "x").text).toBe(
      "Chime at shot 2, then at shot 1",
    );
    expect(alone("Chime at scene 🎬\uFE0F.", "x").told).toHaveLength(1);
    const built = build((doc) => {
      doc.scenes[0].id = "𠮷";
      doc.piece.sound = "Chime at scene 𠮷.";
    });
    expect(built.markdown).toContain("- Throughout: Chime at shot 1.");
  });

  test("a number far from a name is no list: the known limit of the rule (D-89)", () => {
    // Stated in the contract and the design note under "What it cannot tell".
    const { read } = sceneReader(["scene-1", "scene-2", "scene-4", "scene-5"]);
    for (const [text, made] of [
      [
        "Strings swell in scene-4 while 5 stays quiet.",
        "Strings swell in shot 3 while 5 stays quiet.",
      ],
      ["scene-4 is loud and 5 is quiet", "shot 3 is loud and 5 is quiet"],
      ["Strings in scene-4. None in 5.", "Strings in shot 3. None in 5."],
    ] as const)
      expect(read(text, "piece.sound")).toEqual({ text: made, told: [] });
    // Each scene by its own name leaves nothing to tell.
    expect(read("scene-4 is loud and scene-5 is quiet", "piece.sound").text).toBe(
      "shot 3 is loud and shot 4 is quiet",
    );
  });

  test("a stop before a focal length or a counted thing ends its sentence, one after a short form does not (D-89)", () => {
    const built = build((doc) => {
      shotBook(doc, null);
      doc.scenes[1].camera = {
        ...doc.scenes[1].camera,
        shot_size: "medium",
        camera_move: "slow push in",
        motivation: "the duck walking past",
        lens: "50mm",
        focus: "deep",
      };
    });
    const line = /^- Camera: Medium shot, slow push in.*$/m.exec(built.markdown)?.[0] ?? "";
    expect(line).toContain("slow push in — the duck walking past. 50mm lens. Deep focus.");
    const problems = (from: string, to: string): string[] => {
      const text = built.markdown.replace(line, line.replace(from, to));
      expect(text).not.toBe(built.markdown);
      return checkFinalPrompt({ draft: built.markdown, model: built.prompt.model, text }).problems;
    };
    expect(problems(" — the duck walking past", "")).toEqual([]);
    expect(problems(" 50mm lens.", "")).toEqual([]);
    expect(problems(" — the duck walking past. 50mm lens.", ".")).toEqual([]);
    // A word, and a number, still never leave a part that stays.
    expect(problems("50mm ", "")).not.toEqual([]);
    expect(problems("the duck walking", "the duck")).not.toEqual([]);
    for (const [from, to] of [
      ["- A slow pan. 24-70mm lens. Deep focus.", "- A slow pan. Deep focus."],
      ["- The shutter opens. 2 ducks walk in. Pip waits.", "- The shutter opens. Pip waits."],
    ] as const)
      expect(isCutOf(from, to), from).toBe(true);
    for (const [from, to] of [
      ["- Bus No. 5 stops. Pip waits.", "- Bus No. Pip waits."],
      ["- Steps back approx. 3 steps. Pip waits.", "- Steps back approx. Pip waits."],
      ["- A page of Chap. 3 lies open. Pip waits.", "- A page of Chap. Pip waits."],
      ["- A page of Sect. 12 lies open. Pip waits.", "- A page of Sect. Pip waits."],
      ["- The door of Bldg. 4 opens. Pip waits.", "- The door of Bldg. Pip waits."],
      // Nor does a stop after a number, also before a focal length.
      ["- Now — take 3. 50mm lens. Pip waits.", "- Now. 50mm lens. Pip waits."],
      ["- A prime, e.g. 50mm. Pip waits.", "- A prime, e.g. Pip waits."],
      ["- A zoom of approx. 50mm. Pip waits.", "- A zoom of approx. Pip waits."],
      ["- At take 3. 5 ducks walk. Pip waits.", "- At take 3. Pip waits."],
    ] as const)
      expect(isCutOf(from, to), from).toBe(false);
  });

  test("a ban is left out of the negatives only where a whole field is that ban (D-88)", () => {
    const built = build((doc) => {
      doc.piece.sound = "No background music.";
      doc.piece.negatives = ["no background music", "a second cat", "no narration"];
    });
    expect(built.markdown.match(/no background music/gi)).toHaveLength(1);
    expect(built.markdown.match(/no narration/gi)).toHaveLength(1);
    expect(built.markdown).toContain(`${NEGATIVES_LEAD}a second cat.`);
    // With any other words beside it, it may hold for a part of the piece only.
    for (const sound of [
      "From shot 4 to the end:\nNo music.",
      "From shot 2 on, a low hum. No music.",
      "After the beat: no music",
      "Until the toast pops, no music.",
      "Nach dem Knall gilt:\n\nNo music",
    ]) {
      const timed = build((doc) => {
        doc.piece.sound = sound;
        doc.piece.negatives = ["No music"];
      });
      expect(timed.markdown, sound).toContain(`## Negatives\n\n${NEGATIVES_LEAD}No music.`);
      expect(timed.prompt.model.left_out, sound).toEqual([]);
      // The agent and the person are shown both places.
      expect(
        timed.prompt.model.near_repeats.filter((n) =>
          n.again.some((a) => a.where === "Negatives" && a.text === "No music"),
        ),
        sound,
      ).toHaveLength(1);
      expect(sheet(timed)).toContain('"No music"');
    }
    // A thing is no ban: the same words in the look and in the negatives are opposites.
    const thing = build((doc) => {
      doc.piece.art_direction = "A warm kitchen. No-name labels. A second cat.";
      doc.piece.negatives = ["no-name labels", "a second cat"];
    });
    expect(thing.markdown).toContain(`${NEGATIVES_LEAD}no-name labels; a second cat.`);
  });

  test("no negative reads as its opposite, in any language, and the standing ones stay first", () => {
    const given = slots();
    const standing = { ...given, negatives: [{ ...negative("無臉的路人") }] };
    const { markdown } = build((doc) => {
      doc.piece.negatives = [
        "不自然的手部變形",
        "no-name brand labels",
        "不要字幕",
        "pas de sous-titres",
        { text: "Mouth movement", except: "when Pip says the locked line" },
      ];
    }, standing);
    expect(markdown).toContain(
      `\n\n${NEGATIVES_LEAD}無臉的路人; 不自然的手部變形; no-name brand labels; 不要字幕; pas de sous-titres; Mouth movement, except when Pip says the locked line.\n`,
    );
    expect(markdown).not.toContain("None of these");
  });

  test("a long piece that restates its rules: every restatement is pointed to, and nothing is cut", () => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: repetitivePiece(),
      slots: { art_direction: null, cards: [], negatives: [] },
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    const { near_repeats, left_out } = built.prompt.model;
    const again = (from: string, words: string) =>
      near_repeats
        .filter((r) => r.from === from && r.text.includes(words))
        .flatMap((r) => r.again.map((a) => a.where));
    // An art-direction rule in the shots' camera, a continuity line in their
    // pictures, a card in their pictures and in a negative, the piece's
    // performance and sound in the beats.
    expect(again("piece.art_direction", "palette")).toHaveLength(8);
    expect(again("piece.continuity.space", "screen left")).toHaveLength(8);
    expect(again("piece.continuity.light", "Morning light")).toHaveLength(8);
    expect(again("piece.extra_cards.mochi", "collar")).toEqual([
      ...Array.from({ length: 8 }, (_, k) => `Shot ${k + 1}, picture`),
      "Negatives",
    ]);
    expect(again("piece.extra_cards.teapot", "spout")).toEqual(["Negatives"]);
    expect(again("piece.performance", "unimpressed")).toHaveLength(16);
    expect(again("piece.sound", "clock")).toHaveLength(9);
    expect(again("piece.sound", "clock").at(-1)).toBe("Negatives");
    // The ban in the sound and in the negatives stays in both, and is listed (D-88).
    expect(built.markdown.match(/no background music/gi)).toHaveLength(2);
    // A shot's summary of its beats, and its camera against its beat's.
    expect(again("scenes.scene-4.picture", "duck bumps")).toEqual(["Shot 4, action"]);
    expect(again("scenes.scene-4.camera", "locked off")).toEqual([
      "Shot 4, camera of its first beat",
    ]);
    // Only the cuts given by both their shots were left out.
    expect(left_out.map((l) => l.text)).toEqual(Array.from({ length: 7 }, () => "hard cut"));
    const page = sheet(built);
    expect(page).toContain("bungo cut none of them");
    expect(page).toContain('Again, as "a collar that comes off the grey cat": Negatives.');
    for (const r of near_repeats)
      for (const a of r.again) expect(built.markdown.toLowerCase()).toContain(a.text.toLowerCase());
  });

  test("a piece that says each thing once has no pointer", () => {
    expect(build().prompt.model.near_repeats).toEqual([]);
    expect(sheet(build())).not.toContain("Said more than once");
  });
});

describe("the final-pass copy (D-84)", () => {
  const draftOf = () => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit((doc) => {
        doc.scenes[0].on_screen = "BREAKFAST (screen-only)";
        doc.scenes[0].beats[0].performance =
          "Deadpan, cinematic, not angry; one slow blink at 2 s.";
        doc.scenes[1].beats[1].sound = "A hum, no music under it, 3 clicks.";
      }),
      slots: slots(),
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    return { draft: built.markdown, model: built.prompt.model };
  };
  const check = (change: (text: string) => string) => {
    const { draft, model } = draftOf();
    const text = change(draft);
    return { text, ...checkFinalPrompt({ draft, model, text }) };
  };
  const swap = (from: string, to: string) => (text: string) => {
    expect(text).toContain(from);
    return text.replace(from, to);
  };

  test("the draft itself, whole lines, whole sentences and whole parts of one out are cuts, each listed", () => {
    expect(check((text) => text)).toMatchObject({ problems: [], cuts: [] });
    const line = check(swap("- Pip sits on the counter, watching the toaster\n", ""));
    expect(line).toMatchObject({
      problems: [],
      cuts: [{ from: "- Pip sits on the counter, watching the toaster", to: null }],
    });
    for (const to of [
      "Deadpan, not angry; one slow blink at 2 s.",
      "Deadpan, cinematic, not angry.",
      "Deadpan, not angry.",
    ])
      expect(
        check(swap("Deadpan, cinematic, not angry; one slow blink at 2 s.", to)).problems,
        to,
      ).toEqual([]);
    expect(check(swap("captions or subtitles of any kind; ", "")).problems).toEqual([]);
  });

  test("anything added, reworded or moved is refused", () => {
    for (const change of [
      swap("one slow blink", "one quick blink"),
      swap("- From 3 s:", "- From 4 s:"),
      swap("- From 3 s: The lever", "- The lever"),
      swap("## Negatives", "- A bright new lamp.\n\n## Negatives"),
      swap("not angry", "angry"),
      swap("no music under it", "music under it"),
      swap("3 clicks", "clicks"),
      swap(NEGATIVES_LEAD, ""),
      swap("Deadpan, cinematic, not angry", "Not angry, deadpan"),
    ])
      expect(check(change).problems.length, change.toString()).toBeGreaterThan(0);
    const moved = check((text) => {
      const a = "- From 9 s: Silence; the toaster trembles.";
      const b = "- From 10.5 s: The toast launches.";
      return text.replace(a, "@").replace(b, a).replace("@", b);
    });
    expect(moved.problems.length).toBeGreaterThan(0);
  });

  test("a cut takes a whole sentence or a whole part of one, never a word out of a part that stays (D-85)", () => {
    for (const [from, to] of [
      ["- No dog. A cat.", "- A cat."],
      ["- A cat (grey) on the mat.", "- A cat on the mat."],
      [
        "- Camera: Wide shot, slow push in — Pip leaning closer.",
        "- Camera: Wide shot, slow push in.",
      ],
      ["- Camera: Wide shot, 35mm lens, slow push in", "- Camera: Wide shot, slow push in"],
      ["- From 3 s: The lever clicks down; Pip leans in.", "- From 3 s: Pip leans in."],
      ["  - Performance: 小灰全程面無表情。慢慢眨一次眼。", "  - Performance: 慢慢眨一次眼。"],
      ["- 中景，平視，暖光從窗戶進來，慢慢推近。", "- 中景，慢慢推近。"],
      ["- The 3.5 mm plug, a cup, a spoon", "- The 3.5 mm plug, a spoon"],
      ["- From 3 s: The lever clicks down.", "- From 3 s:"],
    ] as const)
      expect(isCutOf(from, to), to).toBe(true);
    for (const [from, to] of [
      // What both reviews gave: every one took a word out of a part that stays.
      ["- Pip cannot move.", "- Pip move."],
      ["- Cats cannot move.", "- Cats move."],
      ["- Neither paw touches the cup.", "- paw touches the cup."],
      ["- Two ducks walk in.", "- ducks walk in."],
      ["- The bell rings twice.", "- The bell rings."],
      ["- 兩隻鴨走進來。", "- 隻鴨走進來。"],
      ["- 小貓走兩步再轉身。", "- 小貓轉身。"],
      ["- Slow push in.", "- Slow push."],
      ["- A cinematic view of the table.", "- A view of the table."],
      ["- Action: Pip hardly moves.", "- Action: Pip moves."],
      ["- The left paw holds the cup", "- The paw holds the cup"],
      ["- Action: 小灰不動。", "- Action: 小灰動。"],
      ["- Action: Pip can't move.", "- Action: Pip move."],
      ["- Light at +2 EV.", "- Light at 2 EV."],
      ["- A slow blink at 2 s.", "- A slow blink."],
      ["- Le chat ne bouge pas.", "- Le chat bouge."],
      ["- Ⅻ ducks, ½ a cup", "- ducks, ½ a cup"],
      // A part whose words reach past it, and one that opens its sentence.
      ["- No dog, cat or bird walks in.", "- Cat or bird walks in."],
      ["- 不出現狗，貓，鳥。", "- 貓，鳥。"],
      ["- Never show: a dog; a cat", "- A cat"],
      ["- Banned here: a dog; a cat", "- A cat"],
      ["- Cats jump, except Pip.", "- Cats jump."],
      ["- If the bell rings, Pip jumps.", "- Pip jumps."],
      ["- A cup on the left, a spoon, a lid on the right", "- A cup on the left, a spoon"],
      ["- On the table, a cup, on the chair, a hat", "- On the chair, a hat"],
      ["- A cat (not the grey one) sits.", "- A cat sits."],
      ["- The cup falls (slowly (very)) down.", "- The cup falls) down."],
      ["- The left paw holds the cup, the right paw the lid", "- The left paw the lid"],
      // Two sentences stay two, and what is quoted stays whole.
      ["- No dogs. Cats walk in.", "- No dogs, cats walk in."],
      ["- No dogs, no birds. Cats walk in.", "- No dogs, cats walk in."],
      ['- A sign "Stop, thief" hangs.', '- A sign "Stop" hangs.'],
      ["- No St. Bernard walks in.", "- Bernard walks in."],
      ["  - Sound: a click", "- Sound: a click"],
    ] as const)
      expect(isCutOf(from, to), `${from} > ${to}`).toBe(false);
  });

  const timed = () => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit((doc) => {
        doc.piece.dialogue_lock.lines = [{ speaker: "Pip", line: "Not today.", at_seconds: 4 }];
        doc.scenes[1].dialogue = [];
        doc.scenes[0].dialogue = [{ speaker: "Pip", line: "Not today.", at_seconds: 4 }];
        doc.scenes[0].sound = {
          bed: "kitchen hum",
          music: null,
          cues: [
            { at: 4, sound: "a spring creaks", serves: "the lever" },
            { at: 5, sound: "a crumb lands", serves: "the toast" },
            { at: 5, sound: "a fly lands", serves: "the toast" },
          ],
        };
        doc.scenes[0].beats[1].performance = "One ear turns.";
      }),
      slots: slots(),
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    const { markdown: draft } = built;
    return {
      draft,
      of: (text: string) => checkFinalPrompt({ draft, model: built.prompt.model, text }),
    };
  };

  test("a line that gives a second goes only with everything under it (D-85)", () => {
    const { draft, of } = timed();
    const beat = /^- (From 3 s:) .*\n/m.exec(draft)?.[0] ?? "";
    expect(beat).not.toBe("");
    expect(draft).toContain("  - At 4 s:\n");
    // The beat's line alone: the line spoken under it would move to the beat before.
    const moved = of(draft.replace(beat, "")).problems.join("\n");
    expect(moved).toContain('lines that stood under it stay ("');
    expect(moved).toContain('to cut its words alone, leave "- From 3 s:"');
    // Its words alone may go.
    const bare = of(draft.replace(beat, "- From 3 s:\n"));
    expect(bare.problems).toEqual([]);
    expect(bare.cuts).toEqual([{ from: beat.trimEnd(), to: "- From 3 s:" }]);
    // A second two things share, with a spoken line under it, and without one.
    for (const group of ["  - At 4 s:\n", "  - At 5 s:\n"])
      expect(of(draft.replace(group, "")).problems.join("\n"), group).toContain(
        `"${group.trim().slice(2)}" is gone and 2 lines`,
      );
    expect(of(draft.replace(/  - At 5 s:\n    - .*\n    - .*\n/, "")).problems).toEqual([]);
    expect(of(draft.replace(/(  - At 5 s:\n)    - .*\n    - .*\n/, "$1")).problems).toEqual([
      '"At 5 s:" has nothing left under it.',
    ]);
    // A whole beat with the line spoken in it is never cut.
    const whole = draft.replace(/^- From 3 s:.*\n(?:  .*\n)+/m, "");
    expect(of(whole).problems.join("\n")).toContain("A spoken line or text on screen is never cut");
    // A heading holds its section the same way.
    expect(of(draft.replace("## Audio\n", "")).problems.join("\n")).toContain(
      '"## Audio" is gone and',
    );
  });

  test("no word alone, and no line with others under it, can go from a whole draft (D-85)", () => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: repetitivePiece(),
      slots: { art_direction: null, cards: [], negatives: [] },
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    const { model } = built.prompt;
    const lines = built.markdown.split("\n");
    const indent = (line = ""): number => (line.trim() === "" ? -1 : line.search(/\S/));
    const accepted: string[] = [];
    const refused = (text: string, what: string): void => {
      const { problems } = checkFinalPrompt({ draft: built.markdown, model, text });
      if (problems.length === 0) accepted.push(what);
    };
    for (const [n, line] of lines.entries()) {
      if (indent(lines[n + 1]) > indent(line) && indent(line) >= 0)
        refused(lines.filter((_, k) => k !== n).join("\n"), `the line "${line}"`);
      // The first two shots hold every kind of line; the rest repeat them.
      if (n > lines.findIndex((l) => l.startsWith("### Shot 3"))) continue;
      const words = line.split(" ");
      for (const [w, word] of words.entries())
        if (word !== "" && word !== "-")
          refused(
            lines
              .map((l, k) => (k === n ? words.filter((_, v) => v !== w).join(" ") : l))
              .join("\n"),
            `"${word}" of "${line}"`,
          );
    }
    expect(accepted).toEqual([]);
  });

  test("a cut never turns the draft's text into a heading, a list or a quote (D-85)", () => {
    const draft = [
      "One video of 4 seconds: one continuous take, no cut.",
      "",
      "## Shots",
      "",
      "### Shot 1 (0–4 s)",
      "",
      "- A placard. ## Breakfast",
      "- A sign; > this way",
      "- A list. - One cup",
      "",
    ].join("\n");
    const model = {
      opening: "",
      sections: [
        {
          key: "shots" as const,
          title: "Shots",
          parts: [],
          shots: [
            {
              title: "Shot 1 (0–4 s)",
              scene: "scene-1",
              seconds: [0, 4] as [number, number],
              parts: ["A placard. ## Breakfast", "A sign; > this way", "A list. - One cup"].map(
                (text) => ({ from: "x", text }),
              ),
            },
          ],
        },
      ],
      left_out: [],
      near_repeats: [],
    };
    const of = (from: string, to: string) =>
      checkFinalPrompt({ draft, model, text: draft.replace(from, to) }).problems.join("\n");
    expect(of("", "")).toBe("");
    expect(of("- A placard. ## Breakfast", "- A placard.")).toBe("");
    for (const [from, to] of [
      ["- A placard. ## Breakfast", "- ## Breakfast"],
      ["- A sign; > this way", "- > this way"],
      ["- A list. - One cup", "- - One cup"],
    ] as const)
      expect(of(from, to), to).toContain("now opens with a mark that makes a heading");
    // The review's own case took a word out of a part, which is no cut any more.
    expect(isCutOf("- Placard ## Breakfast", "- ## Breakfast")).toBe(false);
  });

  test("a spoken line, text on screen, the anchor, a card, the opening and a shot's heading are never cut", () => {
    for (const [from, what] of [
      ['  - Pip at 8 s: "Not today, toaster."\n', "A spoken line or text on screen"],
      ["- On screen: BREAKFAST\n", "A spoken line or text on screen"],
      ["- Flat colour, thick ink outlines, a cream palette.\n", "The person's anchor"],
      ['  - Expression "deadpan": half-closed eyes, flat mouth\n', "A card"],
      ["One video of 12 seconds, 2 shots.\n", "The opening sentence"],
      ["### Shot 2 (7–12 s)\n", "A shot's heading"],
      ["- No narration.\n", "The rule on what is spoken"],
    ] as const)
      expect(check(swap(from, "")).problems.join("\n"), from).toContain(`${what} is never cut`);
    // A part of one is no more allowed than all of it.
    expect(check(swap("thick ink outlines, ", "")).problems.join("\n")).toContain("never cut");
  });

  test("a section is never cut whole, and its heading never stands alone (D-86)", () => {
    const { draft } = draftOf();
    const negatives = draft.slice(draft.indexOf("\n## Negatives"));
    expect(check((text) => text.replace(negatives, "\n")).problems.join("\n")).toContain(
      'The section "## Negatives" is gone.',
    );
    expect(check((text) => text.replace(negatives, "\n## Negatives\n")).problems).toEqual([
      '"## Negatives" has nothing left under it.',
    ]);
    // The art direction too, where the person set no anchor.
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: repetitivePiece(),
      slots: { art_direction: null, cards: [], negatives: [] },
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    const text = built.markdown.replace(/## Art direction\n[^#]*/, "");
    expect(
      checkFinalPrompt({ draft: built.markdown, model: built.prompt.model, text }).problems,
    ).toEqual([
      'The section "## Art direction" is gone. A pass cuts in a section, never the whole of it: keep what it says that nothing else does, or its most exact line.',
    ]);
  });

  test("a running camera move keeps every beat it counts (D-86)", () => {
    const of = (through: number, drop: RegExp, withMove = false) => {
      const built = buildVideoPrompt({
        story: "a-story",
        rewrite: { id: "rewrite-1", style: "short-gag" },
        script: edit((doc) => {
          doc.scenes[0].beats = [
            {
              seconds: [0, 1],
              action: "Pip stares.",
              camera: "Slow push in",
              camera_through: through,
              performance: "Deadpan.",
            },
            { seconds: [1, 3], action: "Ears turn." },
            { seconds: [3, 5], action: "The lever trembles." },
            { seconds: [5, 7], action: "A crumb falls.", camera: "Whip pan left" },
          ];
        }),
        slots: slots(),
        label: null,
      });
      if (!built.ok) throw new Error(built.problems.join("; "));
      let text = built.markdown.replace(drop, "");
      expect(text).not.toBe(built.markdown);
      if (withMove) text = text.replace(/ {2}- Camera, on through .*\n/, "");
      return checkFinalPrompt({ draft: built.markdown, model: built.prompt.model, text }).problems;
    };
    expect(of(1, /- From 1 s: .*\n/).join("\n")).toContain(
      '"From 1 s: Ears turn." is gone, and the camera move "Camera, on through the next beat: Slow push in." counts it',
    );
    expect(of(2, /- From 1 s: .*\n/)).toHaveLength(1);
    expect(of(2, /- From 3 s: .*\n/).join("\n")).toContain("on through the next 2 beats");
    // A beat it does not count may go, and so may one it counts when the move goes too.
    expect(of(1, /- From 3 s: .*\n/)).toEqual([]);
    expect(of(1, /- From 1 s: .*\n/, true)).toEqual([]);
  });

  test("what is never cut is compared as it is written, its signs too (D-86)", () => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit((doc) => {
        doc.scenes[0].on_screen = "FREEZER LOG\n- 2 °C\n- 4 °C\nend of log";
        const line = "Read it:\n- 3 below\n> now";
        doc.piece.dialogue_lock.lines = [{ speaker: "Pip", line, at_seconds: 8 }];
        doc.scenes[1].dialogue = [{ speaker: "Pip", line, at_seconds: 1 }];
        doc.scenes[0].beats[0].performance = "Pip shivers.\n- 5 degrees of tilt\nThen still.";
        doc.scenes[0].beats[1].action = "The lever clicks down.";
      }),
      slots: slots(),
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    const of = (from: string, to: string) => {
      expect(built.markdown).toContain(from);
      return checkFinalPrompt({
        draft: built.markdown,
        model: built.prompt.model,
        text: built.markdown.replace(from, to),
      });
    };
    expect(of("- 2 °C", "- 2 °C")).toEqual({ problems: [], cuts: [] });
    for (const [from, to] of [
      ["- 2 °C", "-2 °C"],
      ["- 4 °C", "-4 °C"],
      ["- 2 °C", "2 °C"],
      ["- 3 below", "-3 below"],
      ["> now", "now"],
      ["FREEZER LOG", "FREEZER  LOG"],
      ["- 5 degrees", "-5 degrees"],
    ] as const)
      expect(of(from, to).problems.length, to).toBeGreaterThan(0);
    // The blank lines inside such a text are its own (D-87).
    const spaced = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: edit((doc) => {
        const line = "On your marks.\n\nGo!";
        doc.piece.dialogue_lock.lines = [{ speaker: "Pip", line, at_seconds: 8 }];
        doc.scenes[1].dialogue = [{ speaker: "Pip", line, at_seconds: 1 }];
        doc.scenes[0].on_screen = "MENU\n\n- toast\n\n- tea";
        doc.scenes[0].beats[0].performance = "Still.\n\nThen a blink.";
      }),
      slots: slots(),
      label: null,
    });
    if (!spaced.ok) throw new Error(spaced.problems.join("; "));
    const blanks = (from: string, to: string) => {
      expect(spaced.markdown).toContain(from);
      return checkFinalPrompt({
        draft: spaced.markdown,
        model: spaced.prompt.model,
        text: spaced.markdown.replace(from, to),
      }).problems.length;
    };
    for (const [from, to] of [
      ["marks.\n\n", "marks.\n"],
      ["marks.\n\n", "marks.\n\n\n"],
      ["MENU\n\n", "MENU\n"],
      ["- toast\n\n", "- toast\n"],
      ["- toast\n\n", "- toast\n\n\n"],
    ] as const)
      expect(blanks(from, to), JSON.stringify([from, to])).toBeGreaterThan(0);
    // Between two lines of the prompt, and in a text that may be cut, they are only the page's.
    expect(blanks("\n\n## Audio\n\n", "\n## Audio\n")).toBe(0);
    expect(blanks("- On screen: MENU", "\n- On screen: MENU")).toBe(0);
    expect(blanks("Still.\n\n", "Still.\n")).toBe(0);
    // A text's last line after a list of its own stays with that text: the beat's line is not cut from it.
    expect(of("- Action: Pip stares at the toaster.\n", "").problems.length).toBeGreaterThan(0);
    const beat = /- From 3 s: .*\n/.exec(built.markdown)?.[0] ?? "";
    expect(of(beat, "").problems.length).toBeGreaterThan(0);
  });

  test("quoted text is never split, in any of the marks that quote it (D-86)", () => {
    for (const [from, to] of [
      ["- A sign reads 'Tea, toast, and cake'.", "- A sign reads 'Tea, and cake'."],
      ["- A sign reads ‘Tea, toast, and cake’.", "- A sign reads ‘Tea, and cake’."],
      ["- A sign ‘Stop, thief’ hangs.", "- A sign ‘Stop."],
      ["- A sign 'Stop, thief' hangs.", "- A sign 'Stop."],
      ["- A sign « Stop, thief » hangs.", "- A sign « Stop."],
      ["- 牌子寫著【停，小偷】。", "- 牌子寫著【停。"],
      [
        "- A sign ‘Don’t stop, the cats’ toys, please’ hangs.",
        "- A sign ‘Don’t stop, please’ hangs.",
      ],
      ["- A sign „Stop, thief“ hangs.", "- A sign „Stop."],
      ["- 「甲「乙」，丙，丁」掛著。", "- 「甲「乙」，丁」掛著。"],
      // Next to a script without apostrophes a single quote is a quote (D-87).
      ["- 牌子寫著‘茶，吐司，蛋糕’。", "- 牌子寫著‘茶，蛋糕’。"],
      ["- 牌子上寫著‘停，小偷，快跑’掛在門口。", "- 牌子上寫著‘停，快跑’掛在門口。"],
      ["- 牌子上寫著'停，小偷，快跑'掛在門口。", "- 牌子上寫著'停，快跑'掛在門口。"],
      ["- 看板に‘茶、パン、卵’とある。", "- 看板に‘茶、卵’とある。"],
      ["- 간판에 ‘차, 빵, 알’이 있다.", "- 간판에 ‘차, 알’이 있다."],
      ["- A sign reads‘Tea, toast, cake’now.", "- A sign reads‘Tea, cake’now."],
      // Spaces inside the marks, and a mark against a number or a letter (D-88).
      ["- 牌子上寫著‘ 茶，吐司，蛋糕 ’掛在門口。", "- 牌子上寫著‘ 茶，蛋糕 ’掛在門口。"],
      ["- 牌子上寫著' 茶，吐司，蛋糕 '掛在門口。", "- 牌子上寫著' 茶，蛋糕 '掛在門口。"],
      ["- A sign reads ' Tea, toast, cake ' there.", "- A sign reads ' Tea, cake ' there."],
      ["- A sign reads ‘ Tea, toast, cake ’ there.", "- A sign reads ‘ Tea, cake ’ there."],
      ["- 牌子寫著'停，小偷，快跑'3次。", "- 牌子寫著'停，快跑'3次。"],
      ["- 牌子寫著‘停，小偷，快跑’3次。", "- 牌子寫著‘停，快跑’3次。"],
      ["- 牌子寫著'停，小偷，快跑'OK。", "- 牌子寫著'停，快跑'OK。"],
      [
        "- A sign 'the cats' bowl, a 'big' tea, toast' hangs.",
        "- A sign 'the cats' bowl, a 'big' tea.",
      ],
      ['- A 5" tile, a sign "Tea, toast, cake".', '- A 5" tile, a sign "Tea, cake".'],
      // The longest quote that is plausible, when a mark inside it may be an apostrophe (D-89).
      ["- 牌子寫著‘Kids’ club, tea, toast’3次。", "- 牌子寫著‘Kids’ club, toast’3次。"],
      ["- 牌子寫著'Kids' club, tea, toast'3次。", "- 牌子寫著'Kids' club, toast'3次。"],
      ["- A sign ‘Kids’, tea, toast’ hangs.", "- A sign ‘Kids’, toast’ hangs."],
      ["- A sign ‘Rock ’n’ roll, tea, toast’3 hangs.", "- A sign ‘Rock ’n’ roll, toast’3 hangs."],
      ["- A sign ‘Goin’ home, tea, toast’now.", "- A sign ‘Goin’ home, toast’now."],
      ["- A sign ‘A ‘b’ c, ‘d’ e, f, g’ hangs.", "- A sign ‘A ‘b’ c, ‘d’ e, g’ hangs."],
      ["- A sign ‘Fish’, the dogs’ tea, toast’ hangs.", "- A sign ‘Fish’, toast’ hangs."],
      ["- A sign ‘A ‘b’, the dogs’ tea, f, g’ hangs.", "- A sign ‘A ‘b’, the dogs’ tea, g’ hangs."],
      ["- A sign ‘Don’t stop, thief, please", "- A sign ‘Don’t stop, please"],
    ] as const)
      expect(isCutOf(from, to), to).toBe(false);
    // An apostrophe quotes nothing, and what stands between two quotes may still go.
    for (const [from, to] of [
      [
        "- The cat's ear turns, the dog's tail wags, a cup tips.",
        "- The cat's ear turns, a cup tips.",
      ],
      ["- The cats' bowl, the dogs' bowl, a cup", "- The cats' bowl, a cup"],
      ["- A sign 'Tea', a cup, a sign 'Cake'", "- A sign 'Tea', a sign 'Cake'"],
      ["- A sign 'Tea, toast' hangs. A cup.", "- A cup."],
      // A plural's mark after a quote that has closed opens nothing again (D-90).
      [
        "- The cup says 'hot', a lid rattles, the dogs' bowl spins.",
        "- The cup says 'hot', the dogs' bowl spins.",
      ],
      [
        "- The cup says ‘hot’, a lid rattles, the dogs’ bowl spins.",
        "- The cup says ‘hot’, the dogs’ bowl spins.",
      ],
      [
        "- A sign ‘Tea’ hangs, a cup tips, Pip’s paw waits.",
        "- A sign ‘Tea’ hangs, Pip’s paw waits.",
      ],
    ] as const)
      expect(isCutOf(from, to), to).toBe(true);
  });

  test("a letter changes its case only where a cut makes it open a sentence (D-88)", () => {
    for (const [from, to] of [
      ["- The needle moves, mA scale glowing.", "- The needle moves, MA scale glowing."],
      ["- The needle moves, mA scale glowing.", "- the needle moves, mA scale glowing."],
      ["- The needle moves. mA scale glowing.", "- The needle moves. MA scale glowing."],
      ["- The needle moves. A cup. Pip waits.", "- The needle moves. pip waits."],
      ["- The needle, a cup, mA scale glowing.", "- The needle, MA scale glowing."],
      ["- A cup tips, The End glows.", "- the End glows."],
      ["- mA scale (old) glowing.", "- MA scale glowing."],
    ] as const)
      expect(isCutOf(from, to), to).toBe(false);
    for (const [from, to] of [
      ["- The needle moves, the scale glows.", "- The needle moves."],
      ["- A cup tips. Slowly, the door opens.", "- A cup tips."],
      ["- The needle moves. A cup. Pip waits.", "- The needle moves. Pip waits."],
      ["- (Softly) the door opens.", "- The door opens."],
    ] as const)
      expect(isCutOf(from, to), to).toBe(true);
  });

  test('a common Chinese word with a "no" in its writing only ties no part to its sentence (D-86)', () => {
    for (const [from, to] of [
      ["- 桌面乾淨，光線非常柔和，杯子在旁。", "- 桌面乾淨，杯子在旁。"],
      ["- 桌面乾淨，特別亮的不鏽鋼水壺，杯子在旁。", "- 桌面乾淨，杯子在旁。"],
      ["- 桌面乾淨，一台無線電，杯子在旁。", "- 桌面乾淨，杯子在旁。"],
      ["- 桌面干净，两只鸭子，杯子在旁。", "- 桌面干净，杯子在旁。"],
    ] as const)
      expect(isCutOf(from, to), from).toBe(true);
    for (const [from, to] of [
      ["- 桌面乾淨，並非常見的杯子，盤子在旁。", "- 桌面乾淨，盤子在旁。"],
      ["- 桌面乾淨，無線條，盤子在旁。", "- 桌面乾淨，盤子在旁。"],
      ["- 桌面乾淨，這只能看見，盤子在旁。", "- 桌面乾淨，盤子在旁。"],
      ["- 桌面乾淨，不特別亮，盤子在旁。", "- 桌面乾淨，盤子在旁。"],
    ] as const)
      expect(isCutOf(from, to), from).toBe(false);
  });

  test("a long repetitive draft comes down by a third with cuts alone", () => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script: repetitivePiece(),
      slots: { art_direction: null, cards: [], negatives: [] },
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    const text = built.markdown
      .replace(/^- The grey cat with the folded left ear.*\n/gm, "")
      .replace(/ Morning light from the window on the right, warm cream.*$/gm, "")
      .replace(/^  - Camera: Locked-off frame.*\n/gm, "")
      .replace(/^  - Performance: Mochi's face stays flat.*\n/gm, "")
      .replace(/Still the same flat, unimpressed face; one slow blink/g, "One slow blink")
      .replace(/^  - Sound: The clock ticking.*\n/gm, "")
      .replace("a collar that comes off the grey cat; a teapot without the chipped spout; ", "");
    const { problems, cuts } = checkFinalPrompt({
      draft: built.markdown,
      model: built.prompt.model,
      text,
    });
    expect(problems).toEqual([]);
    expect(cuts).toHaveLength(49);
    expect(text.length / built.markdown.length).toBeLessThan(0.67);
  });
});

describe("the target: Kling 4.5 text to video (D-83)", () => {
  const warned = (input: Partial<Parameters<typeof targetWarnings>[0]>) =>
    targetWarnings({
      seconds: 45,
      markdown: "a".repeat(5000),
      label: "Kling 4.5",
      stage: "draft",
      again: "run the commands",
      ...input,
    }).map((w) => w.person);

  test("a piece under 3 s is told, and is not within what the target takes (D-88)", () => {
    const at = (seconds: number) =>
      targetWarnings({
        seconds,
        markdown: "x".repeat(5000),
        label: null,
        stage: "draft",
        again: "",
      });
    expect(at(3)).toEqual([]);
    expect(at(2).map((w) => w.person)).toEqual([
      "The piece runs 2 s, and Kling 4.5 makes at least 3 s in one request. Make it longer, or make it as part of another piece.",
    ]);
    expect(withinTarget(2, "x").seconds).toBe(false);
    expect(withinTarget(3, "x").seconds).toBe(true);
    expect(withinTarget(45, "x").seconds).toBe(true);
  });

  test("a piece of 45 s is fine, a longer one is told", () => {
    expect(warned({})).toEqual([]);
    expect(warned({ seconds: 45.5 })).toEqual([
      "The piece runs 45.5 s, and Kling 4.5 makes at most 45 s in one request. Shorten it, or make it as more than one piece.",
    ]);
  });

  test("the prompt limit counts English and other characters together", () => {
    expect(VIDEO_TARGET.max_chars).toEqual({ english: 52000, other: 22000 });
    expect(targetShare("a".repeat(26000) + "貓".repeat(11000))).toEqual({
      english: 26000,
      other: 11000,
      share: 1,
    });
    const over = (markdown: string) => warned({ markdown }).some((w) => w.includes("prompt limit"));
    expect(over("a".repeat(52000))).toBe(false);
    expect(over("a".repeat(52001))).toBe(true);
    expect(over("貓".repeat(22000))).toBe(false);
    expect(over("貓".repeat(22001))).toBe(true);
    expect(over("a".repeat(26000) + "貓".repeat(11000))).toBe(false);
    expect(over("a".repeat(26001) + "貓".repeat(11000))).toBe(true);
  });

  test("the length aimed for is a guide in characters, told whatever the person's own limit is", () => {
    const told = (n: number, max?: number) =>
      warned({
        markdown: "貓".repeat(n),
        ...(max ? { max_chars: { characters: max, from: "the setting" } } : {}),
      });
    expect(told(4000)).toEqual([]);
    expect(told(7000)).toEqual([]);
    expect(told(3999)[0]).toContain("has 3,999 characters, under the 4,000 to 7,000 aimed for");
    expect(told(7001)[0]).toContain("has 7,001 characters, over the 4,000 to 7,000 aimed for");
    // A style's own limit never silences the guide, and both make one warning.
    expect(told(12274, 15000)).toHaveLength(1);
    expect(told(12274, 15000)[0]).toContain("has 12,274 characters, over the 4,000 to 7,000");
    expect(told(12274, 15000)[0]).not.toContain("15,000");
    expect(told(12274, 9000)).toHaveLength(1);
    expect(told(12274, 9000)[0]).toContain(
      "over the 4,000 to 7,000 aimed for (a guide, not a limit) and the 9,000 you set.",
    );
    expect(told(6000, 5000)[0]).toContain("has 6,000 characters, over the 5,000 you set.");
    // The guide is told whatever the person set, under it too (D-85).
    expect(told(1500, 2000)).toHaveLength(1);
    expect(told(1500, 2000)[0]).toContain("has 1,500 characters, under the 4,000 to 7,000");
    expect(told(3000, 4000)[0]).toContain("under the 4,000 to 7,000");
  });

  test("nothing past what the target takes is called ready to paste (D-86)", () => {
    const of = (seconds: number, markdown: string) =>
      warned({ seconds, markdown, stage: "final" }).join("\n");
    expect(of(45, "a".repeat(7001))).toContain("You can paste it as it is.");
    const dry = targetWarnings({
      seconds: 45,
      markdown: "a".repeat(7001),
      label: null,
      stage: "final",
      dry_run: true,
      again: "again",
    });
    expect(dry[0]?.person).toContain("You can paste it as it is once it is filed.");
    const long = of(45, "貓".repeat(22001));
    expect(long).toContain("It has to be shorter before it is pasted.");
    expect(long).not.toContain("You can paste it as it is.");
    expect(of(46, "a".repeat(7001))).not.toContain("You can paste it as it is.");
  });

  test("the warning names the steps to a shorter prompt, in the agent's words and in the person's", () => {
    const of = (stage: "draft" | "final") =>
      targetWarnings({
        seconds: 45,
        markdown: "a".repeat(7001),
        label: null,
        stage,
        max_chars: { characters: 6000, from: "script_types" },
        again: "record it with bungo feel, then bungo rewrite --from-rewrite r",
      });
    const [draft] = of("draft");
    expect(draft?.agent).toContain("First make the final pass (bungo --skill video-prompt).");
    expect(draft?.agent).toContain("bungo feel, then bungo rewrite --from-rewrite r");
    expect(draft?.agent).toContain("the 6,000 your person set (script_types)");
    expect(draft?.person).toContain("First the final pass cuts what is said twice.");
    expect(draft?.person).toContain("the 6,000 you set");
    expect(draft?.person).not.toMatch(/bungo|your person/);
    const [final] = of("final");
    expect(final?.agent).toContain("The final-pass copy has 7,001 characters");
    expect(final?.agent).toContain("after the final pass. Cuts alone will not do it: record it");
  });

  test("a label that names another target is told, never obeyed", () => {
    for (const label of ["Kling 4.5", "kling v4.5 Preview", "Kling Video 4.5", null])
      expect(warned({ label }), String(label)).toEqual([]);
    for (const label of ["another model", "Kling 4.0", "Kling 4.50"])
      expect(warned({ label })[0], label).toContain(
        "bungo writes video prompts for Kling 4.5 text to video only",
      );
  });
});
