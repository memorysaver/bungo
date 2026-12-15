import { describe, expect, test } from "vite-plus/test";
import {
  buildFrameSheet,
  framesOf,
  checkCinematography,
  scenesOf,
  validateAlignment,
  validateFrames,
  validateLockCards,
  validateScript,
  type LockCards,
} from "../../src/core/rewrite.ts";

const GOAL = "goal-1";

const LOCK_CARDS: LockCards = {
  schema: "bungo-lock-cards/v1",
  anchor: {
    format: "vertical frame",
    light: "one hard source",
    colour: {
      dominant: "black owns the frame",
      accents: "gold only punctuates",
      saturation: "low except the accent",
      contrast: "high",
      blacks: "true black",
      highlights: "a thin bright rim",
    },
    texture: "cel shading, clean line",
    sound: "a low bed, never a voice",
    negatives: ["no thruster flame"],
  },
  cards: [
    {
      id: "satellite",
      names: "the sail satellite",
      text: "a silver boxy satellite under a huge thin golden sail",
      reference_images: ["refs/opening.png"],
    },
  ],
};

function v2Doc() {
  const camera = {
    shot_size: "extreme wide",
    camera_move: "slow dolly in",
    motivation: "the focal line pulls the viewer out",
    lens: "wide, the gulf stays vast",
    focus: "deep",
    vfx: { technique: "layered-parallax", serves: "the distance" },
    light: "gold from frame left onto the sail's near face",
    colour: {
      dominant: "black",
      accent: "gold at the limb",
      rest: "everything else stays grey",
      departures: [],
    },
  };
  return {
    schema: "bungo-script/v2",
    goal_ref: GOAL,
    sound: { bed: "a low bed under the whole piece", music: null },
    seams: [
      {
        from: null,
        to: "scene-1",
        kind: "continuous-move",
        carries: "the dolly",
        state: "the Sun small at frame left, black owning the frame",
        sound: null,
      },
      {
        from: "scene-1",
        to: "scene-2",
        kind: "continuous-move",
        carries: "the gold rim",
        state: "the ring centred, the sail entering from below",
        sound: "the bed thins across the seam",
      },
      {
        from: "scene-2",
        to: null,
        kind: "continuous-move",
        carries: "the dolly settling",
        state: "the pearl string receding, held",
        sound: null,
      },
    ],
    scenes: [
      {
        id: "scene-1",
        picture: "A paper Sun on a dark card",
        voiceover: "The Sun bends light.",
        timing_seconds: "8",
        on_screen: "550 AU",
        sound: {
          bed: "holds",
          cues: [{ on: "bends light", sound: "a soft swell", serves: "the bend" }],
          music: null,
        },
        camera,
      },
      {
        id: "scene-2",
        picture: "A string of pearls drifting out",
        voiceover: "Each pearl relays the picture home.",
        timing_seconds: "10",
        on_screen: null,
        sound: {
          bed: "opens",
          cues: [{ at: 2, sound: "a ping", serves: "the relay" }],
          music: null,
        },
        camera,
      },
    ],
  };
}

function framesDoc() {
  const frame = (id: string, scene: string, moment: string, at: number) => ({
    id,
    scene,
    moment,
    at_seconds: at,
    same_as: null,
    cards: ["satellite"],
    reference_images: ["reference-images/1-opening.png"],
    composition: "wide and deep, the subject low in frame, the top left empty",
    content: "the satellite under its sail, lit face toward camera",
    depth: "sail in front, black behind",
    light: "gold from frame left onto the near face",
    colour: { dominant: "black", accent: "gold at the rim", rest: "grey" },
    keep_clear: "the top left corner",
    negatives: ["no second satellite"],
  });
  return {
    schema: "bungo-frames/v1",
    goal_ref: GOAL,
    frames: [
      frame("scene-1.start", "scene-1", "start", 0),
      frame("scene-1.end", "scene-1", "end", 8),
      {
        id: "scene-2.start",
        scene: "scene-2",
        moment: "start",
        at_seconds: 0,
        same_as: "scene-1.end",
      },
      frame("scene-2.end", "scene-2", "end", 10),
    ],
  };
}

describe("shot book: lock cards (D-50)", () => {
  test("an anchor names all six colour fields and cards cite configured images", () => {
    expect(validateLockCards(LOCK_CARDS, ["refs/opening.png"])).toEqual([]);
    const noBlacks = structuredClone(LOCK_CARDS) as unknown as {
      anchor: { colour: Record<string, unknown> };
    };
    delete noBlacks.anchor.colour["blacks"];
    expect(validateLockCards(noBlacks, ["refs/opening.png"])).toContain(
      "anchor.colour needs blacks",
    );
    expect(validateLockCards(LOCK_CARDS, [])).toContain(
      'cards[0] reference image "refs/opening.png" is not one of the script type\'s configured reference_images',
    );
  });
});

