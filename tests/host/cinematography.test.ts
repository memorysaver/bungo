import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import { cmdAccept, cmdDraft, cmdRewrite, type CommandResult } from "../../src/host/commands.ts";
import {
  draftAgent,
  editShared,
  makeWorld,
  playDraftStep,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(() => {
  world = makeWorld();
});
afterEach(() => world.cleanup());

async function code(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error.code;
    throw error;
  }
  return "no error";
}

const all = (result: CommandResult): string => result.text.join("\n");

const CAMERA = {
  shot_size: "medium close-up",
  camera_move: "slow push in",
  motivation: "the habit lands as the card fills the frame",
  lens: "50mm, the card stays flat and readable",
  focus: "shallow; the morning behind stays soft",
  transition_in: "match cut on the card",
  transition_out: "the card lifts out of frame",
  vfx: { technique: "layered-parallax", serves: "the card lifting off the desk" },
  light: "one warm window source from frame left",
};

/** Pair screenplay with three different models, one technique, one reference image. */
function pairScreenplay(reviewerModel = "review-model"): void {
  fs.mkdirSync(path.join(world.root, "refs"), { recursive: true });
  // A 1x1 transparent PNG: the host checks the file, not the pixels.
  fs.writeFileSync(
    path.join(world.root, "refs", "opening.png"),
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
      "base64",
    ),
  );
  editShared(world, (layer) => {
    layer["script_types"] = {
      screenplay: {
        writer: { kind: "agy", model: "writer-model", effort: "model-encoded" },
        cinematographer: { kind: "claude", model: "camera-model", effort: "high" },
        reviewer: { kind: "claude", model: reviewerModel, effort: "high" },
        vfx_techniques: ["layered-parallax"],
        reference_images: ["refs/opening.png"],
      },
    };
  });
}

/** Stand in for the writer, cinematographer and reviewer of a rewrite. */
function shotAgent(world: World, options: { cameraBreak?: boolean } = {}): void {
  world.hc.onRun = (params, terminal) => {
    const packet = JSON.parse(
      fs.readFileSync(path.join(params.cwd, "packet", "work-packet.json"), "utf8"),
    ) as {
      draft?: { step: string };
      output: { dir: string };
      goal: { id: string } | null;
      inputs: { name: string; path: string }[];
    };
    const step = packet.draft?.step;
    if (step !== "rewrite" && step !== "cinematography" && step !== "align") {
      if (playDraftStep(params.cwd)) terminal.status = "done";
      return;
    }
    const dir = path.join(params.cwd, ...packet.output.dir.split("/"));
    const input = (name: string): string => {
      const found = packet.inputs.find((i) => i.name === name);
      return found ? fs.readFileSync(path.join(params.cwd, ...found.path.split("/")), "utf8") : "";
    };
    if (step === "rewrite") {
      const firstLine = (JSON.parse(input("rewrite-base")) as { text: string }).text.split("\n")[0];
      fs.writeFileSync(
        path.join(dir, "script.json"),
        JSON.stringify({
          schema: "bungo-script/v1",
          goal_ref: packet.goal?.id ?? null,
          scenes: [
            {
              id: "scene-1",
              picture: "A paper card with one habit written on it",
              voiceover: firstLine,
              timing_seconds: "8",
              on_screen: "One habit",
            },
          ],
        }),
      );
    } else if (step === "cinematography") {
      // The reference image reached this packet as a file.
      expect(packet.inputs.some((i) => i.name.startsWith("reference-images/"))).toBe(true);
      const script = JSON.parse(input("rewrite/script.json")) as {
        scenes: Record<string, unknown>[];
      };
      script.scenes = script.scenes.map((scene) => ({ ...scene, camera: CAMERA }));
      fs.writeFileSync(path.join(dir, "script.json"), JSON.stringify(script));
    } else {
      fs.writeFileSync(
        path.join(dir, "alignment.json"),
        JSON.stringify({
          schema: "bungo-alignment/v1",
          goal_ref: packet.goal?.id ?? null,
          voice: { fit: "yes", notes: "Plain words.", markers: [] },
          goal: { fit: "yes", notes: "One topic." },
          facts: { kept: [], missing: [], invented: [] },
          camera: {
            fit: options.cameraBreak ? "partly" : "yes",
            notes: "The push in is motivated.",
            breaks: options.cameraBreak ? ["scene-1 teleports"] : [],
          },
          visuals: { mismatches: [] },
          left_out: [],
          fluency: {
            fit: "yes",
            notes: "Reads aloud in order.",
            breaks: [],
            transitions: [
              { from: null, to: "scene-1", holds: "yes", note: "Carries." },
              { from: "scene-1", to: null, holds: "yes", note: "Carries." },
            ],
          },
        }),
      );
    }
    fs.writeFileSync(
      path.join(dir, "result.json"),
      JSON.stringify({ outcome: "done", blockers: [] }),
    );
    terminal.status = "done";
  };
}

