import { describe, expect, test } from "vite-plus/test";
import {
  type LayerRules,
  parseLayer,
  resolveScriptType,
  resolveVideoPromptSlots,
  type ResolvedVideoPromptSlots,
} from "../../src/core/compose.ts";
import { BungoError } from "../../src/core/errors.ts";
import { scriptOf, validateAlignment, validateScript } from "../../src/core/rewrite.ts";
import {
  buildVideoPrompt,
  VIDEO_PROMPT_SECTIONS,
  videoPromptMarkdown,
} from "../../src/core/videoprompt.ts";
import { secondsOf, videoScriptProblems } from "../../src/core/videoscript.ts";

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
          motivation: "the stillness is the joke",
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
      'scenes[1].dialogue[0] speaks the locked line "Not today, toaster." at 10 s; the lock puts it at 8 s',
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
      "scenes[0] needs a camera: a camera section, or camera on a beat",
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
    const headings = built.markdown.split("\n").filter((line) => line.startsWith("## "));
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
      built.markdown.startsWith("# Single-shot video, 12 seconds\n\nFor: any video model\n"),
    ).toBe(true);
    expect(videoPromptMarkdown(built.prompt)).toBe(built.markdown);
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
    const md = built.markdown;
    expect(md).toContain("- 0–7 s · scene-1: Pip sits on the counter, watching the toaster");
    expect(md).toContain("  - 3–7 s: The lever clicks down; Pip leans in.");
    expect(md).toContain("  - 10.5–12 s: The toast launches.");
    expect(md).toContain("  - 10.5–12 s: Crash zoom onto Pip's face");
    expect(md).toContain("- 0–7 s · scene-1: wide; locked off — the stillness is the joke");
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
      slots: { art_direction: null, cards: [] },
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
    expect(built.markdown).toContain(
      "## 1. Art direction\n\n- Soft pastel gouache, visible paper grain.",
    );
    expect(built.markdown).toContain("- Pip, a small grey cat: round, short-legged");
    expect(built.markdown).toContain('  - Expression "wide-eyed": eyes fully open, ears flat');
    expect(built.markdown).toContain("- the chrome toaster (prop): one dent");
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