describe("shot book: the v2 script (D-51 to D-53)", () => {
  test("colour, sound and n + 1 seams validate; v1 stays v1 without a shot book", () => {
    expect(validateScript(v2Doc(), GOAL, { camera: true, shotBook: true })).toEqual([]);
    expect(validateScript(v2Doc(), GOAL, { camera: true })).toContain(
      "script schema must be bungo-script/v1",
    );
    const withTransition = v2Doc();
    (withTransition.scenes[0]!.camera as Record<string, unknown>)["transition_in"] = "a cut";
    expect(validateScript(withTransition, GOAL, { camera: true, shotBook: true })).toContain(
      "scenes[0].camera.transition_in does not belong in a v2 script; the seam states the handover",
    );
    const missingSeam = v2Doc();
    missingSeam.seams = missingSeam.seams.slice(0, 2);
    expect(validateScript(missingSeam, GOAL, { camera: true, shotBook: true })).toContain(
      "script needs 3 seams for 2 scenes; it has 2",
    );
    const badKnob = v2Doc();
    badKnob.scenes[0]!.camera.colour.departures = [
      { knob: "mood", to: "warmer", why: "the turn" },
    ] as never;
    expect(validateScript(badKnob, GOAL, { camera: true, shotBook: true }).join("\n")).toContain(
      "departures[0] needs a knob",
    );
  });

  test("seam kinds stay in the configured set and cues land where they claim", () => {
    const writer = scenesOf({
      schema: "bungo-script/v1",
      goal_ref: GOAL,
      scenes: v2Doc().scenes.map(({ camera: _c, sound: _s, ...scene }) => scene),
    });
    const doc = v2Doc();
    expect(
      checkCinematography({
        writer,
        scenes: scenesOf(doc),
        techniques: ["layered-parallax"],
        shotBook: { seams: doc.seams, transitionKinds: ["continuous-move"] },
      }),
    ).toEqual([]);
    const cut = v2Doc();
    cut.seams[1]!.kind = "cut";
    expect(
      checkCinematography({
        writer,
        scenes: scenesOf(cut),
        techniques: [],
        shotBook: { seams: cut.seams, transitionKinds: ["continuous-move"] },
      }),
    ).toContain(
      'seams[1].kind "cut" is not one of the configured transition kinds (continuous-move)',
    );
    const strayCue = v2Doc();
    strayCue.scenes[0]!.sound.cues = [
      { on: "words nobody says", sound: "a swell", serves: "nothing" },
    ] as never;
    expect(
      checkCinematography({
        writer,
        scenes: scenesOf(strayCue),
        techniques: [],
        shotBook: { seams: strayCue.seams, transitionKinds: [] },
      }),
    ).toContain('scenes[0].sound.cues[0].on "words nobody says" is not in the scene\'s voiceover');
  });

  test("a cue whose quote is not text is never looked up: no crash (D-75)", () => {
    const writer = scenesOf({
      schema: "bungo-script/v1",
      goal_ref: GOAL,
      scenes: v2Doc().scenes.map(({ camera: _c, sound: _s, ...scene }) => scene),
    });
    for (const on of [null, 7, ["a"]]) {
      const doc = v2Doc();
      doc.scenes[0]!.sound.cues = [{ at: 1, on, sound: "a click", serves: "the beat" }] as never;
      expect(() =>
        checkCinematography({
          writer,
          scenes: scenesOf(doc),
          techniques: [],
          shotBook: { seams: doc.seams, transitionKinds: [] },
        }),
      ).not.toThrow();
    }
  });
});