describe("cinematography: shot language inside rewrite", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("2", "This one sounds like me.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
  });

  test("a paired style runs writer, cinematographer and reviewer as three models", async () => {
    pairScreenplay();
    shotAgent(world);
    const result = await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {});
    expect(result.exit).toBe(0);
    expect(world.progress.join("\n")).toContain("camera-model");
    expect(all(result)).toContain(
      "Camera: medium close-up; slow push in — the habit lands as the card fills the frame",
    );
    expect(all(result)).toContain("Camera: yes — The push in is motivated.");
    const record = readStoryOf(world, QUICK).records.at(-1) as unknown as Record<string, unknown>;
    expect(record["cinematography"]).toMatchObject({
      pairing_digest: expect.any(String),
      routes: {
        writer: { kind: "agy", model: "writer-model" },
        cinematographer: { kind: "claude", model: "camera-model" },
        reviewer: { kind: "claude", model: "review-model" },
      },
      vfx_techniques: ["layered-parallax"],
      reference_images: [{ path: "refs/opening.png", sha256: expect.any(String) }],
    });
    expect(record["alignment"]).toMatchObject({ camera: { fit: "yes", breaks: [] } });
  });

  test("a camera break is reported like a continuity break", async () => {
    pairScreenplay();
    shotAgent(world, { cameraBreak: true });
    const result = await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {});
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("Camera breaks:");
    expect(all(result)).toContain("scene-1 teleports");
  });

  test("the same model twice is refused before any agent starts", async () => {
    pairScreenplay("camera-model");
    shotAgent(world);
    expect(await code(() => cmdRewrite(world.deps, world.root, QUICK, "screenplay", {}))).toBe(
      "cinematography_same_model",
    );
  });

  test("a shot book files a v2 script, seams, sound and a frame sheet (D-50 to D-55)", async () => {
    pairScreenplay();
    fs.writeFileSync(
      path.join(world.root, "lock-cards.json"),
      JSON.stringify({
        schema: "bungo-lock-cards/v1",
        anchor: {
          format: "vertical frame",
          light: "one warm window source",
          colour: {
            dominant: "cream owns the frame",
            accents: "ink only punctuates",
            saturation: "low",
            contrast: "soft",
            blacks: "warm dark, never pure",
            highlights: "the window blooms gently",
          },
          texture: "paper and pencil line",
          sound: "room tone, never a second voice",
          negatives: ["no printed text on the card"],
        },
        cards: [
          {
            id: "card",
            names: "the habit card",
            text: "a cream paper card with one handwritten line",
            reference_images: ["refs/opening.png"],
          },
        ],
      }),
    );
    editShared(world, (layer) => {
      const types = layer["script_types"] as Record<string, Record<string, unknown>>;
      (types["screenplay"] as Record<string, unknown>)["shot_book"] = {
        lock_cards: "lock-cards.json",
        transition_kinds: ["continuous-move"],
      };
    });
    world.hc.onRun = (params, terminal) => {
      const packet = JSON.parse(
        fs.readFileSync(path.join(params.cwd, "packet", "work-packet.json"), "utf8"),
      ) as {
        draft?: { step: string };
        output: { dir: string };
        goal: { id: string } | null;
        inputs: { name: string; path: string }[];
      };
      const step = packet.draft?.step;
      if (step !== "rewrite" && step !== "cinematography" && step !== "align") {
        if (playDraftStep(params.cwd)) terminal.status = "done";
        return;
      }
      const dir = path.join(params.cwd, ...packet.output.dir.split("/"));
      const input = (name: string): string => {
        const found = packet.inputs.find((i) => i.name === name);
        return found
          ? fs.readFileSync(path.join(params.cwd, ...found.path.split("/")), "utf8")
          : "";
      };
      if (step === "rewrite") {
        // The writer reads the lock cards too, read-only.
        expect(packet.inputs.some((i) => i.name === "lock-cards")).toBe(true);
        const firstLine = (JSON.parse(input("rewrite-base")) as { text: string }).text.split(
          "\n",
        )[0];
        fs.writeFileSync(
          path.join(dir, "script.json"),
          JSON.stringify({
            schema: "bungo-script/v1",
            goal_ref: packet.goal?.id ?? null,
            scenes: [
              {
                id: "scene-1",
                picture: "A paper card with one habit written on it",
                voiceover: firstLine,
                timing_seconds: "8",
                on_screen: "One habit (screen-only)",
              },
            ],
          }),
        );
      } else if (step === "cinematography") {
        const script = JSON.parse(input("rewrite/script.json")) as {
          goal_ref: string;
          scenes: Record<string, unknown>[];
        };
        const { transition_in: _in, transition_out: _out, ...camera } = CAMERA;
        fs.writeFileSync(
          path.join(dir, "script.json"),
          JSON.stringify({
            schema: "bungo-script/v2",
            goal_ref: script.goal_ref,
            sound: { bed: "room tone under the whole piece", music: null },
            seams: [
              {
                from: null,
                to: "scene-1",
                kind: "continuous-move",
                carries: "the push in",
                state: "the card small on the desk, cream owning the frame",
                sound: null,
              },
              {
                from: "scene-1",
                to: null,
                kind: "continuous-move",
                carries: "the push settling",
                state: "the card filling the frame, held",
                sound: null,
              },
            ],
            scenes: script.scenes.map((scene) => ({
              ...scene,
              sound: { bed: "holds", cues: [], music: null },
              camera: {
                ...camera,
                colour: {
                  dominant: "cream",
                  accent: "ink at the line",
                  rest: "the desk stays grey",
                  departures: [],
                },
              },
            })),
          }),
        );
        const frame = (moment: string, at: number) => ({
          id: `scene-1.${moment}`,
          scene: "scene-1",
          moment,
          at_seconds: at,
          same_as: null,
          cards: ["card"],
          reference_images: ["reference-images/1-opening.png"],
          composition: "the card centred, the top of frame empty",
          content: "the card on the desk, lit face toward camera",
          depth: "card in front, soft room behind",
          light: "warm window light from frame left",
          colour: { dominant: "cream", accent: "ink", rest: "grey" },
          keep_clear: "the top of frame",
          negatives: ["no handwriting beyond one line"],
        });
        fs.writeFileSync(
          path.join(dir, "frames.json"),
          JSON.stringify({
            schema: "bungo-frames/v1",
            goal_ref: script.goal_ref,
            frames: [frame("start", 0), frame("end", 8)],
          }),
        );
      } else {
        fs.writeFileSync(
          path.join(dir, "alignment.json"),
          JSON.stringify({
            schema: "bungo-alignment/v1",
            goal_ref: packet.goal?.id ?? null,
            voice: { fit: "yes", notes: "Plain words.", markers: [] },
            goal: { fit: "yes", notes: "One topic." },
            facts: { kept: [], missing: [], invented: [] },
            camera: {
              fit: "yes",
              notes: "The push in is motivated.",
              breaks: [],
              pairs: [
                { from: null, to: "scene-1", holds: "yes", note: "Opens held." },
                { from: "scene-1", to: null, holds: "yes", note: "Rests held." },
              ],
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
                { from: "scene-1", to: null, holds: "yes", note: "Carries." },
              ],
            },
          }),
        );
      }
      fs.writeFileSync(
        path.join(dir, "result.json"),
        JSON.stringify({ outcome: "done", blockers: [] }),
      );
      terminal.status = "done";
    };
    const result = await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {});
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("Seam opening -> scene-1 (continuous-move)");
    expect(all(result)).toContain("Sound: yes — One bed.");
    expect(all(result)).toContain("Frame scene-1.start");
    expect(all(result)).toContain("a cream paper card with one handwritten line");
    const record = readStoryOf(world, QUICK).records.at(-1) as unknown as Record<string, unknown>;
    const cinematography = record["cinematography"] as Record<string, unknown>;
    expect(cinematography["shot_book"]).toMatchObject({
      lock_cards: { path: "lock-cards.json", sha256: expect.any(String) },
      transition_kinds: ["continuous-move"],
      frames: 2,
      frame_sheet_sha256: expect.any(String),
    });
    expect(record["alignment"]).toMatchObject({
      sound: { fit: "yes" },
      frames: { fit: "yes" },
      camera: { pairs: [{ holds: "yes" }, { holds: "yes" }] },
    });
    const data = result.data as { frame_sheet?: { frames: { parts: { from: string }[] }[] } };
    expect(data.frame_sheet?.frames[0]?.parts.map((part) => part.from)).toContain("card:card");
  });

  test("a missing lock-cards file refuses the rewrite before any agent starts", async () => {
    pairScreenplay();
    editShared(world, (layer) => {
      const types = layer["script_types"] as Record<string, Record<string, unknown>>;
      (types["screenplay"] as Record<string, unknown>)["shot_book"] = {
        lock_cards: "no-such-cards.json",
      };
    });
    shotAgent(world);
    expect(await code(() => cmdRewrite(world.deps, world.root, QUICK, "screenplay", {}))).toBe(
      "lock_cards_unusable",
    );
  });

  test("a missing reference image refuses the rewrite", async () => {
    pairScreenplay();
    fs.rmSync(path.join(world.root, "refs", "opening.png"));
    shotAgent(world);
    expect(await code(() => cmdRewrite(world.deps, world.root, QUICK, "screenplay", {}))).toBe(
      "reference_image_unusable",
    );
  });
});
