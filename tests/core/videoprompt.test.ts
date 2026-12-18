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
import { checkFinalPrompt } from "../../src/core/finalprompt.ts";
import { expressionReader, negativeSentence, sentencesOf } from "../../src/core/videoprose.ts";
import {
  COMEDY_ANCHOR,
  COMEDY_CARD,
  comedyPiece,
  detailedPiece,
  repetitivePiece,
  timedPiece,
} from "./video-fixtures.ts";
import {
  alignmentMarkdown,
  sameKey,
  type AlignmentInput,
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

/** The three headers of the target's template, the only lines of the model prompt that are no prose (D-95). */
const MODEL_HEADERS = ["[Overall Settings]", "[Sequence of Events]", "[Audio]"];

/** What of a model prompt is no prose: its headers, and any line that a mark would make a heading, a list or a quote. */
function structure(markdown: string): string[] {
  return markdown
    .split(/\r\n|\r|\n/)
    .filter((line) => /^\s*(?:\[|#|[-*+>]\s|\d+[.)]\s)/.test(line));
}

/** The line of a model prompt that is its n-th shot. */
function shotLine(markdown: string, n: number): string {
  return markdown.split("\n").filter((line) => /^\d+–\d+ s：/u.test(line))[n - 1] ?? "";
}

/** The last line of a model prompt: what must not appear. */
const lastLineOf = (markdown: string): string => markdown.trimEnd().split("\n").at(-1) ?? "";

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
    // The model prompt has the target's own blocks (D-82, D-95), none of them for people.
    expect(structure(built.markdown)).toEqual(MODEL_HEADERS);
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
    expect(built.markdown).toContain("畫面上有文字「BREAKFAST, DAY 40」。");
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

  test("text of several lines is one line of the prompt, and no list or heading (D-68, D-95)", () => {
    const given = slots();
    const built = build(piece(), {
      ...given,
      art_direction: given.art_direction
        ? { ...given.art_direction, text: "Flat colour.\n## Not a heading\nThick ink outlines." }
        : null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(built.markdown).toContain("Flat colour. Not a heading, Thick ink outlines.");
    expect(structure(built.markdown)).toEqual(MODEL_HEADERS);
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
    if (!built.ok) throw new Error(built.problems.join("; "));
    expect(built.markdown).toContain("畫面上有文字「OPEN; SHUT.」");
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
    // 4.1 - 1 is 3.0999999999999996, and 4.1 - 2 is 2.0999999999999996.
    for (const [start, locked, own] of [
      [1, 4.1, 3.1],
      [2, 4.1, 2.1],
    ] as const) {
      const built = twoAtOnce(start, locked, own);
      expect(built.feasibility, `${start}`).toEqual([]);
      expect(built.markdown).not.toContain("have 0 s");
    }
  });

  test("lines that start together and do not fit are still one warning, with the time to the scene's end", () => {
    const built = assemble((doc) => {
      doc["piece"]["total_seconds"] = 4;
      doc["piece"]["punchline"]["seconds"] = [1, 4];
      doc["piece"]["dialogue_lock"] = {
        no_narration: false,
        lines: [
          {
            speaker: "Narrator",
            line: "toast again never morning lever toast again never morning lever.",
            at_seconds: 1.4,
          },
          { speaker: "Pip", line: "Hm.", at_seconds: 1.4 },
        ],
      };
      doc["scenes"] = [
        {
          id: "scene-1",
          picture: "Pip at the counter",
          voiceover: null,
          timing_seconds: 1,
          on_screen: null,
          beats: [{ seconds: [0, 1], action: "Pip waits.", camera: "Locked off wide" }],
        },
        {
          id: "scene-2",
          picture: "Pip at the counter",
          voiceover: "toast again never morning lever toast again never morning lever.",
          timing_seconds: 3,
          on_screen: null,
          dialogue: [{ speaker: "Pip", line: "Hm.", at_seconds: 0.4 }],
          beats: [
            {
              seconds: [0, 3],
              action: "Pip waits.",
              camera: "Locked off wide",
              performance: "Deadpan.",
            },
          ],
        },
      ];
    });
    expect(built.feasibility).toHaveLength(1);
    expect(built.feasibility[0]).toContain("2 lines start together at 1.4 s in scene scene-2");
    expect(built.feasibility[0]).toContain("and have 2.6 s to the end of its scene");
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
      expect(structure(result.markdown), JSON.stringify(text)).toEqual(MODEL_HEADERS);
      expect(result.markdown).not.toContain("\r");
      expect(result.markdown).toContain("Blue, 0. Place, Or green.");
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
      // The three headers, and no line more than the same piece has with a plain word there (D-95).
      expect(structure(result.markdown), JSON.stringify(text)).toEqual(MODEL_HEADERS);
      expect(result.markdown.split(/\r\n|\r|\n/), JSON.stringify(text)).toHaveLength(13);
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
      expect(structure(result.markdown), JSON.stringify(label)).toEqual(MODEL_HEADERS);
    }
    // Text that only looks like a marker is left as written.
    const plain = built((doc) => {
      doc["piece"]["art_direction"] = "Shot #2 of 3 - keep it - warm\nC# and F# notes";
    });
    expect(plain.markdown).toContain("Shot #2 of 3 - keep it - warm, C# and F# notes.");
  });

  test("a scene lasts a whole number of seconds; a beat may end on a decimal, which it says under them (D-95, D-99)", () => {
    const of = (seconds: unknown, total: number) =>
      videoScriptProblems(
        edit((doc) => {
          doc["piece"]["total_seconds"] = total;
          doc["piece"]["punchline"]["seconds"] = [9, total];
          doc["scenes"][1]["timing_seconds"] = seconds;
          doc["scenes"][1]["beats"][2]["seconds"] = [3.5, Number(seconds)];
        }),
        MODE,
      );
    for (const whole of [5, "5", 6]) expect(of(whole, 7 + Number(whole)), `${whole}`).toEqual([]);
    for (const [seconds, mend] of [
      [5.5, "Make it 5 or 6"],
      ["5.5", "Make it 5 or 6"],
      [5.0000004, "Make it 5 or 6"],
    ] as const) {
      const problems = of(seconds, 7 + Number(seconds));
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(
        `scenes[1].timing_seconds is ${seconds}; in a single-shot video prompt a scene lasts a whole number of seconds`,
      );
      expect(problems[0]).toContain(mend);
    }
    // A script outside the mode keeps its decimals.
    const plain = edit((doc) => {
      doc["piece"]["total_seconds"] = 12.5;
      doc["scenes"][1]["timing_seconds"] = 5.5;
      doc["scenes"][1]["beats"][2]["seconds"] = [3.5, 5.5];
    });
    expect(videoScriptProblems(plain).join()).not.toContain("whole number of seconds");
    const { markdown } = built(() => {});
    expect(markdown).toContain("9–10.5 s，Silence; the toaster trembles.");
    expect(markdown.match(/^\d+–\d+ s：/gmu)).toEqual(["0–7 s：", "7–12 s："]);
  });

  test("a scene marks at most one beat as its keyframe, and it starts on a whole second (D-95)", () => {
    const of = (change: (beats: Record<string, any>[]) => void) =>
      videoScriptProblems(
        edit((doc) => change(doc["scenes"][1]["beats"])),
        MODE,
      ).join("\n");
    expect(of((beats) => (beats[1]!["keyframe"] = true))).toBe("");
    expect(of((beats) => (beats[1]!["keyframe"] = null))).toBe("");
    expect(of((beats) => (beats[1]!["keyframe"] = "yes"))).toContain(
      "keyframe must be true, false or null",
    );
    expect(of((beats) => (beats[2]!["keyframe"] = true))).toContain(
      "is the scene's keyframe and starts at 3.5 s; the model is told its second, so it starts at a whole one. Move its start to 4 s",
    );
    expect(
      of((beats) => {
        beats[0]!["keyframe"] = true;
        beats[1]!["keyframe"] = true;
      }),
    ).toContain("marks 2 beats as its keyframe (0, 1); a scene has at most one");
    // Its second is the piece's, as the shots' are.
    const { markdown } = built((doc) => (doc["scenes"][1]["beats"][1]["keyframe"] = true));
    expect(shotLine(markdown, 2)).toContain("第 9 秒，Silence; the toaster trembles.");
    // The first beat starts with its shot, whose line already says when.
    const first = built((doc) => (doc["scenes"][1]["beats"][0]["keyframe"] = true));
    expect(first.markdown).not.toMatch(/第 \d+ 秒/u);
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
      d["piece"]["total_seconds"] = 6;
      d["piece"]["punchline"]["seconds"] = [4, 6];
      d["piece"]["dialogue_lock"] = {
        no_narration: false,
        lines: [
          { speaker: "Narrator", line: "The toaster has plans.", at_seconds: 1.6 },
          { speaker: "Pip", line: "Not today, toaster.", at_seconds: 1.6 },
        ],
      };
      d["scenes"][0]["timing_seconds"] = 1;
      d["scenes"][0]["beats"] = [
        {
          seconds: [0, 1],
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
    const narration = full(built).indexOf('1.6 s · narration: "The toaster has plans."');
    const line = full(built).indexOf('1.6 s · Pip: "Not today, toaster."');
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
    (doc as any)["piece"]["dialogue_lock"]["lines"][0]["at_seconds"] = 1.6000004;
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

  test("the model prompt is the target's template: settings, one line a shot, audio, negatives (D-82, D-95)", () => {
    expect(build().markdown).toBe(
      `[Overall Settings]
12 秒，16:9，2 個鏡頭，鏡頭之間硬切。Flat colour, thick ink outlines, a cream palette. This piece adds: a warm morning kitchen, steam in the backlight. Pip is deadpan throughout; the toaster does all the moving.
角色：Pip, a small grey cat，round, short-legged, one white sock on the left forepaw. 道具：the chrome toaster，two slots, one dent.

[Sequence of Events]
0–7 s：cut in from black. 全景，鎖定機位。0–3 s，Insert on the toaster's dent. 35mm 鏡頭, the whole counter in frame. 深焦; Pip and the toaster both sharp. soft window light from frame right. Pip sits on the counter, watching the toaster. 0–3 s，Pip stares at the toaster. Half-closed eyes, flat mouth; one slow blink at 2 s. 3–7 s，The lever clicks down; Pip leans in. a click.
7–12 s：硬切，on the click. 7–9 s，鏡頭緩慢推近。The toaster fires; toast flies. 7–9 s，Pip speaks to the toaster. 8 s，Pip說："Not today, toaster." 9–10.5 s，Silence; the toaster trembles. Anticipation: the toaster crouches on its springs. 10.5–12 s，The toast launches. 10.5–12 s，Crash zoom onto Pip's face. Pip does not flinch; hold.

[Audio]
Room tone of a quiet kitchen; no music until the beat. 沒有旁白，只說上面引號裡的台詞。

不要字幕。不要 a second cat.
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

  test("a second is written for each shot, in whole ones, and for each beat, move and line under it (D-95, D-99, D-101)", () => {
    const seconds = (markdown: string) =>
      markdown.match(/\d+(?:\.\d+)?(?:–\d+(?:\.\d+)?)? s(?![A-Za-z])/gu);
    const { markdown } = build((doc) => (doc.scenes[0].beats[0].performance = "Still."));
    // The shot, its first beat's move, each beat, the line, and the last beat's move.
    expect(seconds(markdown)).toEqual([
      "0–7 s",
      "0–3 s",
      "0–3 s",
      "3–7 s",
      "7–12 s",
      "7–9 s",
      "7–9 s",
      "8 s",
      "9–10.5 s",
      "10.5–12 s",
      "10.5–12 s",
    ]);
    // Beats on whole seconds say theirs too; the lines that open a shot stay whole.
    const whole = build((doc) => {
      doc.scenes[0].beats[0].performance = "Still.";
      doc.scenes[1].beats[1].seconds = [2, 4];
      doc.scenes[1].beats[2].seconds = [4, 5];
    });
    expect(seconds(whole.markdown)?.slice(4)).toEqual([
      "7–12 s",
      "7–9 s",
      "7–9 s",
      "8 s",
      "9–11 s",
      "11–12 s",
      "11–12 s",
    ]);
    expect(whole.markdown.match(/^\S+ s：/gmu)).toEqual(["0–7 s：", "7–12 s："]);
  });

  test("a move in the shot and in its one beat without another camera, a cut in two shots, and a state carried over are each said once, and the sheet lists them", () => {
    const built = build((doc) => {
      doc.scenes[1].camera = scene2Camera;
      doc.scenes[1].beats[0].camera = "slow push in";
      doc.scenes[1].beats[1].camera = "Insert on the dent";
      doc.scenes[0].state = { start: "Lever up", end: "Toast down in the slots" };
      doc.scenes[1].state = { start: "Toast down in the slots.", end: "Toast in the sink" };
    });
    const second = shotLine(built.markdown, 2);
    expect(second).toMatch(/^7–12 s：硬切，on the click\. 中景。7–9 s，鏡頭緩慢推近。/u);
    // A camera's reason is for the person, never for the model (D-95).
    expect(built.markdown).not.toContain("leaning closer");
    expect(second).not.toContain("Toast down in the slots");
    expect(shotLine(built.markdown, 1)).toContain("最後，Toast down in the slots.");
    expect(built.markdown.match(/推近/gu)).toHaveLength(1);
    expect(second.match(/硬切/gu)).toHaveLength(1);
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
      built.prompt.model.sections.flatMap((s) =>
        [...s.lines, ...(s.shots ?? [])].flatMap((line) => line.parts.map((p) => p.from)),
      ),
    );
    // The cut out of shot 1 opens shot 2, and stands there under its own name.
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
    expect(built.markdown.match(/最後，The lever is down\./gu)).toHaveLength(2);
  });

  test("a move that runs the whole shot is said by the shot, and one that runs on says its seconds", () => {
    const whole = build((doc) => {
      doc.scenes[1].camera = scene2Camera;
      doc.scenes[1].beats[0].camera = "slow push in";
      doc.scenes[1].beats[0].camera_through = "end";
      delete doc.scenes[1].beats[2].camera;
    });
    const second = shotLine(whole.markdown, 2);
    expect(second).toContain("中景，緩慢推近。");
    expect(second.match(/推近/gu)).toHaveLength(1);
    // A move says the seconds it runs, to the end of the last beat it runs through (D-101).
    const later = (through: number | "end") =>
      build((doc) => {
        doc.scenes[1].beats.push({ seconds: [4.5, 5], action: "Smoke." });
        doc.scenes[1].beats[2].seconds = [3.5, 4.5];
        delete doc.scenes[1].beats[2].camera;
        doc.scenes[1].beats[1].camera = "緩慢拉遠";
        doc.scenes[1].beats[1].camera_through = through;
      }).markdown;
    expect(later(2)).toContain("9–10.5 s，Silence; the toaster trembles. 9–11.5 s，鏡頭緩慢拉遠。");
    expect(later("end")).toContain(
      "9–10.5 s，Silence; the toaster trembles. 9–12 s，鏡頭緩慢拉遠。",
    );
    expect(later("end")).not.toMatch(/一直到/u);
  });

  test("camera settings and sound every shot shares are said once for all shots", () => {
    const built = build((doc) => {
      doc.scenes[1].camera = { ...scene2Camera, light: doc.scenes[0].camera.light };
      doc.scenes[0].sound = { bed: "kitchen hum", music: null, cues: [] };
      doc.scenes[1].sound = { bed: "kitchen hum", music: null, cues: [] };
    });
    const [settings = ""] = built.markdown.split("\n\n");
    expect(settings).toContain(
      "35mm 鏡頭, the whole counter in frame. 深焦; Pip and the toaster both sharp. soft window light from frame right.",
    );
    expect(built.markdown.match(/35mm/g)).toHaveLength(1);
    expect(built.markdown).toContain("環境音是kitchen hum.");
    expect(built.markdown.match(/kitchen hum/gi)).toHaveLength(1);
    // A setting only one shot differs in stays with each shot.
    const own = build((doc) => {
      doc.scenes[1].camera = { ...scene2Camera, lens: "85mm" };
    });
    expect(shotLine(own.markdown, 1)).toContain("35mm 鏡頭");
    expect(shotLine(own.markdown, 2)).toContain("85mm 鏡頭");
  });

  test("a whole-piece sentence restated in a shot stays, with a pointer on the sheet", () => {
    const built = build((doc) => {
      doc.scenes[0].beats[0].performance =
        "Pip is deadpan throughout; the toaster does all the moving. One slow blink.";
      doc.scenes[0].picture = "Pip sits on the counter. Pip stares at the toaster.";
    });
    const first = shotLine(built.markdown, 1);
    expect(first).toContain(
      "Pip is deadpan throughout; the toaster does all the moving. One slow blink.",
    );
    expect(first).toContain("Pip sits on the counter. Pip stares at the toaster.");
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
    expect(shotLine(built.markdown, 1).match(/a dry little click\./g)).toHaveLength(2);
    expect(shotLine(built.markdown, 2)).toContain('7 s，Pip說："No." 8 s，Pip說："No."');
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
    expect(built.markdown).toContain("Mr. Pip blinks once.");
    expect(built.markdown).toContain("Hold.");
    expect(built.prompt.model.near_repeats).toEqual([]);
  });

  test("a repeat in a script written without spaces is pointed to, and stays", () => {
    const built = build((doc) => {
      doc.piece.performance = "小灰全程面無表情。烤麵包機負責所有動作。";
      doc.scenes[0].beats[0].performance = "小灰全程面無表情。慢慢眨一次眼。";
    });
    expect(shotLine(built.markdown, 1)).toContain("小灰全程面無表情。慢慢眨一次眼。");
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
    const second = shotLine(built.markdown, 2);
    expect(second).toContain(
      '這一段裡，說到"Not today"時，a sniff. 這一段裡，Pip說："Not today, toaster." 7–9 s，Pip speaks',
    );
  });

  test("the last line is the negatives: no subtitles always, no music when it is asked for, an equal one once (D-95)", () => {
    const built = build((doc) => {
      doc.piece.negatives = [
        "a second cat",
        "no subtitles",
        "a second cat.",
        "no background music",
      ];
    });
    expect(lastLineOf(built.markdown)).toBe("不要字幕。不要背景音樂。不要 a second cat.");
    expect(built.markdown).not.toContain("[Negative");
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
    expect(shotLine(built.markdown, 1)).toContain("Pip leans in. Fur standing on end.");
    expect(shotLine(built.markdown, 2)).toContain("Pip is calm. The fur lies flat.");
    expect(shotLine(built.markdown, 2)).toContain("The toaster dings once.");
    expect(built.prompt.model.left_out).toEqual([]);
  });

  test("text on screen never stands in for a sound in the same words", () => {
    const { markdown } = build((doc) => {
      doc.scenes[0].on_screen = "A distant bell rings";
      doc.scenes[0].beats[1].sound = "A distant bell rings";
    });
    expect(markdown).toContain("畫面上有文字「A distant bell rings」。");
    expect(markdown).toContain("Pip leans in. A distant bell rings.");
  });

  test("a shot's states stay when a beat, or its other end, says the same words", () => {
    const eyes = build((doc) => {
      doc.scenes[0].state = { start: "Both eyes open", end: "Both eyes open" };
      doc.scenes[0].beats[0].action = "Pip closes both eyes.";
    }).markdown;
    expect(eyes).toContain("Both eyes open. 0–3 s，Pip closes both eyes.");
    expect(eyes).toContain("最後，Both eyes open.");
    const jump = build((doc) => {
      doc.scenes[0].state = { start: "Pip jumps to the floor.", end: "Pip sits on the counter." };
      doc.scenes[0].beats[0].action = "Pip sits on the counter.";
      doc.scenes[0].beats[1].action = "Pip jumps to the floor.";
    }).markdown;
    expect(jump).toContain("Pip jumps to the floor. 0–3 s，Pip sits on the counter.");
    expect(jump).toContain("最後，Pip sits on the counter.");
  });

  test("a camera move is told once in a shot, wherever the script says it; what goes is told (D-95)", () => {
    const shot = (change: (scene: Record<string, any>) => void) => {
      const built = build((doc) => {
        doc.scenes[1].camera = { ...camera, shot_size: "中景", camera_move: "手持跟拍" };
        for (const beat of doc.scenes[1].beats) delete beat.camera;
        change(doc.scenes[1]);
      });
      return {
        line: shotLine(built.markdown, 2),
        left: built.prompt.model.left_out.map((l) => l.from),
        not: built.prompt.model.not_sent,
        notes: built.notes.join("\n"),
        sheet: sheet(built),
      };
    };
    // The one that says more stays, with its place.
    const middle = shot((scene) => (scene.beats[1].camera = "跟拍，越過她的肩膀"));
    expect(middle.line.match(/跟拍/gu)).toHaveLength(1);
    expect(middle.line).toContain("trembles. 9–10.5 s，鏡頭跟拍，越過她的肩膀。Anticipation");
    expect(middle.not).toEqual([
      {
        from: "scenes.scene-2.camera.camera_move",
        text: "手持跟拍",
        why: "move told twice",
      },
    ]);
    expect(middle.notes).toContain('tells one camera move more than once: "手持跟拍"');
    // It is the agent's to mend, not a thing for the person's sheet.
    expect(middle.sheet).not.toContain("more than once:");
    const running = shot((scene) => {
      scene.beats[0].camera = "手持跟拍";
      scene.beats[0].camera_through = "end";
    });
    expect(running.line.match(/跟拍/gu)).toHaveLength(1);
    expect(running.left).toContain("scenes.scene-2.beats[0].camera");
    expect(running.not).toEqual([]);
    // Two other moves are two.
    const two = shot((scene) => {
      scene.camera.camera_move = "推近到水槽";
      scene.beats[1].camera = "上搖";
    });
    expect(two.line).toContain("中景，推近到水槽。");
    expect(two.line).toContain("鏡頭上搖。");
    expect(two.not).toEqual([]);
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
    // What is heard at a second of its own says it, a whole one too (D-99, D-101), once for
    // all that is heard at it.
    expect(markdown).toContain(
      '8 s，a dry click. Pip說："Not today, toaster." 8.5 s，a spoon falls.',
    );
    expect(markdown).toContain("12 s，a door shuts.");
    expect(markdown.indexOf("a door shuts.")).toBeGreaterThan(markdown.indexOf("a spoon falls."));
    expect(markdown.match(/(?<![\d.–])8 s，/gu)).toHaveLength(1);
    expect(markdown.match(/8\.5 s/gu)).toHaveLength(1);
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
      '這一段一開始，Pip說："First."這一段裡，Pip說："Second." 7–9 s，Pip speaks',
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
    expect(wrapped).toContain('Pip說："Not today, toaster."說到"Not today, toaster"時，a sniff.');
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
    expect(twice).toContain('這一段裡，說到"Not today"時，a sniff.');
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
    expect(narrated).toMatch(/旁白說："Not today\."說(?:這句|到"Not today")時，a sniff\./u);
    // A piece with narration says so in its one rule on what is spoken.
    expect(narrated).toContain("只說上面引號裡的旁白和台詞，沒有其他說話聲。");
  });

  test("a scene named by its id is named by its shot number; nothing the model reads is left unexplained", () => {
    const built = build((doc) => {
      shotBook(doc, "strings enter at scene-1 and stop at scene 2");
      doc.piece.continuity = { space: "Scene-2 keeps the layout of scene-1." };
    });
    expect(built.markdown).toContain("音樂是strings enter at shot 1 and stop at shot 2");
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
    expect(bare.markdown).toContain("音樂是strings enter at bridge and stop at chorus");
    expect(bare.warnings.join("\n")).toContain('says "bridge", which is also the id of shot 1');
    expect(bare.warnings.join("\n")).toContain('says "chorus", which is also the id of shot 2');
    const clear = music("strings enter at scene bridge and stop at scene chorus");
    expect(clear.markdown).toContain("音樂是strings enter at shot 1 and stop at shot 2");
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
    expect(twins.markdown).toContain("音樂是Music swells at scene-1, stops at scene_1");
    expect(twins.warnings.join("\n")).toContain("could be the scene of shot 1 or shot 2");
    const either = music("scene-1", "scene_1", "Music swells at scene 1");
    expect(either.markdown).toContain("音樂是Music swells at scene 1");
    expect(either.warnings.join("\n")).toContain(
      'says "scene 1" (sound.music), which could be the scene of shot 1 or shot 2',
    );
    const letters = music("A1", "a1", "Music swells at scene A1, stops at scene a1");
    expect(letters.markdown).toContain("音樂是Music swells at scene A1, stops at scene a1");
    const asked = music(
      "scene-1",
      "scene-2",
      "Music swells at scene scene-2. Scene scene-1 is quiet",
    );
    expect(asked.markdown).toContain("音樂是Music swells at shot 2. Shot 1 is quiet");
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
    expect(dotted.markdown).toContain("音樂是Music enters at shot 2.");
    expect(dotted.warnings.join("\n")).not.toContain("also the id of");
    // The same name when no scene has it is nobody's.
    const unknown = music("scene-1", "scene-2", "Music enters at scene-1.red");
    expect(unknown.markdown).toContain("音樂是Music enters at scene-1.red.");
    expect(unknown.warnings.join("\n")).toContain('says "scene-1", which is also the id of shot 1');
    // Ids of several words.
    const words = music(
      "bridge",
      "bridge two",
      "Music enters at scene bridge two, stops at scene bridge",
    );
    expect(words.markdown).toContain(
      "音樂是Music enters at scene bridge two, stops at scene bridge.",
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
    expect(pan.markdown).toContain("scene-1 slow pan.");
    expect(pan.warnings.join("\n")).toContain('says "scene-1" (scenes.Scene-1.beats[0].camera)');
    const bare = of("A1", "a1", (doc) => {
      doc.scenes[1].beats[0].camera = "a1 slow pan";
    });
    expect(bare.markdown).toContain("a1 slow pan.");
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
      expect(shotLine(themes.markdown, 1)).toContain(one);
      expect(shotLine(themes.markdown, 2)).toContain(two);
      expect(themes.markdown).toContain(`音樂是${one}`);
      expect(themes.markdown).toContain(`音樂是${two}`);
      expect(JSON.stringify(themes.prompt)).not.toContain("\uFDD0");
      expect(themes.markdown).not.toContain("\uFDD0");
    }
    // The same scene in two spellings is one setting.
    const same = of("scene-1", "scene-2", (doc) => {
      doc.scenes[0].sound.music = "scene-1 theme";
      doc.scenes[1].sound.music = "scene scene-1 theme";
    });
    expect(same.markdown).toContain("音樂是shot 1 theme.");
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
    expect(slate.markdown).toContain("Pip points at Scene 1.");
    expect(slate.markdown).toContain("畫面上有文字「Scene 1」。");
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
    expect(sound.markdown).toContain("strings from scene 2 and 3.");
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
    expect(built.markdown).toContain("\n全片一致：Screen left. Screen left. Screen left.\n");
    expect(built.prompt.model.left_out).toEqual([]);
    // A ban that means one thing under the sound and another in the negatives stays in both.
    const bells = build((doc) => {
      doc.piece.sound = "A hum. No bells. No music.";
      doc.piece.negatives = ["no bells", "no music"];
    });
    expect(lastLineOf(bells.markdown)).toBe("不要字幕。不要背景音樂。no bells.");
    // "No music." beside other words may hold for less than the piece (D-88).
    expect(bells.prompt.model.left_out).toEqual([]);
  });

  test("seconds that differ only by arithmetic are one second in the prompt, the narration first (D-81, D-85)", () => {
    const built = build((doc) => {
      doc.piece.total_seconds = 6;
      doc.piece.punchline.seconds = [3, 6];
      doc.piece.dialogue_lock = {
        no_narration: false,
        lines: [
          { speaker: "Narrator", line: "Morning.", at_seconds: 1.6000005 },
          { speaker: "Pip", line: "Not today.", at_seconds: 1.1 + 0.5000005 },
        ],
      };
      const [a, b] = doc.scenes;
      a.timing_seconds = 1;
      a.beats = [{ seconds: [0, 1], action: "Black", performance: "Pip blinks." }];
      a.dialogue = [];
      a.voiceover = "";
      b.timing_seconds = 5;
      b.beats = [{ seconds: [0, 5], action: "Pip looks at the toaster", camera: "Slow push in" }];
      b.voiceover = "Morning.";
      b.dialogue = [{ speaker: "Pip", line: "Not today.", at_seconds: 0.6000005 }];
    });
    const narration = built.markdown.indexOf('"Morning."');
    const line = built.markdown.indexOf('"Not today."');
    expect(narration).toBeGreaterThan(0);
    expect(line).toBeGreaterThan(narration);
    // The one second both start at is written once, before the first of them (D-99).
    expect(built.markdown).toContain('1.600001 s，旁白說："Morning." Pip說："Not today."');
    expect(built.markdown.match(/1\.6/gu)).toHaveLength(1);
  });

  test("two texts that differ in a capital that counts both stay (D-89)", () => {
    const units = build((doc) => {
      doc.piece.negatives = ["MΩ readings", "mΩ readings", "a second cat", "A second cat"];
    });
    // Every one is sent (D-99), and no capital makes two of them one.
    expect(lastLineOf(units.markdown)).toBe(
      "不要字幕。不要 MΩ readings. 不要 mΩ readings. 不要 a second cat. 不要 A second cat.",
    );
    expect(units.prompt.model.not_sent).toEqual([]);
    expect(units.prompt.model.left_out).toEqual([]);
    const state = (end: string, start: string) =>
      build((doc) => {
        doc.scenes[0].state = { start: "lever up", end };
        doc.scenes[1].state = { start, end: "lever down" };
      }).markdown;
    const meter = state("mA scale glowing.", "MA scale glowing.");
    expect(shotLine(meter, 1)).toContain("最後，mA scale glowing.");
    expect(shotLine(meter, 2)).toContain("MA scale glowing.");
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
      expect(cat.markdown, picture).toContain("最後，Mochi on the plate.");
      expect(shotLine(cat.markdown, 2), picture).toContain("mochi on the plate.");
      expect(cat.prompt.model.left_out.map((l) => l.text)).not.toContain("mochi on the plate");
    }
    // In the same letters it is still said once.
    expect(shotLine(state("Toast in the slots.", "Toast in  the slots"), 2)).not.toContain(
      "Toast in the slots",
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
    expect(built.markdown.split("\n\n")[0]).toContain(
      "50mm 鏡頭。深焦。Morning light through the blind. Speed ramp.",
    );
    for (const text of [/morning light/gi, /50mm/g, /深焦/gu, /speed ramp/gi])
      expect(built.markdown.match(text)).toHaveLength(1);
    // A capital that still shows in the prompt is a difference.
    const inside = build((doc) => {
      doc.scenes[0].camera.light = "light on Mochi";
      doc.scenes[1].camera = { ...camera, light: "light on mochi" };
    });
    expect(inside.markdown).toContain("light on Mochi.");
    expect(inside.markdown).toContain("light on mochi.");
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
  });

  test("a quote inside a quote never ends it, in any script (D-92)", () => {
    const pictured = (picture: string) =>
      build((doc) => {
        doc.scenes[0].picture = picture;
      });
    for (const text of [
      '海報上寫著"今晚放映："紅茶、Scene 2、吐司"特輯"。',
      "海報上寫著'今晚放映：'紅茶、Scene 2、吐司'特輯'。",
      "海報上寫著“今晚放映：”紅茶、Scene 2、吐司”特輯”。",
      "海報上寫著「今晚放映：」紅茶、Scene 2、吐司」特輯」。",
      "海報上寫著‘今晚’紅茶、‘Scene 2、吐司’特輯’。",
      '海報上寫著"今晚放映：" 紅茶、Scene 2、吐司 "特輯"。',
      '看板に"今夜："紅茶、Scene 2、トースト"特集"とある。',
      '간판에 "오늘:"홍차, Scene 2, 토스트"특집"이 있다.',
      'A card reads "Menu:"🍵 tea, Scene 2, jam" today".',
      '牌子寫著"小五" 框、Scene 2、大八" 框"。',
    ]) {
      const built = pictured(text);
      expect(built.markdown).toContain(text);
      expect(built.warnings.join("\n"), text).toContain("because it stands in quotes");
    }
  });

  test("a reading below zero keeps its sign, and quoted text its spaces, in one line (D-92, D-95)", () => {
    const pictured = (picture: string) =>
      build((doc) => {
        doc.scenes[0].picture = picture;
      }).markdown;
    expect(pictured("Readings:\n- 1 °C\n- 2 °C")).toContain("Readings: - 1 °C, - 2 °C.");
    expect(pictured("A list:\n- toast\n- tea")).toContain("A list: toast, tea.");
    expect(pictured("A board reads “A  B”,  a cup  tips.")).toContain(
      "A board reads “A  B”, a cup tips.",
    );
    expect(pictured("A board reads “Tea\n-2 °C\n  3 °C”.")).toContain("“Tea -2 °C 3 °C”.");
    expect(pictured("牌子寫著「茶\n吐司」，杯子倒了")).toContain("牌子寫著「茶 吐司」，杯子倒了。");
  });

  test("a bracket or a quote never closes inside what another one holds (D-93)", () => {
    const pictured = (picture: string) =>
      build((doc) => {
        doc.scenes[0].picture = picture;
      });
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
      expect(shotLine(built.markdown, 2), start).toMatch(/NO\s+ENTRY/);
      expect(built.prompt.model.left_out.map((l) => l.from)).not.toContain(
        "scenes.scene-2.state.start",
      );
      // The pair is listed all the same.
      expect(built.prompt.model.near_repeats.flatMap((n) => n.again.map((a) => a.from))).toContain(
        "scenes.scene-2.state.start",
      );
    }
    // Outside quotes a line break is only the page's.
    expect(shotLine(states("The lever is\ndown", "The lever is down").markdown, 2)).not.toContain(
      "The lever is",
    );
    expect(sameKey("A  board “A  B”.")).toBe(sameKey("A board “A  B”"));
    expect(sameKey("“A  B”")).not.toBe(sameKey("“A B”"));
    expect(sameKey("“A\r\nB”")).toBe(sameKey("“A\nB”"));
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
    }
  });

  test("a negative keeps the spaces of what it quotes, and its exception (D-94, D-95)", () => {
    const banned = (...negatives: unknown[]) =>
      build((doc) => {
        doc.piece.negatives = negatives;
      });
    const spaces = banned(
      { text: "no  sign\nat all", except: "the one reading “NO  ENTRY”" },
      "a sign “NO  ENTRY”",
      "a sign “NO ENTRY”",
    );
    expect(lastLineOf(spaces.markdown)).toBe(
      "不要字幕。no sign at all（the one reading “NO  ENTRY”除外）。不要 a sign “NO  ENTRY”. 不要 a sign “NO ENTRY”.",
    );
    const chinese = banned({ text: "嘴巴在動", except: "說台詞或大笑時" });
    expect(lastLineOf(chinese.markdown)).toBe("不要字幕。不要嘴巴在動（說台詞或大笑時除外）。");
    const lines = banned("a sign “NO\nENTRY”", "a sign “NO ENTRY”", "a\nsign  “NO ENTRY”", "a hat");
    expect(lastLineOf(lines.markdown)).toBe(
      "不要字幕。不要 a sign “NO ENTRY”. 不要 a sign “NO ENTRY”. 不要 a hat。",
    );
    expect(lines.prompt.model.left_out.map((l) => l.from)).toEqual(["piece.negatives[2]"]);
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

  test("a ban wrapped over two lines is the ban it reads as (D-90)", () => {
    const wrapped = (sound: string) =>
      build((doc) => {
        doc.piece.sound = sound;
        doc.piece.negatives = ["No\nmusic", "a second cat"];
      });
    const whole = wrapped("No music.");
    expect(lastLineOf(whole.markdown)).toBe("不要字幕。不要背景音樂。不要 a second cat.");
    expect(whole.prompt.model.left_out.map((l) => l.from)).toEqual(["piece.negatives[0]"]);
    const held = wrapped("No music before the cut.");
    expect(lastLineOf(held.markdown)).toBe("不要字幕。不要背景音樂。不要 a second cat.");
    const pairs = held.prompt.model.near_repeats.filter((n) => n.from === "piece.sound");
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.again.map((a) => a.text)).toEqual(["No music"]);
    // All of both texts is one listed ban: only there the capital of its "no" is set aside.
    const capital = build((doc) => {
      doc.piece.sound = "No music.";
      doc.piece.negatives = ["no music", "no subtitles", "No subtitles", "no Music"];
    });
    expect(lastLineOf(capital.markdown)).toBe("不要字幕。不要背景音樂。");
    expect(capital.prompt.model.left_out.map((l) => l.text)).toEqual(["no music", "No subtitles"]);
  });

  test("a ban under the hands, the space or a part of the sound is no ban of the whole piece (D-89)", () => {
    for (const [change, kept] of [
      [(doc: any) => (doc.piece.continuity = { hands: "No logos." }), "全片一致：No logos."],
      [(doc: any) => (doc.piece.continuity = { space: "No logos." }), "全片一致：No logos."],
      [(doc: any) => (doc.piece.performance = "No logos."), "steam in the backlight. No logos."],
    ] as const) {
      const built = build((doc) => {
        change(doc);
        doc.piece.negatives = ["no logos", "a second cat"];
      });
      expect(built.markdown).toContain(kept);
      expect(lastLineOf(built.markdown)).toBe("不要字幕。no logos. 不要 a second cat.");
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
      expect(lastLineOf(built.markdown)).toBe("不要字幕。不要背景音樂。");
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
    expect(built.markdown).toContain("Chime at shot 1.");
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
    for (const [text, count] of [
      ["A slow pan. 24-70mm lens. Deep focus.", 3],
      ["The shutter opens. 2 ducks walk in. Pip waits.", 3],
      ["Bus No. 5 stops. Pip waits.", 2],
      ["Steps back approx. 3 steps. Pip waits.", 2],
      ["A page of Chap. 3 lies open. Pip waits.", 2],
      ["The door of Bldg. 4 opens. Pip waits.", 2],
      ["A prime, e.g. 50mm. Pip waits.", 2],
      ["No St. Bernard walks in.", 1],
      ["The 3.5 mm plug. A cup.", 2],
      ["A wait... then a blink. Still.", 2],
      ["硬切。全景，鎖定機位。50mm 鏡頭。", 3],
      ["真的嗎？！走吧。", 2],
    ] as const) {
      const sentences = sentencesOf(text);
      expect(sentences, text).toHaveLength(count);
      expect(sentences.join("").replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
    }
  });

  test("a ban is left out of the negatives only where a whole field is that ban (D-88)", () => {
    const built = build((doc) => {
      doc.piece.sound = "No background music.";
      doc.piece.negatives = ["no background music", "a second cat", "no narration"];
    });
    expect(built.markdown.match(/no background music/gi)).toHaveLength(1);
    // The audio's one rule says that nobody narrates; the last line does not repeat it.
    expect(built.markdown).not.toMatch(/no narration/i);
    expect(built.markdown).toContain("沒有旁白，只說上面引號裡的台詞。");
    expect(lastLineOf(built.markdown)).toBe("不要字幕。不要背景音樂。不要 a second cat.");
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
      expect(lastLineOf(timed.markdown), sound).toBe("不要字幕。不要背景音樂。");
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
    expect(lastLineOf(thing.markdown)).toBe("不要字幕。不要 no-name labels. 不要 a second cat.");
  });

  test("no negative reads as its opposite, and the standing ones stay first", () => {
    const given = slots();
    const of = (standing: string[], own: unknown[]) =>
      build((doc) => (doc.piece.negatives = own), {
        ...given,
        negatives: standing.map((text) => negative(text)),
      });
    const built = of(
      ["無臉的路人"],
      ["不自然的手部變形", { text: "Mouth movement", except: "when Pip speaks" }, "不要字幕"],
    );
    // "不要" opens what names a thing; what says its own "no", or may, is left as written and told.
    expect(lastLineOf(built.markdown)).toBe(
      "不要字幕。無臉的路人。不要不自然的手部變形。不要 Mouth movement（when Pip speaks 除外）。",
    );
    expect(built.notes.join("\n")).toContain(
      'The negative "無臉的路人" (brand/a-brand: video_prompt.negatives[0]) may say "no" itself',
    );
    expect(lastLineOf(of([], ["禁止浮水印", "請勿出現第二隻貓", "no-name labels"]).markdown)).toBe(
      "不要字幕。禁止浮水印。請勿出現第二隻貓。不要 no-name labels.",
    );
  });

  test("every negative of the piece's own is sent, each once (D-99)", () => {
    const many = ["第二隻貓", "打開的窗戶", "紅色的杯子", "會動的畫像", "任何形式的字幕"];
    const built = build((doc) => (doc.piece.negatives = many));
    expect(lastLineOf(built.markdown)).toBe(
      "不要字幕。不要第二隻貓。不要打開的窗戶。不要紅色的杯子。不要會動的畫像。",
    );
    expect(built.prompt.model.not_sent).toEqual([]);
    expect(built.notes.join("\n")).not.toMatch(/negatives/u);
    // A drawn look has the one that rules out a realistic texture, wherever it stands in the list.
    const drawn = build((doc) => {
      doc.piece.art_direction = "手繪動畫的質感。";
      doc.piece.negatives = [...many.slice(0, 4), "照片質感的畫面"];
    });
    expect(lastLineOf(drawn.markdown)).toBe(
      "不要字幕。不要第二隻貓。不要打開的窗戶。不要紅色的杯子。不要會動的畫像。不要照片質感的畫面。",
    );
    expect(drawn.prompt.model.not_sent).toEqual([]);
    const bare = build((doc) => {
      doc.piece.art_direction = "手繪動畫的質感。";
      doc.piece.negatives = ["第二隻貓"];
    });
    expect(bare.notes.join("\n")).toContain("no negative rules out a realistic texture");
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
    expect(built.markdown.match(/no background music/gi)).toHaveLength(1);
    expect(lastLineOf(built.markdown)).toContain("不要背景音樂。");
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
      for (const a of r.again)
        // The sheet reads the camera as the script gives it, its reasons too; the prompt does not (D-95).
        if (!a.where.includes("camera"))
          expect(built.markdown.toLowerCase()).toContain(a.text.toLowerCase());
  });

  test("a piece that says each thing once has no pointer", () => {
    expect(build().prompt.model.near_repeats).toEqual([]);
    expect(sheet(build())).not.toContain("Said more than once");
  });
});

describe("the final-pass copy, sentence by sentence (D-84, D-95)", () => {
  const made = (script: unknown, given: ResolvedVideoPromptSlots = slots()) => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: given,
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    return { draft: built.markdown, model: built.prompt.model };
  };
  const draftOf = () =>
    made(
      edit((doc) => {
        doc.scenes[0].on_screen = "BREAKFAST (screen-only)";
        doc.scenes[0].beats[0].performance = "Not angry. One slow blink, then still.";
        doc.scenes[1].beats[1].sound = "A hum, no music under it, 3 clicks.";
        doc.piece.continuity = { space: "The counter runs left to right.", light: "Low sun." };
      }),
    );
  const check = (change: (text: string) => string) => {
    const { draft, model } = draftOf();
    const text = change(draft);
    return { text, ...checkFinalPrompt({ model, text }) };
  };
  const swap = (from: string, to: string) => (text: string) => {
    expect(text).toContain(from);
    return text.replace(from, to);
  };

  test("the draft itself and whole sentences out are cuts, each listed with its line", () => {
    expect(check((text) => text)).toMatchObject({ problems: [], cuts: [] });
    expect(check(swap(" Pip sits on the counter, watching the toaster.", ""))).toMatchObject({
      problems: [],
      cuts: [{ at: "0–7 s：", from: "Pip sits on the counter, watching the toaster.", to: null }],
    });
    // One sentence of a field that has more.
    expect(check(swap(" One slow blink, then still.", "")).cuts).toEqual([
      { at: "0–7 s：", from: "One slow blink, then still.", to: null },
    ]);
    expect(check(swap("Room tone of a quiet kitchen; no music until the beat. ", "")).cuts).toEqual(
      [
        {
          at: "[Audio]",
          from: "Room tone of a quiet kitchen; no music until the beat.",
          to: null,
        },
      ],
    );
    expect(check(swap("不要 a second cat.", "")).cuts).toEqual([
      { at: "the negatives", from: "不要 a second cat.", to: null },
    ]);
    // What stays the same in every shot may all be said elsewhere.
    expect(
      check(swap("全片一致：The counter runs left to right. Low sun.\n", "")).cuts,
    ).toHaveLength(2);
    // Blank lines and spaces at a line's end are the page's.
    expect(check((text) => text.replace(/\n\n/g, "\n").replace(/\n/g, "  \r\n")).problems).toEqual(
      [],
    );
  });

  test("a header, and a shot's line, are never left with no sentence (D-95)", () => {
    const { draft } = draftOf();
    for (const header of MODEL_HEADERS) {
      const from = draft.indexOf(header) + header.length;
      const end = draft.indexOf("\n\n", from);
      const bare = check((text) => text.slice(0, from) + text.slice(end)).problems;
      expect(bare, header).toContain(`"${header}" has no sentence left under it.`);
      expect(check(swap(`${header}\n`, "")).problems.join("\n"), header).toContain(
        `The header "${header}" is gone.`,
      );
    }
    const second = shotLine(draft, 2);
    expect(check(swap(second, "7–12 s：")).problems).toEqual([
      '"7–12 s：" has no sentence left after it. Keep one, or keep the line.',
    ]);
    expect(check(swap(`${second}\n`, "")).problems).toEqual([
      "The line of the shot at 7–12 s is gone. Every shot keeps its line, with at least one sentence.",
    ]);
    // A shot with nothing in it that is never cut may come down to one sentence, not to none.
    const { draft: quiet, model } = made(
      edit((doc) => {
        doc.scenes[1].dialogue = [];
        doc.piece.dialogue_lock.lines = [];
      }),
    );
    const line = shotLine(quiet, 2);
    const of = (text: string) => checkFinalPrompt({ model, text: quiet.replace(line, text) });
    expect(of("7–12 s：10.5–12 s，The toast launches.").problems).toEqual([]);
    expect(of("7–12 s：").problems).toHaveLength(1);
  });

  test("anything added, reworded, moved or cut inside a sentence is refused", () => {
    for (const [change, told] of [
      [swap("One slow blink", "One quick blink"), "is not a sentence of the draft's line"],
      [swap("7–12 s：", "7–13 s："), "is not a line of the draft in its place"],
      [swap("7–12 s：", ""), "The line of the shot at 7–12 s is gone"],
      [swap("\n\n[Audio]", "\nA bright new lamp.\n\n[Audio]"), "not a line of the draft"],
      [swap("3 clicks", "clicks"), "is a part of"],
      [swap("A hum, no music under it, 3 clicks.", "A hum, 3 clicks."), "a sentence goes whole"],
      [swap("Not angry.", "Angry."), "is not a sentence of the draft's line"],
      [
        swap("Not angry. One slow blink, then still.", "One slow blink, then still. Not angry."),
        "in their order",
      ],
      [swap("Not angry. ", "Not angry.  "), "with no space added between them"],
      [swap("Not angry.", "Not  angry."), "differs from the draft in its spaces only"],
      [swap("[Audio]", "## Audio"), 'The header "[Audio]" is gone'],
    ] as const) {
      const { problems, cuts } = check(change);
      expect(problems.join("\n"), told).toContain(told);
      expect(cuts).toEqual([]);
    }
    const { draft } = draftOf();
    const [one, two] = [shotLine(draft, 1), shotLine(draft, 2)];
    const moved = check((text) => text.replace(one, "@").replace(two, one).replace("@", two));
    expect(moved.problems.join("\n")).toContain("is not in the place it has in the draft");
  });

  test("the opening, the anchor, a card, a spoken line, text on screen, the rule on speech and 不要字幕 are never cut", () => {
    for (const [from, what] of [
      ['Pip說："Not today, toaster." ', "A spoken line or text on screen"],
      ["畫面上有文字「BREAKFAST」。", "A spoken line or text on screen"],
      ["Flat colour, thick ink outlines, a cream palette. ", "The person's anchor"],
      ["道具：the chrome toaster，two slots, one dent.", "A card"],
      ["12 秒，16:9，2 個鏡頭，鏡頭之間硬切。", "The opening sentence"],
      [" 沒有旁白，只說上面引號裡的台詞。", "The rule on what is spoken"],
      ["不要字幕。", "A standing negative"],
    ] as const)
      expect(check(swap(from, "")).problems.join("\n"), from).toContain(`${what} is never cut`);
    // A part of one is no more allowed than all of it.
    expect(check(swap("thick ink outlines, ", "")).problems.join("\n")).toContain("never cut");
  });

  test("a quote with stops in it is never split, in any of the marks that quote it (D-86, D-91, D-92)", () => {
    for (const quoted of [
      'A sign reads "Stop. Thief. Run" here.',
      "A sign reads “Stop. Thief. Run” here.",
      "A sign reads ‘Stop. Thief. Run’ here.",
      "A menu (red. Wide. Old) hangs.",
      "牌子寫著「停。小偷。快跑」掛在門口。",
      "牌子寫著【停。小偷。快跑】掛在門口。",
      '牌子寫著"停。小偷。快跑"掛在門口。',
      "A placard [reading “Type ]. Thief. Enter”] hangs.",
    ]) {
      const { draft, model } = made(
        edit((doc) => (doc.scenes[0].picture = `${quoted} Pip waits.`)),
      );
      expect(draft, quoted).toContain(quoted);
      expect(sentencesOf(quoted), quoted).toEqual([quoted]);
      const of = (to: string) => checkFinalPrompt({ model, text: draft.replace(quoted, to) });
      expect(of(quoted.replace(/ Thief\.|小偷。| Wide\./u, "")).problems, quoted).not.toEqual([]);
    }
  });

  // One test a line: every character of a whole draft is a check of its own.
  const whole = made(comedyPiece(), comedySlots());
  const wholeLines = whole.draft.trimEnd().split("\n");
  test.each(wholeLines.flatMap((line, n) => (line === "" ? [] : [[line.slice(0, 18), n, line]])))(
    'no character alone can go from, and no space come into, "%s" (line %i) (D-85, D-94)',
    (_, n, line) => {
      const { model } = whole;
      const chars = Array.from(String(line));
      const problems = (changed: readonly string[]): string[] =>
        checkFinalPrompt({
          model,
          text: wholeLines.with(Number(n), changed.join("")).join("\n"),
        }).problems;
      const accepted = chars.flatMap((char, c) =>
        problems(chars.filter((_c, k) => k !== c)).length === 0 ? [`"${char}" at ${c}`] : [],
      );
      expect(accepted).toEqual([]);
      const c = Math.floor(chars.length / 2);
      for (const more of [" ", "　"])
        expect(problems([...chars.slice(0, c), more, ...chars.slice(c)])).not.toEqual([]);
    },
  );

  test("every sentence that may go, goes alone, and is listed as the one cut (D-95)", () => {
    const { draft, model } = whole;
    let alone = 0;
    for (const [n, line] of model.sections
      .flatMap((s) => [...s.lines, ...(s.shots ?? [])])
      .entries())
      for (const part of line.parts) {
        if (part.whole) continue;
        for (const sentence of sentencesOf(part.text)) {
          // The space that stood before a second written after a quote goes with its sentence.
          const text = draft.includes(`" ${sentence}`)
            ? draft.replace(` ${sentence}`, "")
            : draft.replace(sentence, "");
          const { problems, cuts } = checkFinalPrompt({ model, text });
          expect(problems, `${n} ${sentence}`).toEqual([]);
          expect(cuts.map((cut) => cut.from)).toEqual([sentence]);
          alone += 1;
        }
      }
    expect(alone).toBeGreaterThan(80);
  });

  test("a line of very many equal sentences is read in little time (D-93)", () => {
    const { draft, model } = made(
      edit((doc) => (doc.scenes[0].picture = `${"Tick. ".repeat(800)}Tock.`)),
    );
    const began = performance.now();
    expect(checkFinalPrompt({ model, text: draft.replace("Tock.", "Tack.") }).problems).not.toEqual(
      [],
    );
    expect(checkFinalPrompt({ model, text: draft.replace("Tick. ", "") }).cuts).toHaveLength(1);
    expect(performance.now() - began).toBeLessThan(10_000);
  });

  test("a long repetitive draft comes down with cuts alone", () => {
    const { draft, model } = made(repetitivePiece(), {
      art_direction: null,
      cards: [],
      negatives: [],
    });
    const text = draft
      .replace(/Locked-off frame, the camera does not move\. /g, "")
      .replace(/Morning light from the window on the right, warm cream[^.]*\. /g, "")
      .replace(/The grey cat with the folded left ear[^.]*\. /g, "")
      .replace(/Mochi's face stays flat and unimpressed\. /g, "")
      .replace(/The clock ticking far away in the quiet kitchen\. /g, "");
    const { problems, cuts } = checkFinalPrompt({ model, text });
    expect(problems).toEqual([]);
    expect(cuts.length).toBeGreaterThan(30);
    expect(text.length / draft.length).toBeLessThan(0.67);
  });
});

/** The brand's anchor and the series' card of the invented comedy. */
function comedySlots(): ResolvedVideoPromptSlots {
  const layer = (kind: "brand" | "series", video_prompt: Record<string, unknown>) =>
    parseLayer({ schema: "bungo-layer/v1", layer: kind, id: `a-${kind}`, video_prompt }, kind);
  return resolveVideoPromptSlots([
    layer("brand", { art_direction: COMEDY_ANCHOR }),
    layer("series", { cards: [COMEDY_CARD] }),
  ]);
}

describe("the model prompt follows the target's own template (D-95)", () => {
  const fixture = (name: string): string =>
    fs.readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "..",
        "fixtures",
        "video-prompt",
        name,
      ),
      "utf8",
    );
  const comedy = (change: (doc: Record<string, any>) => void = () => {}) => {
    const script = comedyPiece() as Record<string, any>;
    change(script);
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "r-1", style: "short" },
      script,
      slots: comedySlots(),
      label: "Kling 4.5",
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    return built;
  };
  /** A text without its quotes, which are the piece's own words. */
  const bare = (text: string): string => text.replace(/"[^"]*"|「[^」]*」/gu, "");
  const block = (markdown: string, n: number): string[] =>
    (markdown.trimEnd().split("\n\n")[n] ?? "").split("\n");

  test("the golden prompt of a cel-animation comedy", () => {
    const built = comedy();
    expect(built.markdown).toBe(fixture("model-prompt-comedy.md"));
    expect(built.notes).toEqual([]);
    expect(built.warnings).toEqual([]);
    expect(built.prompt.model.not_sent).toEqual([]);
    const characters = Array.from(built.markdown).length;
    expect(characters).toBeGreaterThanOrEqual(4000);
    expect(characters).toBeLessThanOrEqual(7000);
  });

  test("everything the comedy needs lands in its block", () => {
    const { markdown } = comedy();
    const [settings = "", subjects = "", same = ""] = block(markdown, 0).slice(1);
    // Item 1: the first sentence is the length, the frame, the shots and how they join.
    expect(settings.startsWith("42 秒，16:9，8 個鏡頭，鏡頭之間硬切。")).toBe(true);
    expect(settings).toContain(COMEDY_ANCHOR);
    // The tone of the performance is said once, with the look.
    expect(settings).toContain("全片用拯救世界的認真來演。");
    expect(markdown.match(/拯救世界的認真/gu)).toHaveLength(1);
    expect(subjects.startsWith("角色：婆婆，七十多歲")).toBe(true);
    expect(subjects).toContain("。道具：那顆肉包，拳頭大");
    expect(same.startsWith("全片一致：")).toBe(true);
    // A card's expression is what the face does, never its name.
    expect(markdown).not.toMatch(/理所當然|Expression|表情「/u);
    expect(shotLine(markdown, 1)).toContain("婆婆的眼皮半垂，嘴唇輕輕抿著");
    // Six lines, word for word, each in its shot.
    const lines = [
      [1, '婆婆說："慢慢來。"'],
      [2, '阿傑說："最後一顆！"'],
      [3, '小學生說："叔叔加油。"'],
      [4, '阿傑說："交給我！"'],
      [6, '阿傑說："我接住了！"'],
      [7, '婆婆說："那顆是樣品。"'],
    ] as const;
    for (const [shot, line] of lines) expect(shotLine(markdown, shot)).toContain(line);
    expect(markdown.match(/說："/gu)).toHaveLength(6);
    // The music enters with its beat, and the silence is an event of its shot.
    for (const [shot, music] of [
      [2, "低音弦樂從這裡進來"],
      [3, "太鼓加進來"],
      [4, "銅管加進來"],
      [5, "合唱加進來"],
      [6, "第 29 秒，所有聲音一起切斷，完全安靜"],
      [8, "婆婆搖了一下銅鈴"],
    ] as const)
      expect(shotLine(markdown, shot), music).toContain(music);
    // A reaction stands after the line that causes it.
    const seventh = shotLine(markdown, 7);
    expect(seventh.indexOf("阿傑的臉變成眼睛睜圓")).toBeGreaterThan(seventh.indexOf("那顆是樣品"));
    expect(block(markdown, 2).join("")).toMatch(/沒有旁白，只說上面引號裡的台詞。$/u);
    expect(lastLineOf(markdown)).toMatch(/^不要字幕。不要照片質感或 3D 算圖質感的畫面。/u);
  });

  test("the final look over the prompt finds nothing (Kling's checklist)", () => {
    const { markdown } = comedy();
    expect(structure(markdown)).toEqual(MODEL_HEADERS);
    // Outside the headers and the quotes the only Latin letters are "s", "mm" and "3D".
    const words = bare(markdown.replace(/^\[[^\]]+\]$/gmu, "")).match(/[A-Za-z]+/g) ?? [];
    expect([...new Set(words)].sort()).toEqual(["D", "mm", "s"]);
    // A second with a decimal is a beat's own or a line's, written by bungo (D-99); no field has one.
    expect(markdown.match(/\d[\d.–]*\.\d+[\d.–]* s，/gu)).toEqual([
      "0–2.5 s，",
      "2.5–5 s，",
      "3.5 s，",
      "10–12.2 s，",
      "12.2–15 s，",
      "13.4 s，",
      "15–17.6 s，",
      "17.6–21 s，",
      "30.6 s，",
      "32–34.4 s，",
      "33.4 s，",
      "34.4–37 s，",
      "37–39.5 s，",
      "39.5–42 s，",
    ]);
    expect(markdown.replace(/\d[\d.–]* s，/gu, "")).not.toMatch(/\d\.\d+ ?(?:s|秒)/u);
    expect(markdown).not.toMatch(/\p{Script=Han}, |, \p{Script=Han}| — /u);
    expect(markdown).not.toMatch(/Asset Roles|@Image|@圖/u);
    // The shots' lines run from 0 to the end with no gap.
    const shots = block(markdown, 1).slice(1);
    let at = 0;
    for (const line of shots) {
      const [, from, to] = /^(\d+)–(\d+) s：/u.exec(line) ?? [];
      expect(Number(from)).toBe(at);
      at = Number(to);
      for (const verb of ["推近", "拉遠", "上搖", "橫移", "跟拍", "鎖定"])
        expect(line.split(verb).length - 1, `${verb}: ${line.slice(0, 8)}`).toBeLessThanOrEqual(1);
      expect((line.match(/第 \d+ 秒/gu) ?? []).length).toBeLessThanOrEqual(1);
      expect(line).not.toContain("—");
      // Every shot after the first opens with its cut.
      if (Number(from) > 0) expect(line).toMatch(/^\d+–\d+ s：硬切/u);
    }
    expect(at).toBe(42);
    expect(shots).toHaveLength(8);
    const last = lastLineOf(markdown);
    expect(last.split("不要字幕").length - 1).toBe(1);
    expect((last.match(/不要/gu) ?? []).length).toBeLessThanOrEqual(5);
    expect(Array.from(last).length).toBeLessThanOrEqual(120);
    // The piece has music, so nothing forbids it.
    expect(last).not.toContain("音樂");
  });

  test("what a field writes against the format is told to the agent, never to the person", () => {
    const built = comedy((doc) => {
      doc.scenes[2].beats[0].action = "The bun bounces.";
      doc.scenes[3].beats[0].action = "肉包在 1.5 秒的時候彈起來";
    });
    const notes = built.notes.join("\n");
    expect(notes).toContain(
      'words that are not Chinese outside the spoken lines: "The bun bounces"',
    );
    expect(notes).toContain("(10–15 s)");
    expect(notes).toContain('A field writes a second with a decimal (15–21 s): "1.5 秒"');
    expect(built.warnings).toEqual([]);
    for (const note of built.notes) expect(sheet(built)).not.toContain(note);
  });

  test("how shots join, the frame and the music are said as the script has them", () => {
    const first = (markdown: string): string =>
      /^[^。]*。/u.exec(block(markdown, 0)[1] ?? "")?.[0] ?? "";
    const mixed = comedy((doc) => {
      doc.scenes[2].camera.transition_out = "疊化";
      doc.scenes[3].camera.transition_in = "疊化";
    }).markdown;
    expect(first(mixed)).toBe("42 秒，16:9，8 個鏡頭，鏡頭之間怎麼接寫在每一段開頭。");
    expect(shotLine(mixed, 4)).toMatch(/^15–21 s：疊化/u);
    expect(
      first(comedy((doc) => (doc.piece.art_direction = "直式畫面，9:16。")).markdown),
    ).toContain("9:16");
    const one = comedy((doc) => {
      doc.scenes = [doc.scenes[0]];
      doc.scenes[0].timing_seconds = 5;
      doc.piece.total_seconds = 5;
      doc.piece.punchline.seconds = [3, 5];
      doc.piece.dialogue_lock.lines = doc.piece.dialogue_lock.lines.slice(0, 1);
    }).markdown;
    expect(first(one)).toBe("5 秒，16:9，1 個鏡頭，一鏡到底，中間不剪接。");
    // No music is said once, and only where the piece wants none.
    const silent = comedy((doc) => (doc.piece.sound = "只有現場的聲音。沒有配樂。")).markdown;
    expect(lastLineOf(silent)).toMatch(/^不要字幕。不要背景音樂。/u);
    const part = comedy((doc) => (doc.piece.sound = "切斷以後：\n沒有配樂。")).markdown;
    expect(lastLineOf(part)).not.toContain("音樂");
  });

  test("the person's sheet is what 0.24.0 made, but for the two lengths (D-95)", () => {
    for (const [name, script, given] of [
      ["comedy", comedyPiece(), comedySlots()],
      ["repetitive", repetitivePiece(), resolveVideoPromptSlots([])],
    ] as const) {
      const built = buildVideoPrompt({
        story: "a-story",
        rewrite: { id: "r-1", style: "short" },
        script,
        slots: given,
        label: "Kling 4.5",
      });
      if (!built.ok) throw new Error(built.problems.join("; "));
      const longest = built.camera_texts.reduce((a, b) => (b.characters > a.characters ? b : a));
      const page = alignmentMarkdown({
        ...built.alignment,
        hold: null,
        measures: [
          `Length of the assembled draft: ${built.characters} characters, ${Math.ceil(targetShare(built.markdown).share * 100)}% of what Kling 4.5 takes.`,
          `Longest camera text: ${longest.characters} characters, from ${longest.from}.`,
        ],
        warnings: [
          ...built.warnings,
          ...targetWarnings({
            seconds: 40,
            markdown: built.markdown,
            label: null,
            stage: "draft",
            again: "x",
          }).map((w) => w.person),
        ],
      });
      const lengths = /^- (?:Length of the assembled draft|Longest camera text): .*$/gmu;
      const before = fixture(`alignment-${name}-0.24.0.md`);
      expect(before.match(lengths), name).toHaveLength(2);
      expect(page.replace(lengths, "-"), name).toBe(before.replace(lengths, "-"));
    }
  });
});

/** Review 1 of the template (D-96): where a field says more than the golden piece does. */
describe("review 1 of the template: music, moves, names and looks said in other words (D-96)", () => {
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
    motivation: "Pip",
    lens: "50mm",
    focus: "deep",
    transition_in: "hard cut",
    transition_out: "cut to black",
    vfx: null,
    light: "晨光",
  };
  const brand = (...texts: string[]) => {
    const given = comedySlots();
    return { ...given, negatives: texts.map((text) => negative(text)) };
  };
  /** A piece with no word of music in it, but for what `change` gives it. */
  const quiet = (change: (doc: any) => void) =>
    build((doc) => {
      doc.piece.sound = "只有現場的聲音。";
      for (const scene of doc.scenes) delete scene.sound;
      for (const scene of doc.scenes) for (const beat of scene.beats) delete beat.sound;
      doc.piece.negatives = ["第二隻貓"];
      change(doc);
    });
  const BAN = "不要字幕。不要背景音樂。不要第二隻貓。";
  const OPEN = "不要字幕。不要第二隻貓。";

  test("a sentence that says more than no music still says it (1)", () => {
    for (const sound of [
      "全片沒有配樂，只有環境音。",
      "全程無配樂，僅現場音",
      "沒有背景音樂，只有鳥叫。",
      "只有現場音，沒有配樂。",
      "沒有配樂只有環境音。",
      "沒有旁白和配樂。",
      "No music, only birds.",
    ]) {
      const built = quiet((doc) => (doc.piece.sound = sound));
      expect(lastLineOf(built.markdown), sound).toBe(BAN);
      expect(built.notes.join("\n"), sound).not.toContain("music");
    }
  });

  test("no music for a part of the piece is none for the whole, and the agent is told (1)", () => {
    for (const sound of [
      "切斷以後，沒有配樂。",
      "切斷以後：沒有配樂。",
      "切斷以後：\n沒有配樂。",
      "沒有配樂，直到他接住肉包。",
      "No music until the toast pops.",
    ]) {
      const built = quiet((doc) => (doc.piece.sound = sound));
      expect(lastLineOf(built.markdown), sound).toBe(OPEN);
      expect(built.notes.join("\n"), sound).toContain(
        "piece.sound may say that the piece has no music, or that a part of it has none",
      );
      expect(sheet(built)).not.toContain("may say that the piece has no music");
    }
    // Where the music itself is described, the part without it needs no question.
    const part = quiet((doc) => (doc.piece.sound = "鋼琴很輕。切斷以後，沒有配樂。"));
    expect(lastLineOf(part.markdown)).toBe(OPEN);
    expect(part.notes.join("\n")).not.toContain("may say that the piece has no music");
  });

  test("a music field that says there is none is no music (1)", () => {
    const silent = (one: string, other: string, ...negatives: string[]) =>
      quiet((doc) => {
        doc.scenes[0].sound = { bed: "風聲", music: one };
        doc.scenes[1].sound = { bed: "雨聲", music: other };
        doc.piece.negatives = [...negatives, "第二隻貓"];
      });
    const same = "沒有配樂，只有環境音";
    for (const built of [
      silent(same, same),
      silent(same, same, "背景音樂"),
      silent(same, "全程無配樂，僅現場音"),
      silent(same, "全程無配樂，僅現場音", "背景音樂"),
    ]) {
      expect(lastLineOf(built.markdown)).toBe(BAN);
      expect(built.prompt.model.not_sent).toEqual([]);
      expect(built.notes.join("\n")).not.toContain("music");
      expect(built.markdown).not.toContain("音樂是");
    }
    // One shot's silence is no rule for the piece.
    expect(lastLineOf(silent(same, "鋼琴").markdown)).toBe(OPEN);
  });

  test("a music ban beside music in the piece's sound or a beat's is told, with the fields (2)", () => {
    const script = comedyPiece();
    const of = (slots: ReturnType<typeof comedySlots>) => {
      const built = buildVideoPrompt({
        story: "a-story",
        rewrite: { id: "r-1", style: "short" },
        script,
        slots,
        label: null,
      });
      if (!built.ok) throw new Error(built.problems.join("; "));
      return built;
    };
    const banned = of(brand("背景音樂"));
    // The person's own ban is never dropped on the strength of a word.
    expect(lastLineOf(banned.markdown)).toMatch(/^不要字幕。不要背景音樂。/u);
    const told = banned.notes.filter((one) => one.includes("describes music"));
    expect(told).toHaveLength(1);
    expect(told[0]).toContain('"背景音樂"');
    expect(told[0]).toContain("piece.sound");
    expect(told[0]).toContain("keep one of the two");
    expect(of(brand()).notes.join("\n")).not.toContain("describes music");
    const beat = quiet((doc) => {
      doc.piece.negatives = ["背景音樂", "第二隻貓"];
      doc.scenes[1].beats[1].sound = "低音弦樂從這裡進來";
    });
    expect(beat.notes.join("\n")).toContain(
      "describes music, or may: scenes.scene-2.beats[1].sound.",
    );
    // What is heard in the scene and is no music raises nothing.
    const bell = quiet((doc) => {
      doc.piece.negatives = ["背景音樂", "第二隻貓"];
      doc.scenes[1].beats[1].sound = "銅鈴的五個音";
    });
    expect(bell.notes.join("\n")).not.toContain("describes music");
  });

  test("every common wording of no music is read, in the sound and as a field (D-97)", () => {
    for (const sound of [
      "不需要配樂。",
      "不使用背景音樂，只有環境音。",
      "不配樂，只有雨聲。",
      "零配樂，只有環境音。",
      "全片沒有旁白，也沒有配樂。",
      "整支影片都沒有音樂。",
      "這支片沒有配樂。",
      "配樂全無。",
    ]) {
      const built = quiet((doc) => (doc.piece.sound = sound));
      expect(lastLineOf(built.markdown), sound).toBe(BAN);
      expect(built.notes.join("\n"), sound).not.toContain("music");
    }
    for (const field of [
      "無",
      "沒有",
      "沒有。",
      "不需要",
      "不使用",
      "不配",
      "零",
      "不需要配樂",
      "不使用背景音樂",
    ])
      for (const other of [field, "無"])
        for (const negatives of [["第二隻貓"], ["背景音樂", "第二隻貓"]]) {
          const built = quiet((doc) => {
            doc.scenes[0].sound = { bed: "風聲", music: field };
            doc.scenes[1].sound = { bed: "雨聲", music: other };
            doc.piece.negatives = negatives;
          });
          expect(lastLineOf(built.markdown), field).toBe(BAN);
          expect(built.markdown, field).not.toMatch(
            /音樂是|[。，：](?:無|沒有|不需要|不使用|不配|零)。/u,
          );
          expect(built.prompt.model.not_sent, field).toEqual([]);
          expect(built.notes.join("\n"), field).not.toContain("music");
        }
  });

  test("whatever else may say no music is asked about, never passed over (D-97)", () => {
    const asks = "may say that the piece has no music";
    for (const sound of ["配樂的話就不需要了。", "拒絕配樂。", "只有第一個鏡頭沒有配樂。"]) {
      const built = quiet((doc) => (doc.piece.sound = sound));
      expect(lastLineOf(built.markdown), sound).toBe(OPEN);
      expect(built.notes.join("\n"), sound).toContain(`piece.sound ${asks}`);
      // Beside a ban the ban stays, and the agent is shown the two.
      const banned = quiet((doc) => {
        doc.piece.sound = sound;
        doc.piece.negatives = ["背景音樂", "第二隻貓"];
      });
      expect(lastLineOf(banned.markdown), sound).toBe(BAN);
      expect(banned.notes.join("\n"), sound).toContain("describes music, or may: piece.sound.");
    }
    // One shot that has none, in a piece that says no more of music.
    const one = quiet((doc) => (doc.scenes[1].sound = { bed: "雨聲", music: "無" }));
    expect(shotLine(one.markdown, 2)).toContain("這一段沒有配樂。");
    expect(lastLineOf(one.markdown)).toBe(OPEN);
    expect(one.notes.join("\n")).toContain(`scenes.scene-2.sound.music ${asks}`);
    // A field with a "no" that is no plain answer never sets a person's ban aside.
    const unclear = quiet((doc) => {
      for (const scene of doc.scenes) scene.sound = { bed: "風聲", music: "暫時不用" };
      doc.piece.negatives = ["背景音樂", "第二隻貓"];
    });
    expect(lastLineOf(unclear.markdown)).toBe(BAN);
    expect(unclear.markdown).not.toContain("音樂是");
    expect(unclear.notes.join("\n")).toContain("describes music, or may:");
    // A negative in those words keeps its own "no".
    const own = quiet((doc) => (doc.piece.negatives = ["不使用慢動作", "不需要字幕", "第二隻貓"]));
    expect(lastLineOf(own.markdown)).toBe("不要字幕。不使用慢動作。不要第二隻貓。");
  });

  const moving = (move: string, beats: Record<number, string>) => {
    const built = build((doc) => {
      doc.scenes[1].camera = { ...camera, shot_size: "全景", camera_move: move };
      for (const [n, beat] of doc.scenes[1].beats.entries()) {
        delete beat.camera;
        if (beats[n] !== undefined) beat.camera = beats[n];
      }
    });
    return { ...built, line: shotLine(built.markdown, 2), all: built.notes.join("\n") };
  };
  const LONG = "從全景慢慢推近到阿傑的臉，停在眼睛";

  test("a move the shot and a later beat both name is told at the beat, in the longer words (3)", () => {
    const built = moving(LONG, { 1: "推近到他的臉" });
    expect(built.line.match(/推近/gu)).toHaveLength(1);
    expect(built.line).toContain(`trembles. 9–10.5 s，鏡頭${LONG}。Anticipation`);
    expect(built.line).toMatch(/^7–12 s：[^。]*全景。/u);
    expect(built.prompt.model.not_sent).toEqual([
      { from: "scenes.scene-2.beats[1].camera", text: "鏡頭推近到他的臉", why: "move told twice" },
    ]);
    expect(built.all).toContain(
      "It is told at the moment of scenes.scene-2.beats[1].camera, in the longer words of scenes.scene-2.camera.camera_move.",
    );
    expect(built.all).not.toContain("is lost with it");
    // Of two beats, the first is when it starts.
    expect(moving(LONG, { 1: "推近", 2: "推近一點" }).line).toContain(
      `trembles. 9–10.5 s，鏡頭${LONG}。Anticipation`,
    );
    // The first beat opens with the shot, but its move can end before it does.
    expect(moving(LONG, { 0: "推近" }).line).toContain(`7–9 s，鏡頭${LONG}。`);
    // A camera held still has none either: it stays the shot's, and the note says what went.
    const still = moving("鎖定機位，和眼睛一樣高", { 1: "推近到杯子", 2: "鎖定" });
    expect(still.line).toContain("全景，鎖定機位，和眼睛一樣高。");
    expect(still.all).toContain("The moment this beat gave it is lost with it.");
  });

  test("two moves of one kind are one, and the note says how to keep both (6)", () => {
    const built = moving("手持", { 0: "推近到阿傑的那隻手上", 2: "推近到油點" });
    expect(built.line).toContain("鏡頭推近到阿傑的那隻手上。");
    expect(built.line.match(/推近/gu)).toHaveLength(1);
    expect(built.all).toContain("The moment this beat gave it is lost with it.");
    expect(built.all).toContain("split the shot or give it another kind of move");
  });

  test("a move the shot and its first beat both name starts with the shot (D-97)", () => {
    const built = moving(LONG, { 0: "推近", 1: "推近" });
    expect(built.line).toContain(`7–9 s，鏡頭${LONG}。`);
    expect(built.line.match(/推近/gu)).toHaveLength(1);
    expect(built.all).toContain("The moment this beat gave it is lost with it.");
    // Also when a later beat says it in more words.
    const later = moving("推近", { 0: "慢慢推近", 1: "推近一點點，到他的臉上" });
    expect(later.line).toMatch(/全景。7–9 s，鏡頭慢慢推近。/u);
    expect(later.line.match(/推近/gu)).toHaveLength(1);
    expect(later.all).toContain('"鏡頭推近一點點，到他的臉上"');
  });

  test("a move that is denied is none (D-97)", () => {
    const still = moving("鎖定機位，不推近也不拉遠", { 1: "推近到手" });
    expect(still.line).toContain("全景，鎖定機位，不推近也不拉遠。");
    expect(still.line).toContain("trembles. 9–10.5 s，鏡頭推近到手。Anticipation");
    expect(still.prompt.model.not_sent).toEqual([]);
    expect(still.all).not.toContain("more than once");
    const listed = moving("不要推近或拉遠", { 1: "不再推近，橫移到窗邊" });
    expect(listed.line).toContain("全景，不要推近或拉遠。");
    expect(listed.line).toContain("鏡頭不再推近，橫移到窗邊。");
    // "不斷" denies nothing.
    expect(moving("不斷推近到他的眼睛裡", { 1: "推近" }).line).toContain(
      "trembles. 9–10.5 s，鏡頭不斷推近到他的眼睛裡。Anticipation",
    );
  });

  test("a clause that names a move told nowhere else stays, and the agent is told (D-97)", () => {
    for (const [move, beat, twice] of [
      [LONG, "推近再上搖到天空", "推近"],
      ["跟拍兩個人一路走到巷口的攤車", "橫移跟拍兩人", "跟拍"],
    ] as const) {
      const built = moving(move, { 1: beat });
      expect(built.line).toContain(`全景，${move}。`);
      expect(built.line).toContain(`trembles. 9–10.5 s，鏡頭${beat}。Anticipation`);
      expect(built.prompt.model.not_sent).toEqual([]);
      expect(built.all).toContain(
        `names "${twice}" more than once, and "鏡頭${beat}" (scenes.scene-2.beats[1].camera) stays, because it also names a move told nowhere else`,
      );
    }
    // A shot's clause of two moves stays where it is when a beat has only one of them.
    const both = moving("一邊慢慢推近一邊往右橫移到窗邊", { 1: "推近" });
    expect(both.line).toContain("全景，一邊慢慢推近一邊往右橫移到窗邊。");
    expect(both.all).toContain("The moment this beat gave it is lost with it.");
    // Two moves that are told in two places: the note names both.
    const apart = moving("推近到阿傑那張滿是汗水的臉", {
      1: "上搖到很高很高的天空裡去",
      2: "推近，上搖",
    });
    expect(apart.line.match(/推近|上搖/gu)).toHaveLength(2);
  });

  test("a clause told at another place opens as a sentence of its own (D-97)", () => {
    const built = moving("推近到臉上，然後慢慢橫移跟著他走", { 1: "推近", 2: "橫移" });
    expect(built.line).toContain("鏡頭推近到臉上。");
    expect(built.line).toContain("鏡頭慢慢橫移跟著他走。");
    expect(built.line).not.toContain("然後");
  });

  const faced = (change: (doc: any) => void) => {
    const built = build((doc) => {
      doc.piece.extra_cards[0].expressions = [
        { name: "決意", text: "眉頭壓低，眼睛盯著前方不眨" },
        { name: "笑", text: "嘴角慢慢抬起來" },
      ];
      change(doc);
    });
    return {
      ...built,
      names: built.notes.filter((one) => /"(?:決意|笑)", a name only a card/u.test(one)),
    };
  };

  test("a card that names its own expression is read too (4)", () => {
    const read = faced((doc) => (doc.piece.extra_cards[0].text = "灰貓，平常都是「決意」的臉"));
    expect(read.markdown).toContain("灰貓，平常都是眉頭壓低，眼睛盯著前方不眨的臉。");
    expect(read.markdown).not.toContain("決意");
    expect(read.names).toEqual([]);
    // One that bungo cannot place stays, and the agent is told where.
    const left = faced((doc) => (doc.piece.extra_cards[0].text = "灰貓，靠決意過日子"));
    expect(left.markdown).toContain("灰貓，靠決意過日子。");
    expect(left.names).toHaveLength(1);
    expect(left.names[0]).toContain('"決意"');
    expect(left.names[0]).toContain("piece.extra_cards.toaster");
  });

  test("a look that says it is no animation is none (7)", () => {
    const of = (look: string) =>
      build(
        (doc) => {
          doc.piece.art_direction = look;
          doc.piece.negatives = ["第二隻貓"];
        },
        { ...slots(), art_direction: null },
      ).notes.join("\n");
    const asks = "no negative rules out a realistic texture";
    for (const look of [
      "實拍電影質感，不是動畫，也不是手繪",
      "Live-action, not animated or drawn.",
      "寫實的手繪動畫",
      "實拍，沒有動畫感",
    ])
      expect(of(look), look).not.toContain(asks);
    for (const look of ["手繪動畫的質感。", "不是照片而是手繪動畫", "絕不是實拍，是賽璐珞動畫"])
      expect(of(look), look).toContain(asks);
  });

  test("a name is read only where a face acts, and told only there (8)", () => {
    // A common word in the look is no name.
    expect(faced((doc) => (doc.piece.art_direction = "好笑來自事情太小。")).names).toEqual([]);
    expect(faced((doc) => (doc.scenes[1].beats[1].performance = "他覺得好笑")).names).toEqual([]);
    // A poster shows its words.
    const poster = faced((doc) => (doc.scenes[1].picture = "牆上的海報寫著「決意」兩個字"));
    expect(poster.markdown).toContain("牆上的海報寫著「決意」兩個字。");
    expect(poster.names).toEqual([]);
    // A face does not.
    const face = faced((doc) => {
      doc.scenes[1].picture = "海報寫著「決意」，阿傑的臉變成「決意」";
      doc.scenes[1].beats[1].performance = "「笑」";
    });
    expect(face.markdown).toContain("海報寫著「決意」，阿傑的臉變成眉頭壓低，眼睛盯著前方不眨。");
    expect(face.markdown).toContain("嘴角慢慢抬起來。");
    expect(face.names).toEqual([]);
    // Writing on a face may be either: the words stay, and the agent is told (D-97).
    for (const [field, text] of [
      ["performance", "臉上寫著「決意」"],
      ["action", "阿傑的臉上寫著「決意」"],
      ["performance", "他把臉貼著蒸籠「決意」地看"],
      ["action", "阿傑的臉上寫著「笑」"],
    ] as const) {
      const both = faced((doc) => (doc.scenes[1].beats[1][field] = text));
      expect(both.markdown).toContain(`${text}。`);
      expect(both.names, text).toHaveLength(1);
      expect(both.names[0]).toContain(`scenes.scene-2.beats[1].${field}`);
    }
    // A quoted name that is neither is still told.
    const unsure = faced((doc) => (doc.scenes[1].beats[1].action = "阿傑「決意」地往前跑"));
    expect(unsure.markdown).toContain("阿傑「決意」地往前跑。");
    expect(unsure.names).toHaveLength(1);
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

describe("the garbled segment: anchors, cuts, narration and tone (D-98)", () => {
  const made = (change: (doc: Record<string, any>) => void = () => {}) => {
    const script = comedyPiece() as Record<string, any>;
    change(script);
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: comedySlots(),
      label: null,
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    return built;
  };
  const shot = (markdown: string, n: number): string =>
    markdown.split("\n").filter((line) => /^\d+–\d+ s：/u.test(line))[n - 1] ?? "";
  const count = (text: string, words: RegExp): number => [...text.matchAll(words)].length;
  const narrate = (doc: Record<string, any>) => {
    delete doc.piece.dialogue_lock;
    doc.scenes[0].voiceover = "那天早上，只剩一顆。";
  };

  test("a move that only tells the time is named once, and what came with it stays", () => {
    const built = made((doc) => {
      Object.assign(doc.scenes[0].camera, {
        shot_size: "開場是石階的全景；右搖後婆婆出了畫面左緣",
        camera_move: "鏡頭從鞋尖上搖到臉",
        lens: "28mm，右搖後石階往右邊深處收",
        focus: "焦點隨上搖從鞋尖移到臉，右搖時移到屋頂上",
      });
      doc.scenes[0].beats[1].camera = "鏡頭向右橫搖，停在屋頂上";
      doc.scenes[0].beats[1].performance = "右搖後，他吞了一下口水。";
    });
    const first = shot(built.markdown, 1);
    expect(count(first, /右搖|向右橫搖/gu)).toBe(1);
    expect(count(first, /上搖/gu)).toBe(1);
    const after = first.slice(first.indexOf("向右橫搖"));
    for (const kept of [
      "之後，婆婆出了畫面左緣",
      "之後，石階往右邊深處收",
      "這時，焦點移到屋頂上",
      "之後，他吞了一下口水",
    ])
      expect(after, kept).toContain(kept);
    expect(first).toContain("焦點跟著從鞋尖移到臉");
    expect(built.notes.join("\n")).not.toContain("names a camera move more than once");
  });

  test("where the time could be another move's, the words stay and the count is told", () => {
    const built = made((doc) => {
      Object.assign(doc.scenes[1].camera, {
        shot_size: "開場是全景；推近停在腰上的中景；橫移停在手的特寫",
        camera_move: "機位和他的臉一樣高",
        focus: "焦點先在臉上，推近後移到蒸籠，橫移時移到手上",
      });
    });
    const second = shot(built.markdown, 2);
    expect(second).toContain("推近後移到蒸籠，橫移時移到手上");
    const told = built.notes.find((note) => note.includes("names a camera move more than once"));
    expect(told).toContain('(5–10 s): "推近" 2 times, "橫移" 2 times');
    expect(sheet(built)).not.toContain("names a camera move more than once");
  });

  test("a segment opens with its own way in, and the way out before it is told to the agent", () => {
    const built = made((doc) => {
      doc.scenes[0].camera.transition_out = "車廂消失在牆角後的那一刻硬切到下一鏡";
      doc.scenes[1].camera.transition_in = "硬切，切在他往後一沉的那一下";
      doc.scenes[1].camera.transition_out = "以動作接續剪到下一鏡";
      doc.scenes[2].camera.transition_in = "以動作接續剪進來，接住他轉身的力道";
      doc.scenes[2].camera.transition_out = "在他跳起來的那一下硬切到下一鏡";
      doc.scenes[3].camera.transition_in = "none";
    });
    expect(shot(built.markdown, 2)).toMatch(/^5–10 s：硬切，切在他往後一沉的那一下。/u);
    expect(shot(built.markdown, 3)).toMatch(/^10–15 s：以動作接續剪進來，接住他轉身的力道。/u);
    // The only words on the cut are kept, seen from this side.
    expect(shot(built.markdown, 4)).toMatch(/^15–21 s：在他跳起來的那一下硬切。/u);
    expect(built.markdown).not.toContain("下一鏡");
    expect(built.prompt.model.not_sent).toContainEqual({
      from: "scenes.scene-1.camera.transition_out",
      text: "車廂消失在牆角後的那一刻硬切到下一鏡",
      why: "the next shot says how it is cut to",
    });
    expect(built.notes.join("\n")).toContain("scenes.scene-1.camera.transition_out");
  });

  test("[Audio] ends with who may speak, and has the narrator's voice", () => {
    const built = made((doc) => {
      narrate(doc);
      doc.piece.performance += "旁白是低沉的男聲，語速慢。";
    });
    const [settings, audio] = [
      built.markdown.split("[Sequence of Events]")[0],
      built.markdown.split("[Audio]")[1],
    ];
    expect(settings).not.toContain("旁白");
    expect(settings).toContain("拯救世界的認真");
    expect(audio).toContain(
      "旁白是低沉的男聲，語速慢。只說上面引號裡的旁白和台詞，沒有其他說話聲。",
    );
    expect(built.notes.join("\n")).not.toContain("does not say how");
    expect(made().markdown).toContain("沒有旁白，只說上面引號裡的台詞。");
  });

  test("a speaker with no voice and a gag with no tone are told to the agent alone", () => {
    const built = made((doc) => {
      narrate(doc);
      doc.piece.performance = "所有人的動作都很快。";
    });
    const notes = built.notes.join("\n");
    expect(notes).toContain('does not say how "旁白" sounds');
    expect(notes).toContain("does not say how straight it is played");
    expect(sheet(built)).not.toMatch(/does not say how/u);
  });
});

/**
 * What the template of 0.24.1 dropped from a script that 0.23 printed whole
 * (D-99): the face behind an expression's bare name, every negative past the
 * third, and a beat's second where it has a decimal.
 */
describe("faces, negatives and decimal seconds the template dropped (D-99)", () => {
  const of = (script: Record<string, any>) => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: comedySlots(),
      label: "Kling 4.5",
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    return built;
  };
  const made = (change: (doc: Record<string, any>) => void = () => {}) => {
    const script = comedyPiece() as Record<string, any>;
    change(script);
    return of(script);
  };
  const count = (text: string, words: string): number => text.split(words).length - 1;
  const named = (built: { notes: string[] }): string[] =>
    built.notes.filter((note) => note.includes("a name only a card explains"));
  const GRANNY = "眼皮半垂，嘴唇輕輕抿著，眉毛一點也不動";
  const SET = "眉頭壓低，眼睛盯著前方不眨，下巴往前收緊";
  const STUCK = "眼睛睜圓，瞳孔縮小，嘴巴微微張開，整張臉停住";

  test("the golden prompt of a script that names faces, gives many negatives and half seconds", () => {
    const built = of(detailedPiece());
    const golden = fs.readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "..",
        "fixtures",
        "video-prompt",
        "model-prompt-details.md",
      ),
      "utf8",
    );
    expect(built.markdown).toBe(golden);
    expect(built.notes).toEqual([]);
    expect(built.warnings).toEqual([]);
    expect(built.prompt.model.not_sent).toEqual([]);
    expect(structure(built.markdown)).toEqual(MODEL_HEADERS);
  });

  test("a bare name that ends its clause in a performance is what the face does", () => {
    const built = made((doc) => {
      doc.scenes[0].beats[0].performance = "婆婆理所當然，只有手腕在動。";
      doc.scenes[1].beats[1].performance = "側臉對著鏡頭，是決意，下巴朝肉包抬起。";
      doc.scenes[2].beats[0].performance = "眉眼是決意，每一步都用力。";
      doc.scenes[3].beats[0].performance = "先沉一下再伸手，決意。";
      doc.scenes[6].beats[0].performance = "婆婆還是理所當然，站定以後才開口。";
      doc.scenes[6].beats[1].performance = "阿傑當機，婆婆直視前方。";
    });
    const shot = (n: number): string => shotLine(built.markdown, n);
    expect(shot(1)).toContain(`婆婆${GRANNY}，只有手腕在動。`);
    // "是" at the head of its clause goes with the name. What the field says of the chin
    // itself is said once, and a word for the whole face goes before one told part by part (D-101).
    expect(shot(2)).toContain("側臉對著鏡頭，眉頭壓低，眼睛盯著前方不眨，下巴朝肉包抬起。");
    expect(shot(3)).toContain(`${SET}，每一步都用力。`);
    expect(shot(3)).not.toContain("眉眼是");
    expect(shot(4)).toContain(`先沉一下再伸手，${SET}。`);
    expect(shot(7)).toContain(`婆婆還是${GRANNY}，站定以後才開口。`);
    expect(shot(7)).toContain(`阿傑${STUCK}，婆婆直視前方。`);
    // Each shot that names a face is given it: the model reads no name.
    expect(count(built.markdown, "眉頭壓低，眼睛盯著前方不眨")).toBe(3);
    expect(count(built.markdown, GRANNY)).toBe(2);
    expect(built.markdown).not.toMatch(/理所當然|決意|當機/u);
    expect(named(built)).toEqual([]);
  });

  test("a name its clause goes on after, a denied one and one in a list stay, and are told", () => {
    for (const text of ["婆婆理所當然地開口。", "阿傑沒有當機，手還在動。", "阿傑當機、發呆。"]) {
      const built = made((doc) => (doc.scenes[6].beats[1].performance = text));
      expect(shotLine(built.markdown, 7), text).toContain(text);
      expect(named(built), text).toHaveLength(1);
      expect(named(built)[0]).toContain("scenes.scene-7.beats[1].performance");
    }
    // What happens is no face: the same word in an action is a word.
    const action = made((doc) => {
      doc.scenes[6].beats[1].action = "收銀機當機，兩個人都愣住。";
      doc.scenes[6].beats[1].performance = "捧著肉包的手停在胸口。";
    });
    expect(shotLine(action.markdown, 7)).toContain("收銀機當機，兩個人都愣住。");
    expect(named(action)).toEqual([]);
  });

  test("a bare name said of no face stays in a performance, and is told", () => {
    // A name is a word too: what a voice, a step or a machine is like is no face.
    for (const text of [
      "語氣理所當然。",
      "收銀機當機，阿傑愣住。",
      "每一步都很決意。",
      "發呆、當機，手還捧著肉包。",
    ]) {
      const built = made((doc) => (doc.scenes[6].beats[1].performance = text));
      expect(shotLine(built.markdown, 7), text).toContain(text);
      expect(named(built), text).toHaveLength(1);
      expect(named(built)[0]).toContain("scenes.scene-7.beats[1].performance");
    }
    // After a pronoun, a word for the face, or 也 and 還是 with nothing else before, it is the face.
    const built = made((doc) => {
      doc.scenes[1].beats[1].performance = "他決意，下巴朝肉包抬起。";
      doc.scenes[2].beats[0].performance = "一臉決意，每一步都用力。";
      doc.scenes[6].beats[0].performance = "婆婆站定，還是理所當然。";
      doc.scenes[6].beats[1].performance = "這時阿傑也當機，手停在胸口。";
    });
    expect(shotLine(built.markdown, 2)).toContain("他眉頭壓低，眼睛盯著前方不眨，下巴朝肉包抬起。");
    expect(shotLine(built.markdown, 3)).toContain(`一臉${SET}，每一步都用力。`);
    expect(shotLine(built.markdown, 7)).toContain(`婆婆站定，還是${GRANNY}。`);
    expect(shotLine(built.markdown, 7)).toContain(`這時阿傑也${STUCK}，手停在胸口。`);
    expect(named(built)).toEqual([]);
  });

  test("a field that already says what the face does keeps its name, and nothing is added", () => {
    const built = made((doc) => {
      doc.scenes[1].beats[1].performance = `他的臉換成「決意」，${SET}。`;
      doc.scenes[6].beats[1].performance =
        "阿傑當機，眼睛睜圓；瞳孔縮小、嘴巴微微張開、整張臉停住。";
    });
    expect(shotLine(built.markdown, 2)).toContain(`他的臉換成「決意」，${SET}。`);
    expect(count(shotLine(built.markdown, 2), "眉頭壓低")).toBe(1);
    expect(shotLine(built.markdown, 7)).toContain(
      "阿傑當機，眼睛睜圓；瞳孔縮小、嘴巴微微張開、整張臉停住。",
    );
    expect(count(shotLine(built.markdown, 7), "眼睛睜圓")).toBe(1);
    expect(named(built)).toEqual([]);
    // Named twice in one field, the face is given once.
    const twice = made(
      (doc) => (doc.scenes[6].beats[1].performance = "阿傑當機，過了三秒還是當機。"),
    );
    expect(shotLine(twice.markdown, 7)).toContain(`阿傑${STUCK}，過了三秒還是當機。`);
    expect(named(twice)).toEqual([]);
  });

  test("the reader takes a name where a face acts, whoever's card has it", () => {
    const cards = [
      {
        id: "a",
        names: "阿傑",
        text: "上班族",
        expressions: [{ name: "當機", text: "眼睛睜圓，嘴巴微張。" }],
      },
      {
        id: "b",
        names: "婆婆",
        text: "鄰居",
        expressions: [
          { name: "當機", text: "眉毛抬高，手停在半空" },
          { name: "笑", text: "嘴角慢慢抬起來" },
          { name: "deadpan", text: "half-closed eyes, flat mouth" },
        ],
      },
    ];
    const { read, left } = expressionReader(cards);
    const acts = { acts: true };
    // With one name on two cards, the subject named last before it is meant.
    expect(read("阿傑當機，婆婆也當機。", acts)).toBe(
      "阿傑眼睛睜圓，嘴巴微張，婆婆也眉毛抬高，手停在半空。",
    );
    expect(read("臉朝鏡頭，是當機。", { acts: true, own: cards[1] })).toBe(
      "臉朝鏡頭，眉毛抬高，手停在半空。",
    );
    // Only in a field where a face acts, and never a single character inside a word.
    expect(read("阿傑當機，婆婆也當機。")).toBe("阿傑當機，婆婆也當機。");
    expect(read("他覺得好笑。", acts)).toBe("他覺得好笑。");
    expect(left("他覺得好笑。", true)).toEqual([]);
    // A name in Latin letters is a word of its own, and leaves a sentence its capital.
    expect(read("Deadpan; one slow blink.", acts)).toBe(
      "Half-closed eyes, flat mouth; one slow blink.",
    );
    expect(read("She deadpanned.", acts)).toBe("She deadpanned.");
    // What a quote holds is never a bare name.
    expect(read("牌子寫著「今天當機」。", acts)).toBe("牌子寫著「今天當機」。");
    // What stands before the name in its clause says whose it is: a card with a face, a
    // pronoun or a word for the face. A card with no face and any other word leave it a word.
    const props = [...cards, { id: "c", names: "收銀機", text: "攤子上的舊機器" }];
    const mixed = expressionReader(props);
    for (const text of ["收銀機當機，阿傑愣住。", "阿傑的手機當機。", "語氣很deadpan。"]) {
      expect(mixed.read(text, acts), text).toBe(text);
      expect(mixed.left(text, true), text).toHaveLength(1);
    }
    expect(mixed.read("她的臉當機，兩人都當機。", { acts: true, own: cards[1] })).toBe(
      "她的眉毛抬高，手停在半空，兩人都當機。",
    );
    expect(read("She stays deadpan.", acts)).toBe("She stays half-closed eyes, flat mouth.");
    expect(read("The register goes deadpan.", acts)).toBe("The register goes deadpan.");
  });

  const NEGATIVES = [
    "不要字幕。",
    "不要片名、浮水印，或其他疊在畫面上的字。",
    "不要照片質感或 3D 算圖質感的畫面。",
    "不要旁白，或台詞以外的說話聲。",
    "不要罐頭笑聲。",
    "不要小學生入鏡（石階中段的那一個鏡頭除外）。",
    "不要安全帽掉下來或不見。",
    "不要直升機、無人機、熱氣球。",
    "不要肉包長出臉或手腳。",
    "不要多一隻或少一隻的手、多出來的手指（阿傑的手被殘影拉長除外）。",
  ];

  test("every negative is sent as a sentence of the last line, each once", () => {
    const built = of(detailedPiece());
    expect(lastLineOf(built.markdown)).toBe(NEGATIVES.join(""));
    expect(built.prompt.model.not_sent).toEqual([]);
    // In the same words twice, with or without 不要, is once; the one with an exception stays.
    expect(
      built.prompt.model.left_out.filter(({ from }) => from.startsWith("piece.negatives")),
    ).toEqual([
      { from: "piece.negatives[7]", text: "不要罐頭笑聲", said_in: "piece.negatives[3]" },
      { from: "piece.negatives[8]", text: "小學生入鏡", said_in: "piece.negatives[4]" },
    ]);
    expect(sheet(built)).toContain('"不要罐頭笑聲" (piece.negatives[7]): said in');
    expect(built.notes.join("\n")).not.toMatch(/negatives/u);
  });

  test("two exceptions to one negative are two, and subtitles with an exception keep their list", () => {
    const two = made((doc) => {
      doc.piece.negatives = [
        { text: "嘴巴在動", except: "說台詞時" },
        { text: "嘴巴在動", except: "阿傑喘氣時" },
        "嘴巴在動",
      ];
    });
    expect(lastLineOf(two.markdown)).toBe(
      "不要字幕。不要嘴巴在動（說台詞時除外）。不要嘴巴在動（阿傑喘氣時除外）。",
    );
    const signs = made((doc) => {
      doc.piece.negatives = [{ text: "字幕", except: "片尾的攤車招牌" }, "字幕、浮水印"];
    });
    expect(lastLineOf(signs.markdown)).toBe("不要字幕（片尾的攤車招牌除外）。不要字幕、浮水印。");
    const plain = made((doc) => (doc.piece.negatives = ["字幕或浮水印", "字幕組的名字"]));
    expect(lastLineOf(plain.markdown)).toBe("不要字幕。不要浮水印。不要字幕組的名字。");
    // The word that joined the list to its subtitles goes with them.
    const joined = made(
      (doc) =>
        (doc.piece.negatives = [
          "字幕，或任何文字",
          "字幕、以及片名",
          "subtitles, or any on-screen text",
        ]),
    );
    expect(lastLineOf(joined.markdown)).toBe(
      "不要字幕。不要任何文字。不要片名。不要 any on-screen text.",
    );
  });

  test("a long line of negatives is told to the agent alone, and none is left out for it", () => {
    const things = Array.from({ length: 40 }, (_, n) => `第 ${n + 2} 顆從蒸籠裡掉出來的肉包`);
    const built = made((doc) => (doc.piece.negatives = things));
    const last = lastLineOf(built.markdown);
    for (const thing of things) expect(last).toContain(`不要${thing}。`);
    expect(built.prompt.model.not_sent).toEqual([]);
    const told = built.notes.filter((note) => note.startsWith("The line of negatives has"));
    expect(told).toHaveLength(1);
    expect(told[0]).toContain(`${Array.from(last).length} characters in 41 sentences`);
    expect(told[0]).toContain("over the 400 aimed for (a guide, not a limit)");
    expect(sheet(built)).not.toContain("The line of negatives");
    // The final pass may cut any of the piece's own, and never 不要字幕。
    const { model } = built.prompt;
    const without = (text: string) =>
      checkFinalPrompt({ model, text: built.markdown.replace(text, "") });
    expect(without(`不要${things[7]}。`).problems).toEqual([]);
    expect(without("不要字幕。").problems.join("\n")).toContain("A standing negative is never cut");
  });

  test("a beat that starts or ends on a decimal says its seconds under the shot's whole ones", () => {
    const built = made();
    const shot = (n: number): string => shotLine(built.markdown, n);
    expect(built.markdown.match(/^\S+ s：/gmu)).toEqual([
      "0–5 s：",
      "5–10 s：",
      "10–15 s：",
      "15–21 s：",
      "21–27 s：",
      "27–32 s：",
      "32–37 s：",
      "37–42 s：",
    ]);
    expect(shot(1)).toContain("0–2.5 s，婆婆用右手搖了一下銅鈴");
    expect(shot(1)).toContain("2.5–5 s，阿傑從畫面左邊大步跑進來");
    expect(shot(3)).toContain("10–12.2 s，肉包一階一階往上彈");
    expect(shot(7)).toContain("34.4–37 s，兩個人都不動");
    // A line says the second it is said at, a whole one too (D-101).
    expect(shot(1)).toContain('3.5 s，婆婆說："慢慢來。"');
    expect(shot(2)).toContain('8 s，阿傑說："最後一顆！"');
    // A beat on whole seconds says its own as well; the one the script marks says its whole second.
    expect(shot(5)).toContain("21–24 s，阿傑翻上車頂");
    expect(shot(5)).toContain("第 24 秒，車廂晃了一下");
    expect(shot(5)).not.toContain("24–27 s");
    expect(built.notes).toEqual([]);
  });

  test("the keyframe keeps its whole second, and the beat after it says its decimal", () => {
    const built = made((doc) => {
      const [first, marked] = doc.scenes[1].beats;
      doc.scenes[1].beats = [
        first,
        { ...marked, seconds: [2, 3.5] },
        { seconds: [3.5, 5], action: "肉包滾出畫面右邊。" },
      ];
    });
    const second = shotLine(built.markdown, 2);
    expect(second).toContain("第 7 秒，");
    expect(second).not.toContain("7–8.5 s");
    expect(second).toContain("8.5–10 s，肉包滾出畫面右邊。");
    expect(second).toMatch(/^5–10 s：/u);
  });

  test("a second that a field writes itself is still told to the agent, a beat's own is not", () => {
    const built = made((doc) => (doc.scenes[0].beats[1].action = "阿傑在 2.5 s 的時候跑進來。"));
    const told = built.notes.filter((note) => note.includes("a second with a decimal"));
    expect(told).toHaveLength(1);
    expect(told[0]).toContain('(0–5 s): "2.5 s"');
    expect(told[0]).not.toContain("0–2.5 s");
  });

  test("in the final pass a beat's seconds go with their sentence, never alone", () => {
    const built = made();
    const { model } = built.prompt;
    const sentence =
      "2.5–5 s，阿傑從畫面左邊大步跑進來，在攤車前面煞住，身體停了，外套還往前飄了一下，右手伸向那顆肉包。";
    expect(built.markdown).toContain(sentence);
    const whole = checkFinalPrompt({ model, text: built.markdown.replace(sentence, "") });
    expect(whole.problems).toEqual([]);
    expect(whole.cuts.map((cut) => cut.from)).toEqual([sentence]);
    const alone = checkFinalPrompt({ model, text: built.markdown.replace("2.5–5 s，", "") });
    expect(alone.problems.join("\n")).toContain("a sentence goes whole or stays whole");
  });
});

/**
 * What the owner's comparison with the prompt of 0.23 still found gone or
 * wrong in 0.24.2 (D-101): the seconds of a beat, a move and a line on whole
 * seconds, a move told before the action that starts it and told twice in
 * other words, a face joined to words that say the same, and a 時 no
 * exception has.
 */
describe("whole seconds, moves in their order and faces that join (D-101)", () => {
  const of = (script: Record<string, any>) => {
    const built = buildVideoPrompt({
      story: "a-story",
      rewrite: { id: "rewrite-1", style: "short-gag" },
      script,
      slots: comedySlots(),
      label: "Kling 4.5",
    });
    if (!built.ok) throw new Error(built.problems.join("; "));
    return built;
  };
  const timed = (change: (doc: Record<string, any>) => void = () => {}) => {
    const script = timedPiece();
    change(script);
    return of(script);
  };
  const comedy = (change: (doc: Record<string, any>) => void = () => {}) => {
    const script = comedyPiece() as Record<string, any>;
    change(script);
    return of(script);
  };
  const count = (text: string, words: string): number => text.split(words).length - 1;
  const SET = "眉頭壓低，眼睛盯著前方不眨，下巴往前收緊";
  const GRANNY = "眼皮半垂，嘴唇輕輕抿著，眉毛一點也不動";

  test("each beat of a shot says its seconds, whole ones too, under the shot's own", () => {
    const built = timed();
    const shot = (n: number): string => shotLine(built.markdown, n);
    expect(built.markdown.match(/^\S+ s：/gmu)).toEqual([
      "0–5 s：",
      "5–10 s：",
      "10–15 s：",
      "15–21 s：",
      "21–27 s：",
      "27–32 s：",
      "32–37 s：",
      "37–42 s：",
    ]);
    for (const beat of [
      "0–2 s，婆婆用右手搖了一下銅鈴",
      "2–3 s，阿傑從畫面左邊大步跑進來",
      "3–5 s，他的右手伸向那顆肉包",
    ])
      expect(shot(1), beat).toContain(beat);
    for (const beat of ["15–17 s，肉包沿著屋脊", "17–18 s，他用右手拍下", "18–21 s，他探出欄杆"])
      expect(shot(4), beat).toContain(beat);
    // A beat with a decimal says its seconds as it did.
    expect(shot(3)).toContain("10–12.2 s，肉包一階一階往上彈");
    expect(shot(5)).toContain("21–24 s，阿傑翻上車頂");
    expect(built.notes.join("\n")).not.toMatch(/a second with a decimal|more than one second/u);
  });

  test("one beat that runs its whole shot does not say the shot's seconds again", () => {
    const built = comedy((doc) => {
      doc.scenes[2].beats = [{ seconds: [0, 5], action: "肉包一階一階往上彈。" }];
      doc.scenes[2].dialogue = [{ speaker: "小學生", line: "叔叔加油。", at_seconds: 3 }];
    });
    const third = shotLine(built.markdown, 3);
    expect(third).toMatch(/^10–15 s：/u);
    expect(third).not.toContain("10–15 s，");
    expect(third).toContain("肉包一階一階往上彈。");
    // Its line still says when it is said.
    expect(third).toContain('13 s，小學生說："叔叔加油。"');
  });

  test("a line says its second, a whole one too, and a cue inside a beat says its own", () => {
    const built = timed((doc) => {
      doc.scenes[0].sound = {
        bed: "清晨市場的環境音",
        music: null,
        cues: [{ at: 1, sound: "一隻鳥叫了一聲", serves: "清晨" }],
      };
    });
    const shot = (n: number): string => shotLine(built.markdown, n);
    expect(shot(1)).toContain('4 s，婆婆說："慢慢來。"');
    expect(shot(2)).toContain('8 s，阿傑說："最後一顆！"');
    expect(shot(4)).toContain('18 s，阿傑說："交給我！"');
    expect(shot(1)).toContain("1 s，一隻鳥叫了一聲。");
    // A beat's own sound is heard from its start: the beat has said when.
    expect(shot(1)).not.toMatch(/\d s，銅鈴的五個音/u);
    // What is heard at one second says it once.
    const both = timed((doc) => {
      doc.scenes[0].sound = {
        bed: "清晨市場的環境音",
        music: null,
        cues: [{ at: 4, sound: "蒸籠蓋跳了一下", serves: "她開口的那一下" }],
      };
    });
    expect(shotLine(both.markdown, 1)).toContain('4 s，蒸籠蓋跳了一下。婆婆說："慢慢來。"');
  });

  test("a beat's move says the seconds it runs, after the action that starts it", () => {
    const built = timed();
    const fourth = shotLine(built.markdown, 4);
    const move = "17–21 s，鏡頭升高：跟著貨梯沿鋼架同速上升，阿傑和頭頂的纜車都在畫面裡。";
    expect(fourth).toContain(move);
    const at = (words: string): number => {
      expect(fourth, words).toContain(words);
      return fourth.indexOf(words);
    };
    // The beats before it, the action it starts on, the move, and then how that beat is played.
    expect(at("15–17 s，肉包沿著屋脊")).toBeLessThan(at("17–18 s，他用右手拍下"));
    expect(at("17–18 s，他用右手拍下")).toBeLessThan(at(move));
    expect(at(move)).toBeLessThan(at("身體往下一沉，隨即挺直。"));
    expect(at(move)).toBeLessThan(at("18–21 s，他探出欄杆"));
    // The seconds say how far it runs: no words for it.
    expect(fourth).not.toMatch(/一直到這一段結束|一直到後面的動作/u);
  });

  test("a move that starts with the shot opens it, with its seconds when it ends before the shot", () => {
    const built = timed();
    const first = shotLine(built.markdown, 1);
    expect(first).toContain(
      "0–2 s，鏡頭下降：從石階上方的屋頂降到攤車旁的人眼高度，落在平視的全景。",
    );
    expect(first.indexOf("0–2 s，鏡頭下降")).toBeLessThan(first.indexOf("0–2 s，婆婆用右手"));
    // One that runs the whole shot is the shot's, with no seconds of its own.
    const whole = timed((doc) => (doc.scenes[0].beats[0].camera_through = "end"));
    const line = shotLine(whole.markdown, 1);
    expect(line).toContain("鏡頭下降：從石階上方的屋頂");
    expect(line).not.toMatch(/\d s，鏡頭下降/u);
  });

  test("a move the action tells the time by stays ahead of it", () => {
    const built = comedy((doc) => {
      doc.scenes[0].camera.camera_move = "機位在膝蓋高度";
      doc.scenes[0].beats[1].camera = "鏡頭向右橫搖，停在屋頂上";
      doc.scenes[0].beats[1].action = "右搖後，阿傑從畫面左邊跑進來。";
    });
    const first = shotLine(built.markdown, 1);
    expect(first).toContain("2.5–5 s，鏡頭向右橫搖，停在屋頂上。之後，阿傑從畫面左邊跑進來。");
  });

  test("an action timed by an earlier pan keeps its interval before a different move", () => {
    const built = timed((doc) => {
      doc.scenes[3].camera.camera_move = "鏡頭右搖";
      doc.scenes[3].beats[1].action = "右搖後，他按下按鈕。";
      doc.scenes[3].beats[1].camera = "鏡頭升高";
    });
    const fourth = shotLine(built.markdown, 4);
    expect(fourth).toContain("17–18 s，之後，他按下按鈕。17–21 s，鏡頭升高。");
    expect(fourth.indexOf("鏡頭右搖")).toBeLessThan(fourth.indexOf("他按下按鈕"));
  });

  test.each([true, false])(
    "the first beat keeps its move's interval when the shot wording is longer: %s",
    (longShot) => {
      const detail = "鏡頭下降，從石階上方的屋頂降到攤車旁的人眼高度，落在平視的全景";
      const build = (through?: "end") =>
        timed((doc) => {
          doc.scenes[3].camera.camera_move = longShot ? detail : "Crane down";
          doc.scenes[3].beats[0].camera = longShot ? "Crane down" : detail;
          delete doc.scenes[3].beats[0].camera_through;
          if (through) doc.scenes[3].beats[0].camera_through = through;
        });
      const fourth = shotLine(build().markdown, 4);
      expect(fourth).toContain(`15–17 s，${detail}。`);
      expect(count(fourth, "下降")).toBe(1);
      expect(fourth.indexOf(detail)).toBeLessThan(fourth.indexOf("15–17 s，肉包"));
      const whole = shotLine(build("end").markdown, 4);
      expect(whole).toContain(`${detail}。`);
      expect(whole).not.toMatch(/\d s，鏡頭下降/u);
    },
  );

  test("a moving camera keeps its seconds when the subject stays still", () => {
    const built = timed((doc) => {
      doc.scenes[3].camera.camera_move = "起幅不動";
      doc.scenes[3].beats[1].camera = "鏡頭升高，阿傑不動。";
    });
    expect(shotLine(built.markdown, 4)).toContain("17–21 s，鏡頭升高，阿傑不動。");
  });

  test.each([
    "固定機位",
    "機位固定",
    "鏡頭固定",
    "鏡頭完全不動",
    "Static",
    "起幅不動",
    "畫面不動",
    "鏡頭停住不動",
    "機位停住不動",
    "机位停住不动",
    "不動",
    "停住不動",
  ])("a still camera has no movement seconds: %s", (camera) => {
    const built = timed((doc) => {
      doc.scenes[3].camera.camera_move = "起幅不動";
      doc.scenes[3].beats[1].camera = camera;
    });
    const fourth = shotLine(built.markdown, 4);
    expect(fourth).not.toContain("17–21 s，");
    expect(fourth).toContain("17–18 s，他用右手拍下");
  });

  test("a rise, a descent and a move named in English are one move, told once", () => {
    const built = timed();
    const [first, fourth] = [shotLine(built.markdown, 1), shotLine(built.markdown, 4)];
    expect(count(first, "下降")).toBe(1);
    expect(first).not.toContain("從屋頂降到攤車旁的人眼高度");
    expect(fourth).not.toMatch(/crane up/iu);
    expect(count(fourth, "升高")).toBe(1);
    // What the shot's camera says beside the move stays.
    expect(fourth).toContain("起幅不動。");
    const { not_sent } = built.prompt.model;
    expect(not_sent).toContainEqual({
      from: "scenes.scene-1.camera.camera_move",
      text: "下降，從屋頂降到攤車旁的人眼高度",
      why: "move told twice",
    });
    expect(not_sent).toContainEqual({
      from: "scenes.scene-4.camera.camera_move",
      text: "他拍下按鈕以後 crane up 跟著貨梯上升",
      why: "move told twice",
    });
    expect(
      built.notes.filter((note) => note.includes("tells one camera move more than once")),
    ).toHaveLength(2);
    // Other moves named in English are found the same way.
    const english = comedy((doc) => {
      doc.scenes[2].camera.camera_move = "起幅不動；她開口時 push in 到吸管";
      doc.scenes[2].beats[1].camera = "Push in：從全景推到她咬著的吸管，停住";
    });
    const third = shotLine(english.markdown, 3);
    expect(third).not.toMatch(/push in/iu);
    expect(count(third, "推近")).toBe(1);
    expect(third).toContain("12.2–15 s，鏡頭推近：從全景推到她咬著的吸管，停住。");
  });

  test("a face after a word for the face stands without that word", () => {
    const built = comedy((doc) => {
      doc.scenes[2].beats[0].performance = "眉眼是決意，每一步都用力。";
      doc.scenes[3].beats[0].performance = "阿傑的表情是決意，身體往前傾。";
      doc.scenes[6].beats[0].performance = "婆婆臉上還是理所當然，站定以後才開口。";
    });
    const shot = (n: number): string => shotLine(built.markdown, n);
    expect(shot(3)).toContain(`${SET}，每一步都用力。`);
    expect(shot(3)).not.toContain("眉眼是");
    expect(shot(4)).toContain(`阿傑的${SET}，身體往前傾。`);
    expect(shot(4)).not.toContain("表情是");
    // A word between ("還是") stays: it says the face has not changed.
    expect(shot(7)).toContain(`婆婆還是${GRANNY}，站定以後才開口。`);
    expect(shot(7)).not.toContain("臉上");
    expect(built.notes.join("\n")).not.toContain("a name only a card explains");
  });

  test("the reader joins a face to the words around it", () => {
    const cards = [
      {
        id: "a",
        names: "阿傑",
        text: "外送員",
        expressions: [
          { name: "決意", text: "眉頭壓低，眼睛盯著前方不眨，下巴往前收緊" },
          { name: "定住", text: "整張臉停住不動" },
        ],
      },
    ];
    const { read } = expressionReader(cards);
    const acts = { acts: true };
    expect(read("眉眼是決意，字字用力。", acts)).toBe(`${SET}，字字用力。`);
    expect(read("表情是決意。", acts)).toBe(`${SET}。`);
    expect(read("他臉上是決意。", acts)).toBe(`他${SET}。`);
    expect(read("神情也是決意。", acts)).toBe(`也是${SET}。`);
    expect(read("他的臉是「決意」。", acts)).toBe(`他的${SET}。`);
    // A face that names no part of the face first keeps the word it is said of.
    expect(read("表情是定住。", acts)).toBe("表情是整張臉停住不動。");
    // A side of the face, or a face that is one of a kind, is no bare word for it.
    expect(read("側臉是決意。", acts)).toBe(`側臉是${SET}。`);
    expect(read("一臉決意，每一步都用力。", acts)).toBe(`一臉${SET}，每一步都用力。`);
    // What the field says of a part of the face itself, right before or after, is said once.
    expect(read("側臉朝右，是決意，下巴朝車尾抬起。", acts)).toBe(
      "側臉朝右，眉頭壓低，眼睛盯著前方不眨，下巴朝車尾抬起。",
    );
    expect(read("眉頭一挑，是決意。", acts)).toBe("眉頭一挑，眼睛盯著前方不眨，下巴往前收緊。");
    expect(read("他決意，下巴抬高，眉頭也抬高。", acts)).toBe(
      "他眉頭壓低，眼睛盯著前方不眨，下巴抬高，眉頭也抬高。",
    );
    // Another part, or the same one in another sentence, takes nothing from the face.
    expect(read("側臉朝右，是決意，手指收緊。", acts)).toBe(`側臉朝右，${SET}，手指收緊。`);
    expect(read("是決意。下巴朝車尾抬起。", acts)).toBe(`${SET}。下巴朝車尾抬起。`);
  });

  test("a face in a shot loses the clause its field says again", () => {
    const built = timed();
    const fourth = shotLine(built.markdown, 4);
    expect(fourth).toContain("側臉朝右，眉頭壓低，眼睛盯著前方不眨，下巴朝纜車抬起。");
    expect(count(fourth, "下巴")).toBe(1);
  });

  test("an exception is said as it is given: 時 only where it has one", () => {
    const said = (text: string, except: string): string => negativeSentence({ text, except }).text;
    expect(said("阿姨入鏡", "開頭的兩個鏡頭，和最後一個鏡頭")).toBe(
      "不要阿姨入鏡（開頭的兩個鏡頭，和最後一個鏡頭除外）。",
    );
    expect(said("多出來的手", "最後一個鏡頭開始時，阿姨只有右肩在畫面右緣入畫")).toBe(
      "不要多出來的手（最後一個鏡頭開始時，阿姨只有右肩在畫面右緣入畫除外）。",
    );
    expect(said("嘴巴在動", "說台詞時，以及當機時微張的嘴")).toBe(
      "不要嘴巴在動（說台詞時，以及當機時微張的嘴除外）。",
    );
    expect(said("嘴巴在動", "當機時微張的嘴")).toBe("不要嘴巴在動（當機時微張的嘴除外）。");
    // One that says when keeps its own word for it, once.
    expect(said("嘴巴在動", "說台詞時")).toBe("不要嘴巴在動（說台詞時除外）。");
    expect(said("嘴巴在動", "當他說台詞的時候")).toBe("不要嘴巴在動（他說台詞時除外）。");
    expect(said("mouth movement", "when Pip speaks")).toBe(
      "不要 mouth movement（when Pip speaks 除外）。",
    );
    const built = timed((doc) => {
      doc.piece.negatives.push({ text: "嘴巴在動", except: "當機時微張的嘴" });
    });
    const last = lastLineOf(built.markdown);
    expect(last).toContain("不要嘴巴在動（當機時微張的嘴除外）。");
    expect(last).toContain("不要小學生入鏡（石階中段的那一個鏡頭除外）。");
    expect(last).toContain("（阿傑的手被殘影拉長除外）。");
    expect(last).not.toMatch(/時時除外|鏡頭時除外/u);
  });

  test("the golden prompt of a script timed on whole seconds", () => {
    const built = timed();
    const golden = fs.readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "..",
        "fixtures",
        "video-prompt",
        "model-prompt-timed.md",
      ),
      "utf8",
    );
    expect(built.markdown).toBe(golden);
    expect(structure(built.markdown)).toEqual(MODEL_HEADERS);
    expect(built.warnings).toEqual([]);
  });
});