describe("shot book: frames and the frame sheet (D-54, D-55)", () => {
  test("frames validate against the script, the cards and the image inputs", () => {
    const scenes = scenesOf(v2Doc());
    expect(
      validateFrames(framesDoc(), GOAL, scenes, LOCK_CARDS.cards, [
        "reference-images/1-opening.png",
      ]),
    ).toEqual([]);
    const figured = framesDoc();
    figured.frames[0] = {
      ...(figured.frames[0] as Record<string, unknown>),
      content: "a marker reading 550 AU",
    } as never;
    expect(
      validateFrames(figured, GOAL, scenes, LOCK_CARDS.cards, [
        "reference-images/1-opening.png",
      ]).join("\n"),
    ).toContain('holds the figure "550 AU"');
    const unknownCard = framesDoc();
    (unknownCard.frames[0] as Record<string, unknown>)["cards"] = ["ghost"];
    expect(
      validateFrames(unknownCard, GOAL, scenes, LOCK_CARDS.cards, [
        "reference-images/1-opening.png",
      ]).join("\n"),
    ).toContain('cites card "ghost"');
  });

  test("the sheet resolves anchor and card words byte-identical, same_as in full", () => {
    const sheet = buildFrameSheet({
      story: "story-1",
      rewrite: "rewrite-r1-a",
      series: null,
      script: v2Doc(),
      frames: framesDoc(),
      lockCards: LOCK_CARDS,
      lockCardsPath: "story-rules/lock-cards.json",
      lockCardsSha256: "abc",
      referenceImages: [
        { path: "refs/opening.png", sha256: "def", input: "reference-images/1-opening.png" },
      ],
      pairingDigest: "pairing",
    });
    expect(sheet.frames).toHaveLength(4);
    for (const frame of sheet.frames) {
      expect(frame.parts[0]).toEqual({ from: "anchor.format", text: "vertical frame" });
      expect(frame.parts).toContainEqual({
        from: "card:satellite",
        text: "a silver boxy satellite under a huge thin golden sail",
      });
      expect(frame.negatives[0]).toEqual({ from: "anchor", text: "no thruster flame" });
      expect(frame.images).toEqual([{ path: "refs/opening.png", sha256: "def" }]);
    }
    const start = sheet.frames.find((frame) => frame.id === "scene-2.start");
    const end = sheet.frames.find((frame) => frame.id === "scene-1.end");
    expect(start?.sha256).toBe(end?.sha256);
    expect(sheet.locks.lock_cards.cards[0]?.id).toBe("satellite");
  });

  test("a cue timed to words under at and moment key-<word> are normalised, not discarded", () => {
    const doc = v2Doc();
    doc.scenes[0]!.sound.cues = [
      { at: "bends light", sound: "a swell", serves: "the bend" },
    ] as never;
    expect(validateScript(doc, GOAL, { camera: true, shotBook: true })).toEqual([]);
    expect(scenesOf(doc)[0]?.sound?.cues[0]).toEqual({
      on: "bends light",
      sound: "a swell",
      serves: "the bend",
    });
    const frames = framesDoc();
    frames.frames[1] = {
      ...(frames.frames[0] as Record<string, unknown>),
      id: "scene-1.key-sun",
      moment: "key-sun",
      at_seconds: 4,
    } as never;
    frames.frames.push({
      ...(frames.frames[0] as Record<string, unknown>),
      id: "scene-1.end",
      moment: "end",
      at_seconds: 8,
    } as never);
    expect(
      validateFrames(frames, GOAL, scenesOf(v2Doc()), LOCK_CARDS.cards, [
        "reference-images/1-opening.png",
      ]),
    ).toEqual([]);
    expect(framesOf(frames).find((frame) => frame.id === "scene-1.key-sun")?.moment).toBe("key");
  });

  test("an alignment that skips a seam is refused, naming the pair", () => {
    const alignment = {
      schema: "bungo-alignment/v1",
      goal_ref: GOAL,
      voice: { fit: "yes", notes: "Plain.", markers: [] },
      goal: { fit: "yes", notes: "One topic." },
      facts: { kept: [], missing: [], invented: [] },
      camera: {
        fit: "yes",
        notes: "Held.",
        breaks: [],
        pairs: [{ from: null, to: "scene-1", holds: "yes", note: "Opens held." }] as {
          from: string | null;
          to: string | null;
          holds: string;
          note: string;
        }[],
      },
      sound: { fit: "yes", notes: "One bed.", breaks: [] },
      frames: { fit: "yes", notes: "Stills agree.", breaks: [] },
      visuals: { mismatches: [] },
      left_out: [],
      fluency: {
        fit: "yes",
        notes: "Reads aloud in order.",
        breaks: [],
        transitions: [
          { from: null, to: "scene-1", holds: "yes", note: "Carries." },
          { from: "scene-1", to: "scene-2", holds: "yes", note: "Carries." },
          { from: "scene-2", to: null, holds: "yes", note: "Carries." },
        ],
      },
    };
    const seams = v2Doc().seams.map(({ from, to }) => ({ from, to }));
    expect(validateAlignment(alignment, GOAL, { seams })).toContain(
      "alignment camera.pairs has no verdict for the seam scene-1 -> scene-2",
    );
    alignment.camera.pairs = seams.map((seam) => ({ ...seam, holds: "yes", note: "Holds." }));
    expect(validateAlignment(alignment, GOAL, { seams })).toEqual([]);
  });
});
