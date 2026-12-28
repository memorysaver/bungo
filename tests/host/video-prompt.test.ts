import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { BungoError } from "../../src/core/errors.ts";
import { HcRpcError, HcTransportError } from "../../src/hc/client.ts";
import { candidateDigest } from "../../src/core/contracts.ts";
import { scanDir } from "../../src/host/fsio.ts";
import { openProject, updateStory } from "../../src/host/project.ts";
import { listDraftRuns } from "../../src/host/runs.ts";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import {
  cmdAccept,
  cmdDirection,
  cmdDraft,
  cmdFeel,
  cmdNext,
  cmdRewrite,
  cmdVideoPrompt,
} from "../../src/host/commands.ts";
import { RUN_ENV } from "../../src/host/human.ts";
import { REFERENCES } from "../../src/skill/index.ts";
import { COMEDY_ANCHOR, COMEDY_CARD, comedyPiece } from "../core/video-fixtures.ts";
import {
  BARE_RESULT,
  draftAgent,
  FakeHc,
  editLayer,
  editShared,
  makeWorld,
  playDraftStep,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  type World,
} from "../helpers.ts";

// Invented fixtures only: a small grey cat, a toaster and one line. No real
// piece, person or channel is behind any word here.

let world: World;
beforeEach(() => {
  world = makeWorld();
});
afterEach(() => world.cleanup());

const SERIES = "daily-short";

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

async function code(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error.code;
    throw error;
  }
  return "no error";
}

/** Turn the mode on for "short-gag", with a brand anchor and a series card. */
function configure(options: { mode?: boolean } = {}): void {
  editShared(world, (layer) => {
    layer["script_types"] = {
      "short-gag": options.mode === false ? {} : { video_prompt: { label: "any video model" } },
    };
  });
  editLayer(world, "brand/demo-channel.json", (layer) => {
    layer["video_prompt"] = { art_direction: "Flat colour, thick ink outlines, a cream palette." };
  });
  editLayer(world, `series/${SERIES}.json`, (layer) => {
    layer["video_prompt"] = {
      cards: [
        {
          id: "pip",
          kind: "character",
          names: "Pip, a small grey cat",
          text: "round, short-legged, one white sock on the left forepaw",
          expressions: [{ name: "deadpan", text: "half-closed eyes, flat mouth" }],
        },
      ],
    };
  });
  // The quick story joins the series, so the series layer applies to it.
  const file = path.join(world.root, "story-ledger", "stories", `${QUICK}.json`);
  const story = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  fs.writeFileSync(file, JSON.stringify({ ...story, series: SERIES }, null, 2));
}

type Script = Record<string, any>;

const CAMERA = {
  shot_size: "wide",
  camera_move: "locked off",
  motivation: "Pip and the toaster facing off, neither moving",
  lens: "35mm, the whole counter in frame",
  focus: "deep; Pip and the toaster both sharp",
  transition_in: "cut in from black",
  transition_out: "hard cut",
  vfx: null,
  light: "soft window light from frame right",
};

/** The mode with a cinematographer: three different models, as the pairing requires. */
function withCinematographer(): void {
  editShared(world, (layer) => {
    layer["script_types"] = {
      "short-gag": {
        writer: { kind: "agy", model: "writer-model", effort: "model-encoded" },
        cinematographer: { kind: "claude", model: "camera-model", effort: "high" },
        reviewer: { kind: "claude", model: "review-model", effort: "high" },
        video_prompt: {},
      },
    };
  });
}

function gagScript(goalRef: string | null): Script {
  return {
    schema: "bungo-script/v1",
    goal_ref: goalRef,
    piece: {
      total_seconds: 10,
      art_direction: "This piece adds: a morning kitchen, steam in the backlight.",
      cards: ["pip"],
      performance: "Pip is deadpan throughout; the toaster does the moving.",
      sound: "Room tone of a quiet kitchen.",
      negatives: ["captions or subtitles of any kind", "a second cat"],
      dialogue_lock: {
        no_narration: true,
        lines: [{ speaker: "Pip", line: "Not today, toaster.", at_seconds: 5 }],
      },
      punchline: {
        seconds: [7, 10],
        setup: "Pip waits for toast.",
        beat: "The toast launches past Pip's nose.",
        reaction: "Pip holds a deadpan stare.",
      },
    },
    scenes: [
      {
        id: "scene-1",
        picture: "Pip on the counter, watching the toaster",
        voiceover: null,
        timing_seconds: 4,
        on_screen: null,
        beats: [
          {
            seconds: [0, 4],
            action: "Pip stares at the toaster.",
            camera: "Locked off wide",
            performance: "Deadpan; one slow blink.",
          },
        ],
      },
      {
        id: "scene-2",
        picture: "The toaster fires",
        voiceover: null,
        timing_seconds: 6,
        on_screen: null,
        beats: [
          { duration: 3, action: "Pip speaks to the toaster.", camera: "Slow push in" },
          { duration: 3, action: "The toast launches.", camera: "Crash zoom onto Pip" },
        ],
        dialogue: [{ speaker: "Pip", line: "Not today, toaster.", at_seconds: 1 }],
      },
    ],
  };
}

interface Seen {
  inputs: Record<string, string[]>;
  /** The last terminal each step ran in. */
  terminals: Record<string, string>;
  /** The previous script a step was handed, as the file held it. */
  previous: Record<string, string>;
  prompts: Record<string, string>;
  /** The cards input of each step, as the packet listed it and as the file held it. */
  cards: Record<string, { sha256: string; text: string }>;
}

/** Stand in for the writer and the reviewer of a single-shot rewrite. */
function gagAgent(
  world: World,
  change: (script: Script) => void = () => {},
  cinematography: (script: Script) => void = () => {},
  alignment: (doc: Script) => void = () => {},
): Seen {
  const seen: Seen = { inputs: {}, prompts: {}, cards: {}, terminals: {}, previous: {} };
  world.hc.onRun = (params, terminal) => {
    const packet = JSON.parse(
      fs.readFileSync(path.join(params.cwd, "packet", "work-packet.json"), "utf8"),
    ) as {
      draft?: { step: string };
      output: { dir: string };
      goal: { id: string } | null;
      inputs: { name: string; path: string; sha256: string }[];
    };
    const step = packet.draft?.step;
    if (step !== "rewrite" && step !== "align" && step !== "cinematography") {
      if (playDraftStep(params.cwd)) terminal.status = "done";
      return;
    }
    seen.inputs[step] = packet.inputs.map((i) => i.name);
    seen.terminals[step] = terminal.address;
    const previous = packet.inputs.find((i) => i.name === "previous-script");
    if (previous)
      seen.previous[step] = fs.readFileSync(
        path.join(params.cwd, ...previous.path.split("/")),
        "utf8",
      );
    const cards = packet.inputs.find((i) => i.name === "video-prompt/cards.json");
    if (cards)
      seen.cards[step] = {
        sha256: cards.sha256,
        text: fs.readFileSync(path.join(params.cwd, ...cards.path.split("/")), "utf8"),
      };
    seen.prompts[step] = fs.readFileSync(path.join(params.cwd, "packet", "prompt.md"), "utf8");
    const dir = path.join(params.cwd, ...packet.output.dir.split("/"));
    const goalRef = packet.goal?.id ?? null;
    if (step === "rewrite") {
      const script = gagScript(goalRef);
      change(script);
      fs.writeFileSync(path.join(dir, "script.json"), JSON.stringify(script, null, 2));
    } else if (step === "cinematography") {
      const found = packet.inputs.find((i) => i.name === "rewrite/script.json");
      const script = JSON.parse(
        fs.readFileSync(path.join(params.cwd, ...(found?.path ?? "").split("/")), "utf8"),
      ) as Script;
      script["scenes"] = script["scenes"].map((scene: Script) => ({ ...scene, camera: CAMERA }));
      cinematography(script);
      // A stand-in may never finish: it writes nothing and keeps working.
      if (script["__hang"] === true) return;
      // A stand-in may sit on its boot screen and never start.
      if (script["__boot"] === true) {
        terminal.status = null;
        return;
      }
      // A stand-in may start, then stop its turn without its result file.
      if (script["__stop"] === true) {
        fs.writeFileSync(path.join(dir, "script.json"), JSON.stringify(script, null, 2));
        terminal.status = "done";
        return;
      }
      // A stand-in may hand in a file that is not JSON at all.
      const raw = script["__raw"];
      fs.writeFileSync(
        path.join(dir, "script.json"),
        typeof raw === "string" ? raw : JSON.stringify(script, null, 2),
      );
    } else {
      const doc: Script = {
        schema: "bungo-alignment/v1",
        goal_ref: goalRef,
        voice: { fit: "yes", notes: "Plain.", markers: [] },
        goal: { fit: "yes", notes: "One gag." },
        facts: { kept: [], missing: [], invented: [] },
        visuals: { mismatches: [] },
        left_out: [],
        fluency: {
          fit: "yes",
          notes: "Reads in order.",
          breaks: [],
          transitions: [
            { from: null, to: "scene-1", holds: "yes", note: "Carries." },
            { from: "scene-1", to: "scene-2", holds: "yes", note: "Carries." },
            { from: "scene-2", to: null, holds: "yes", note: "Carries." },
          ],
        },
        ...(packet.inputs.some((i) => i.name === "rewrite/script.json")
          ? { camera: { fit: "yes", notes: "Motivated moves.", breaks: [] } }
          : {}),
        video_prompt: { fit: "yes", notes: "The beat lands in the last seconds.", breaks: [] },
      };
      alignment(doc);
      fs.writeFileSync(path.join(dir, "alignment.json"), JSON.stringify(doc));
    }
    fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify(BARE_RESULT));
    terminal.status = "done";
  };
  return seen;
}

describe("a single-shot video prompt, end to end (D-67)", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("2", "This one sounds like me.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
  });

  test("the writer and reviewer get the craft references, and bungo video-prompt files the model prompt, the sheet and the record", async () => {
    configure();
    const seen = gagAgent(world);
    const rewrite = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(rewrite.exit).toBe(0);
    for (const step of ["rewrite", "align"]) {
      for (const name of ["camera-moves", "performance", "punchline", "negatives"])
        expect(seen.inputs[step]).toContain(`craft/${name}.md`);
      expect(seen.prompts[step]).toContain("## Single-shot video prompt");
    }
    expect(seen.prompts["rewrite"]).toContain("Flat colour, thick ink outlines, a cream palette.");
    expect(seen.prompts["rewrite"]).toContain(
      "- `pip` (character): Pip, a small grey cat — round, short-legged, one white sock on the left forepaw",
    );
    const text = rewrite.text.join("\n");
    expect(text).toContain("Video prompt: yes — The beat lands in the last seconds.");
    expect(text).toContain(`bungo video-prompt --story ${QUICK} --rewrite`);
    // Nothing narrated: no voiceover line, the spoken line instead.
    expect(text).not.toContain("Voiceover:");
    const record = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    expect(record["video_prompt"]).toEqual({ label: "any video model" });
    expect(record["alignment"]["video_prompt"]).toMatchObject({ fit: "yes" });

    const result = await cli(["video-prompt", "--story", QUICK, "--rewrite", record["id"]]);
    expect(result.code).toBe(0);
    // Both parts are printed, each under a line that says who it is for (D-82).
    const [head = "", forPerson = "", forModel = ""] = result.out.split(/^===== .* =====$/m);
    expect(result.out).toContain(
      "===== FOR YOUR PERSON, not for the video model (alignment.md) =====",
    );
    expect(result.out).toContain(
      "===== ASSEMBLED DRAFT FOR THE VIDEO MODEL: make the final pass on it, do not paste it (video-prompt.md) =====",
    );
    // What goes against Kling's format is for the agent, above the person's sheet (D-95).
    expect(head).toContain("For you, the agent:");
    expect(head).toContain("words that are not Chinese outside the spoken lines");
    expect(forPerson).not.toContain("not Chinese");
    expect(forPerson.split("\n").filter((l) => l.startsWith("## "))).toContain("## Punchline");
    expect(forPerson).toContain("in Kling 4.5: the setting decides the length");
    expect(forModel.split("\n").filter((l) => /^(?:\[|#|- )/.test(l))).toEqual([
      "[Overall Settings]",
      "[Sequence of Events]",
      "[Audio]",
    ]);
    expect(result.out).toContain("For: any video model");
    // The brand's anchor and the series' card, word for word.
    expect(forModel).toContain("硬切。Flat colour, thick ink outlines, a cream palette.");
    expect(forModel).toContain(
      "角色：Pip, a small grey cat，round, short-legged, one white sock on the left forepaw.",
    );
    expect(forModel).toMatch(/^4–10 s：.*Pip說："Not today, toaster\."/mu);

    const stored = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    expect(stored).toMatchObject({
      type: "video-prompt",
      rewrite: record["id"],
      style: "short-gag",
      label: "any video model",
      total_seconds: 10,
      cards: ["pip"],
      art_direction: { from: "brand/demo-channel: video_prompt.art_direction" },
      sections: [
        "art-direction",
        "cards",
        "beats",
        "camera",
        "performance",
        "sound-dialogue",
        "negatives",
        "punchline",
      ],
    });
    const dir = path.join(world.root, ...String(stored["evidence"]).split("/"));
    const md = fs.readFileSync(path.join(dir, "video-prompt.md"), "utf8");
    expect(md.startsWith("[Overall Settings]\n10 秒，16:9，2 個鏡頭，鏡頭之間硬切。")).toBe(true);
    expect(md.trim()).toBe(forModel.trim());
    const page = fs.readFileSync(path.join(dir, "alignment.md"), "utf8");
    expect(page.startsWith("# One video, 10 seconds, in one generation request\n")).toBe(true);
    expect(page.trim()).toBe(forPerson.trim());
    expect(stored).toMatchObject({
      prompt_sha256: createHash("sha256").update(md).digest("hex"),
      alignment_sha256: createHash("sha256").update(page).digest("hex"),
      target: { model: "Kling 4.5" },
    });
    const json = JSON.parse(fs.readFileSync(path.join(dir, "video-prompt.json"), "utf8"));
    expect(json.schema).toBe("bungo-video-prompt/v1");
    expect(json.sections).toHaveLength(8);
    expect(json.target).toBe("Kling 4.5");
    expect(json.model.sections.map((s: { key: string }) => s.key)).toEqual([
      "settings",
      "events",
      "audio",
      "negative",
    ]);
  });

  test("an alignment that writes the ending as a word and adds sections nobody asked for is filed (D-103, #86)", async () => {
    configure();
    const seen = gagAgent(
      world,
      () => {},
      () => {},
      (doc) => {
        doc["fluency"]["transitions"][2]["to"] = "ending";
        doc["sound"] = { fit: "yes", breaks: [] };
        doc["frames"] = { fit: "yes", breaks: [] };
      },
    );
    const rewrite = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(rewrite.exit).toBe(0);
    const record = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    expect(record["alignment"]["fluency"]["transitions"].at(-1)).toEqual({
      from: "scene-2",
      to: null,
      holds: "yes",
      note: "Carries.",
    });
    // The reviewer was told every handover of this script, the closing one as null.
    for (const line of [
      '{ "from": null, "to": "scene-1",',
      '{ "from": "scene-1", "to": "scene-2",',
      '{ "from": "scene-2", "to": null,',
    ])
      expect(seen.prompts["align"]).toContain(line);
  });

  test("with a cinematographer, its packet gets the references too, and it may not change the piece", async () => {
    configure();
    withCinematographer();
    const seen = gagAgent(world);
    const result = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(result.exit).toBe(0);
    for (const name of ["camera-moves", "performance", "punchline", "negatives"])
      expect(seen.inputs["cinematography"]).toContain(`craft/${name}.md`);
    expect(seen.prompts["cinematography"]).toContain("## Single-shot video prompt");
    const prompt = await cli(["video-prompt", "--story", QUICK]);
    expect(prompt.code).toBe(0);
    // No label on the style: the target bungo writes for (D-83).
    expect(prompt.out).toContain("\nFor: Kling 4.5\n");
    expect(prompt.out).not.toContain("Warning: The label");
    expect(prompt.out).toContain("全景，鎖定機位。");
    expect(prompt.out).not.toContain("neither moving");
  });

  test("a cinematographer that rewrites the piece section is rejected", async () => {
    configure();
    withCinematographer();
    gagAgent(
      world,
      () => {},
      (script) => {
        script["piece"]["negatives"] = ["nothing at all"];
      },
    );
    let message = "";
    try {
      await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
      message = error.message;
    }
    expect(message).toContain("piece was changed by the cinematographer");
  });

  test("--json carries the record and the prompt; --label overrides; --dry-run records nothing", async () => {
    configure();
    gagAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    const before = readStoryOf(world, QUICK).records.length;
    const dry = await cli(["video-prompt", "--story", QUICK, "--dry-run", "--label", "a model"]);
    expect(dry.code).toBe(0);
    expect(dry.out).toContain("For: a model");
    expect(dry.out).toContain("Dry run: nothing was written or recorded.");
    expect(readStoryOf(world, QUICK).records.length).toBe(before);
    const out = await cli(["video-prompt", "--story", QUICK, "--json"]);
    const data = JSON.parse(out.out) as Record<string, any>;
    expect(data["ok"]).toBe(true);
    expect(data["video_prompt"]["type"]).toBe("video-prompt");
    expect(data["prompt"]["sections"].map((s: { key: string }) => s.key)[0]).toBe("art-direction");
    expect(data["markdown"]).not.toContain("Punchline");
    expect(data["alignment"]).toContain("## Punchline");
  });

  test("a piece under 3 s is made and recorded, and never called ready to paste (D-88)", async () => {
    configure();
    gagAgent(world, (script) => {
      for (const scene of script["scenes"]) {
        scene["timing_seconds"] = 1;
        scene["dialogue"] = [];
        scene["voiceover"] = null;
        scene["beats"] = [
          { seconds: [0, 1], action: "Pip blinks.", camera: "Locked off", performance: "Deadpan." },
        ];
        if (scene["sound"]) scene["sound"]["cues"] = [];
      }
      script["piece"]["total_seconds"] = 2;
      script["piece"]["punchline"]["seconds"] = [1, 2];
      delete script["piece"]["dialogue_lock"];
    });
    const rewritten = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(rewritten.exit, JSON.stringify(rewritten.data)).toBe(0);
    const result = await cli(["video-prompt", "--story", QUICK, "--json"]);
    expect(result.code, result.out).toBe(0);
    const data = JSON.parse(result.out) as Record<string, any>;
    expect(data["alignment"]).toContain("Kling 4.5 makes at least 3 s in one request");
    expect(data["alignment"]).toContain("The piece runs 2 seconds, shorter than Kling 4.5");
    expect(data["alignment"]).toContain("It has to be made longer first.");
    expect(data["alignment"]).not.toContain("Set the duration to");
    const file = path.join(world.root, "my-copy.md");
    fs.writeFileSync(file, data["markdown"]);
    const pass = ["video-prompt", "--story", QUICK, "--final", data["video_prompt"]["id"]];
    const filed = await cli([...pass, "--text-file", file]);
    expect(filed.code).toBe(0);
    expect(filed.out).toContain(
      "not to be pasted yet: the piece is under Kling 4.5's 3 s (final-prompt.md)",
    );
    expect(filed.out).toContain("whether it should be longer");
    for (const ready of ["paste only this", "as the one text to paste", "with the duration set to"])
      expect(filed.out).not.toContain(ready);
    const json = JSON.parse((await cli([...pass, "--text-file", file, "--json"])).out);
    expect(json["ready_to_paste"]).toBe(false);
  });

  test("a piece over 45 s is told on the sheet and in --json, and is made and recorded anyway (D-83)", async () => {
    configure();
    gagAgent(world, (script) => {
      const last = script["scenes"].at(-1);
      const beat = last["beats"].at(-1);
      last["timing_seconds"] = Number(last["timing_seconds"]) + 40;
      if (beat["seconds"]) beat["seconds"][1] += 40;
      else beat["duration"] += 40;
      script["piece"]["total_seconds"] += 40;
    });
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const result = await cli(["video-prompt", "--story", QUICK, "--json"]);
    expect(result.code).toBe(0);
    const data = JSON.parse(result.out) as Record<string, any>;
    const told =
      "The piece runs 50 s, and Kling 4.5 makes at most 45 s in one request. Shorten it, or make it as more than one piece.";
    expect(data["warnings"]).toContain(told);
    expect(data["alignment"]).toContain(`- Warning: ${told}`);
    // No duration the target cannot be set to (D-84).
    expect(data["alignment"]).not.toContain("Set the duration to");
    expect(data["alignment"]).toContain(
      "The piece runs 50 seconds, longer than Kling 4.5 can be set to",
    );
    expect(data["markdown"]).not.toContain("45 s");
    expect(readStoryOf(world, QUICK).records.at(-1)).toMatchObject({ type: "video-prompt" });
    // No cut makes it fit, so neither the sheet nor the filed copy is called ready (D-86).
    expect(data["alignment"]).toContain(
      "Nothing can be pasted yet: the piece is longer than Kling",
    );
    const file = path.join(world.root, "my-copy.md");
    fs.writeFileSync(file, data["markdown"]);
    const pass = ["video-prompt", "--story", QUICK, "--final", data["video_prompt"]["id"]];
    const filed = await cli([...pass, "--text-file", file]);
    expect(filed.code).toBe(0);
    expect(filed.out).toContain(
      "not to be pasted yet: the piece is over Kling 4.5's 45 s (final-prompt.md)",
    );
    expect(filed.out).toContain("The piece has to be shortened or split: ask your person");
    for (const ready of [
      "paste only this",
      "as the one text to paste",
      "You can paste it as it is",
    ])
      expect(filed.out).not.toContain(ready);
    const json = JSON.parse((await cli([...pass, "--text-file", file, "--json"])).out);
    expect(json["ready_to_paste"]).toBe(false);
  });

  test("a copy over Kling's prompt limit is filed and never called ready to paste (D-86)", async () => {
    configure();
    gagAgent(world, (script) => {
      script["scenes"][0]["picture"] = "貓".repeat(22001);
    });
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    const made = JSON.parse((await cli(["video-prompt", "--story", QUICK, "--json"])).out);
    const file = path.join(world.root, "my-copy.md");
    fs.writeFileSync(file, made["markdown"]);
    const pass = ["video-prompt", "--story", QUICK, "--final", made["video_prompt"]["id"]];
    const filed = await cli([...pass, "--text-file", file]);
    expect(filed.code).toBe(0);
    expect(filed.out).toContain("It has to be shorter before it is pasted.");
    expect(filed.out).toContain("not to be pasted yet: the prompt is over Kling 4.5's limit");
    // Nor is a second one, or a dry run of one (D-87).
    const dry = await cli([...pass, "--text-file", file, "--dry-run"]);
    expect(dry.out).toContain(
      "not to be pasted yet, filed or not: the prompt is over Kling 4.5's limit",
    );
    const second = await cli([...pass, "--text-file", file]);
    expect(second.out).toContain("final-prompt-2.md; final-prompt.md stays on file");
    for (const { out } of [dry, second])
      for (const ready of [
        "paste only this",
        "the text to paste",
        "the one text",
        "once it is filed",
      ])
        expect(out).not.toContain(ready);
    for (const ready of [
      "paste only this",
      "as the one text to paste",
      "You can paste it as it is",
    ])
      expect(filed.out).not.toContain(ready);
    // A copy within the limits is ready, as before.
    fs.writeFileSync(file, made["markdown"].replace(`${"貓".repeat(22001)}。`, ""));
    const short = JSON.parse((await cli([...pass, "--text-file", file, "--json"])).out);
    expect(short["ready_to_paste"]).toBe(true);
  });

  test("a long copy that is only checked is told to be pasted once it is filed (D-92)", async () => {
    configure();
    gagAgent(world, (script) => {
      script["scenes"][0]["picture"] = "貓".repeat(7001);
    });
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    const made = JSON.parse((await cli(["video-prompt", "--story", QUICK, "--json"])).out);
    const file = path.join(world.root, "my-copy.md");
    fs.writeFileSync(file, made["markdown"]);
    const pass = [
      "video-prompt",
      "--story",
      QUICK,
      "--final",
      made["video_prompt"]["id"],
      "--text-file",
      file,
    ];
    const dry = (await cli([...pass, "--dry-run"])).out;
    expect(dry).toContain("once it is filed (it would be final-prompt.md)");
    expect(dry).toContain("You can paste it as it is once it is filed.");
    expect(dry).not.toContain("You can paste it as it is.");
    // In JSON too only a copy on file is ready (D-93).
    const asJson = async (...more: string[]) => {
      const { ready_to_paste, within_target } = JSON.parse(
        (await cli([...pass, "--json", ...more])).out,
      );
      return { ready_to_paste, within_target };
    };
    expect(await asJson("--dry-run")).toEqual({ ready_to_paste: false, within_target: true });
    expect((await cli(pass)).out).toContain("You can paste it as it is.");
    expect(await asJson()).toEqual({ ready_to_paste: true, within_target: true });
    expect(REFERENCES.map((doc) => doc.text).join("\n")).toContain(
      "(false when the piece or the copy is outside what Kling 4.5 takes, and always with `--dry-run`, which files nothing)",
    );
  });

  test("a prompt of an older rewrite does not hide the current one's final pass in next (D-86)", async () => {
    configure();
    gagAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    const older = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", { fresh: true });
    const newer = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    expect(newer["type"]).toBe("rewrite");
    expect(newer["id"]).not.toBe(older["id"]);
    const make = async (rewrite: string) =>
      JSON.parse(
        (await cli(["video-prompt", "--story", QUICK, "--rewrite", rewrite, "--json"])).out,
      )["video_prompt"]["id"];
    const pending = async () =>
      JSON.parse((await cli(["next", "--story", QUICK, "--json"])).out)["video_prompt_final"];
    await make(older["id"]);
    expect(await pending()).toBe(null);
    const current = await make(newer["id"]);
    expect((await pending())["pending"]).toBe(current);
    await make(older["id"]);
    expect((await pending())["pending"]).toBe(current);
  });

  test("the skill says what goes to the model, what to the person, and the final pass (D-82, D-83)", async () => {
    const main = (await cli(["--skill"])).out;
    for (const text of [
      "`video-prompt.md` is the assembled draft of the model prompt",
      "`alignment.md`, the alignment sheet",
      "always make the final pass",
      "one), the one text your person pastes",
      "Kling 4.5",
    ])
      expect(main).toContain(text);
    const settings = (await cli(["--skill", "--ref", "settings"])).out;
    expect(settings).toMatch(/a prompt under or over it is told whatever\s+`max_chars` is/);
    expect(settings).not.toContain("stops the one");
    const procedure = (await cli(["--skill", "video-prompt"])).out;
    for (const text of [
      "## What goes to the model, and what goes to your person",
      "| The punchline explained",
      "## 4. The final pass (you): required, every time",
      "never take a word or a half of one out, and\n   never reword, add, merge or reorder",
      "[Sequence of Events]",
      "only whole sentences",
      "bungo video-prompt --story <id> --final <video-prompt id> --text-file <your copy>",
      "This is the one text your person pastes.",
      "divided by 52,000",
      "Never\ntell your person that another model is supported",
    ])
      expect(procedure).toContain(text);
    const help = (await cli(["video-prompt", "--help"])).out;
    expect(help).toContain("alignment.md is for the person, never for the model");
    expect(help).toContain("Kling 4.5, text to video; no other model is supported");
    expect(help).toContain("The final pass is required, and its copy is the only text to paste");
  });

  test("the writer and the reviewer are told what is sent and to say each thing once (D-82, D-83)", async () => {
    configure();
    const seen = gagAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    for (const step of ["rewrite", "align"]) {
      expect(seen.prompts[step], step).toContain("Kling 4.5, text to video");
      expect(seen.prompts[step], step).toContain(
        "Say each thing once, in the one field it belongs to",
      );
      expect(seen.prompts[step], step).toContain(
        "The punchline section explains the ending to the person and is not sent",
      );
    }
    expect(seen.prompts["rewrite"]).toContain(
      "a shot never restates a rule of the whole piece. Not again in a scene, in any words",
    );
    expect(seen.prompts["align"]).toContain("nothing is said twice, in the same words or others");
    expect(seen.prompts["align"]).toContain("no scene restates the look, a card, the continuity");
  });

  test("the final-pass copy is checked, counted and filed beside the draft, and is the text every place says to paste (D-84)", async () => {
    configure();
    gagAgent(world, (script) => {
      script["scenes"][0]["picture"] = "Pip on the cream counter. Pip stares at the toaster.";
    });
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    const made = await cli(["video-prompt", "--story", QUICK]);
    const record = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    const dir = path.join(world.root, ...String(record["evidence"]).split("/"));
    const draft = fs.readFileSync(path.join(dir, "video-prompt.md"), "utf8");
    const command = `bungo video-prompt --story ${QUICK} --final ${record["id"]} --text-file <your copy>`;
    expect(made.out).toContain(command);
    expect(made.out).toContain(
      "They paste the final-pass copy, and nothing else, by the path bungo gives",
    );
    expect(made.out).toContain(
      "or, when the pass was made again, the copy bungo filed last (final-prompt-2.md",
    );
    expect(made.out).not.toContain("paste only this");
    // next names the pass until its copy is filed (D-85).
    const pending = JSON.parse((await cli(["next", "--story", QUICK, "--json"])).out);
    expect(pending["video_prompt_final"]).toEqual({ pending: record["id"], command });
    expect((await cli(["next", "--story", QUICK])).out).toContain(
      `Video prompt ${record["id"]} has no final-pass copy yet`,
    );

    const file = path.join(world.root, "my-copy.md");
    const ask = (...more: string[]) =>
      cli([
        "video-prompt",
        "--story",
        QUICK,
        "--final",
        record["id"],
        "--text-file",
        file,
        ...more,
      ]);
    // A copy that adds a word is refused, and nothing is written.
    fs.writeFileSync(file, draft.replace("cream counter", "bright cream counter"));
    const refused = await ask("--json");
    expect(refused.code).toBe(1);
    expect(JSON.parse(refused.out)["error"]["code"]).toBe("final_pass_invalid");
    expect(fs.existsSync(path.join(dir, "final-prompt.md"))).toBe(false);
    expect(readStoryOf(world, QUICK).records.at(-1)).toMatchObject({ type: "video-prompt" });

    const copy = draft.replace("cream counter. Pip stares at the toaster.", "cream counter.");
    expect(copy).not.toBe(draft);
    fs.writeFileSync(file, copy.replace(/\n/g, "\r\n"));
    const dry = await ask("--dry-run");
    expect(dry.code).toBe(0);
    expect(dry.out).toContain("Dry run: nothing was written or recorded.");
    expect(dry.out).toContain("once it is filed (it would be final-prompt.md)");
    expect(fs.existsSync(path.join(dir, "final-prompt.md"))).toBe(false);

    const filed = await ask();
    expect(filed.code).toBe(0);
    const size = Array.from(copy).length;
    expect(filed.out).toContain(
      `The final-pass copy has ${size} characters (the draft had ${Array.from(draft).length})`,
    );
    expect(filed.out).toContain("Cut (1 sentence):\n- 0–4 s：Pip stares at the toaster.");
    expect(filed.out).toContain("paste only this (final-prompt.md)");
    expect(filed.out).toContain("with the duration set to 10 seconds");
    expect(fs.readFileSync(path.join(dir, "final-prompt.md"), "utf8")).toBe(copy);
    expect(fs.readFileSync(path.join(dir, "video-prompt.md"), "utf8")).toBe(draft);
    expect(readStoryOf(world, QUICK).records.at(-1)).toMatchObject({
      type: "video-prompt-final",
      video_prompt: record["id"],
      rewrite: record["rewrite"],
      draft_sha256: record["prompt_sha256"],
      final_sha256: createHash("sha256").update(copy).digest("hex"),
      characters: size,
      cuts: 1,
      evidence: `${record["evidence"]}/final-prompt.md`,
    });
    // A later copy never overwrites the first.
    fs.writeFileSync(file, draft);
    const later = await ask();
    expect(later.out).toContain("Nothing was cut.");
    expect(later.out).toContain("it replaces final-prompt.md as the text to paste");
    // Every line that says what to paste names the later file (D-85).
    expect(later.out).toContain("paste only this (final-prompt-2.md)");
    expect(later.out).not.toContain("(final-prompt.md)");
    expect(later.out).toContain(
      `give them ${record["evidence"]}/final-prompt-2.md as the one text to paste`,
    );
    const after = await cli(["next", "--story", QUICK, "--json"]);
    expect(JSON.parse(after.out)["video_prompt_final"]).toBe(null);
    expect(fs.readFileSync(path.join(dir, "final-prompt.md"), "utf8")).toBe(copy);
    expect(fs.readFileSync(path.join(dir, "final-prompt-2.md"), "utf8")).toBe(draft);
    // The stage and what is next read as before.
    expect((await cli(["next", "--story", QUICK])).code).toBe(0);

    // A copy whose file is gone gives its name to no other (D-90).
    fs.renameSync(path.join(dir, "final-prompt.md"), path.join(world.root, "moved-1.md"));
    const third = await ask();
    expect(third.out).toContain("paste only this (final-prompt-3.md)");
    expect(third.out).toContain("; final-prompt.md is on record and missing from the folder");
    fs.renameSync(path.join(dir, "final-prompt-3.md"), path.join(world.root, "moved-3.md"));
    // Not the last one's either, nor a file's that is on no record.
    expect((await ask("--dry-run")).out).toContain("it would be final-prompt-4.md");
    fs.writeFileSync(path.join(dir, "final-prompt-6.md"), "stray\n");
    expect((await ask()).out).toContain("paste only this (final-prompt-7.md)");
    const paths = readStoryOf(world, QUICK)
      .records.filter((one) => one.type === "video-prompt-final")
      .map((one) => (one as Record<string, any>)["evidence"]);
    expect(paths).toEqual(
      ["", "-2", "-3", "-7"].map((n) => `${record["evidence"]}/final-prompt${n}.md`),
    );

    // A draft that is not as it was filed cannot be checked against.
    fs.writeFileSync(path.join(dir, "video-prompt.md"), copy);
    expect((await ask()).code).toBe(1);
  });

  test("the cel-animation comedy, from the rewrite to the golden prompt and a final copy (D-95)", async () => {
    configure();
    editLayer(world, "brand/demo-channel.json", (layer) => {
      layer["video_prompt"] = { art_direction: COMEDY_ANCHOR };
    });
    editLayer(world, `series/${SERIES}.json`, (layer) => {
      layer["video_prompt"] = { cards: [COMEDY_CARD] };
    });
    const ids: string[] = [];
    gagAgent(
      world,
      (script) => {
        const comedy = comedyPiece(script["goal_ref"]) as Script;
        for (const key of Object.keys(script)) delete script[key];
        Object.assign(script, comedy);
        ids.splice(0, ids.length, ...comedy["scenes"].map((one: { id: string }) => one.id));
      },
      () => {},
      (doc) => {
        doc["fluency"]["transitions"] = [null, ...ids].map((from, n) => ({
          from,
          to: ids[n] ?? null,
          holds: "yes",
          note: "Carries.",
        }));
      },
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const made = JSON.parse((await cli(["video-prompt", "--story", QUICK, "--json"])).out);
    const golden = fs.readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "..",
        "fixtures",
        "video-prompt",
        "model-prompt-comedy.md",
      ),
      "utf8",
    );
    expect(made["markdown"]).toBe(golden);
    expect(made["warnings"].filter((w: string) => !w.startsWith("The label says"))).toEqual([]);
    expect(made["prompt"]["model"]["not_sent"]).toEqual([]);

    const file = path.join(world.root, "my-copy.md");
    const pass = ["video-prompt", "--story", QUICK, "--final", made["video_prompt"]["id"]];
    const fileCopy = async (text: string) => {
      fs.writeFileSync(file, text);
      return JSON.parse((await cli([...pass, "--text-file", file, "--json"])).out);
    };
    // A shot's line with nothing after its seconds is refused, and nothing is filed.
    const bare = await fileCopy(golden.replace(/^(10–15 s：).*$/mu, "$1"));
    expect(bare["error"]["code"]).toBe("final_pass_invalid");
    expect(bare["error"]["details"].join("\n")).toContain(
      '"10–15 s：" has no sentence left after it.',
    );
    const cut = "他的胸口還在起伏";
    const sentence = new RegExp(`${cut}[^。]*。`, "u").exec(golden)?.[0] ?? "";
    expect(sentence).not.toBe("");
    const filed = await fileCopy(golden.replace(sentence, ""));
    expect(filed["ok"]).toBe(true);
    expect(filed["cuts"]).toEqual([{ at: "0–5 s：", from: sentence, to: null }]);
    expect(filed["ready_to_paste"]).toBe(true);
  });

  test("a prompt filed in the format before 0.24.1 takes no final pass: it is made again (D-95)", async () => {
    configure();
    gagAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    const made = JSON.parse((await cli(["video-prompt", "--story", QUICK, "--json"])).out);
    const record = made["video_prompt"];
    // The file as 0.24.0 wrote it: its sections have parts, and no lines.
    const json = path.join(
      world.root,
      ...String(record["evidence"]).split("/"),
      "video-prompt.json",
    );
    const held = JSON.parse(fs.readFileSync(json, "utf8"));
    held.model.sections = [{ key: "shots", title: "Shots", parts: [], shots: [] }];
    const text = `${JSON.stringify(held, null, 2)}\n`;
    fs.writeFileSync(json, text);
    const ledger = path.join(world.root, "story-ledger", "stories", `${QUICK}.json`);
    fs.writeFileSync(
      ledger,
      fs
        .readFileSync(ledger, "utf8")
        .replaceAll(record["json_sha256"], createHash("sha256").update(text).digest("hex")),
    );
    const file = path.join(world.root, "my-copy.md");
    fs.writeFileSync(file, made["markdown"]);
    const before = readStoryOf(world, QUICK).records.length;
    const run = await cli([
      "video-prompt",
      "--story",
      QUICK,
      "--final",
      record["id"],
      "--text-file",
      file,
      "--json",
    ]);
    expect(run.code).not.toBe(0);
    const { error } = JSON.parse(run.out);
    expect(error.code).toBe("video_prompt_old");
    expect(error.message).toContain(
      `bungo video-prompt --story ${QUICK} --rewrite ${record["rewrite"]}`,
    );
    expect(readStoryOf(world, QUICK).records).toHaveLength(before);
  });

  test("a writer who gives a scene a decimal length is told which and what to make it (D-95)", async () => {
    configure();
    const seen = gagAgent(world, (script) => {
      script["scenes"][1]["timing_seconds"] = 5.5;
    });
    let message = "";
    try {
      await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
      message = error.message;
    }
    expect(message).toContain("scenes[1].timing_seconds is 5.5");
    expect(message).toContain("Make it 5 or 6");
    // The packet says so before: whole seconds, one keyframe, faces and not names, Chinese.
    for (const text of [
      "<how long it lasts, as a whole number of seconds>",
      '"keyframe"',
      "Write every field the model reads in Chinese",
      "never the name of a card's expression",
      "A camera move is said once in a shot",
      "the model is told the seconds of every beat of a shot that has more than one (12–14 s, 9–10.5 s)",
      "Every one is sent, as a sentence of the last line, so give none twice",
    ])
      expect(seen.prompts["rewrite"], text).toContain(text);
  });

  test("a final copy that could not be recorded is not left in the folder (D-91)", async () => {
    configure();
    gagAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    const made = JSON.parse((await cli(["video-prompt", "--story", QUICK, "--json"])).out);
    const record = made["video_prompt"];
    const dir = path.join(world.root, ...String(record["evidence"]).split("/"));
    const file = path.join(world.root, "my-copy.md");
    fs.writeFileSync(file, made["markdown"]);
    const ask = () =>
      cli([
        "video-prompt",
        "--story",
        QUICK,
        "--final",
        record["id"],
        "--text-file",
        file,
        "--json",
      ]);
    expect((await ask()).code).toBe(0);
    // Another command writes to the story while the copy is being filed.
    const { randomHex } = world.deps;
    world.deps.randomHex = (bytes) => {
      const story = readStoryOf(world, QUICK);
      updateStory(openProject(world.root), QUICK, story.revision, (one) => one);
      return randomHex(bytes);
    };
    const failed = await ask();
    world.deps.randomHex = randomHex;
    expect(failed.code).toBe(4);
    expect(JSON.parse(failed.out)["error"]["code"]).toBe("revision_conflict");
    const copies = () => fs.readdirSync(dir).filter((name) => name.startsWith("final-prompt"));
    expect(copies()).toEqual(["final-prompt.md"]);
    // The next one takes the number, and is the only other copy.
    expect(JSON.parse((await ask()).out)["video_prompt_final"]["evidence"]).toBe(
      `${record["evidence"]}/final-prompt-2.md`,
    );
    expect(copies().sort()).toEqual(["final-prompt-2.md", "final-prompt.md"]);
  });

  test("--final needs its prompt and its file, takes no --rewrite or --label, and refuses a prompt of one part", async () => {
    configure();
    gagAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    const file = path.join(world.root, "my-copy.md");
    fs.writeFileSync(file, "anything\n");
    const of = async (...more: string[]) => {
      const run = await cli(["video-prompt", "--story", QUICK, ...more, "--json"]);
      return [run.code, JSON.parse(run.out)["error"]?.["code"]];
    };
    expect(await of("--final", "x")).toEqual([2, "missing_value"]);
    expect(await of("--text-file", file)).toEqual([2, "missing_value"]);
    expect(await of("--final", "x", "--text-file", file, "--label", "y")).toEqual([
      2,
      "invalid_value",
    ]);
    expect((await of("--final", "x", "--text-file", file))[1]).toBe("video_prompt_missing");
  });

  test("a writer whose beats miss their seconds is rejected; the host names the numbers", async () => {
    configure();
    gagAgent(world, (script) => {
      script["scenes"][1]["beats"][1]["duration"] = 2;
    });
    let message = "";
    try {
      await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
      message = error.message;
    }
    expect(message).toContain("scenes[1].beats add up to 5 seconds; the scene lasts 6");
    expect(readStoryOf(world, QUICK).records.some((r) => r["type"] === "rewrite")).toBe(false);
  });

  test("a spoken line outside the dialogue lock, or narration under no_narration, is rejected", async () => {
    configure();
    gagAgent(world, (script) => {
      script["scenes"][1]["dialogue"][0]["line"] = "Fine, toaster.";
      script["scenes"][0]["voiceover"] = "Every morning, the same toaster.";
    });
    let message = "";
    try {
      await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
      message = error.message;
    }
    expect(message).toContain(
      'scenes[1].dialogue[0] "Pip: Fine, toaster." is not one of the dialogue lock\'s lines',
    );
    expect(message).toContain(
      "scenes[0].voiceover narrates, and the dialogue lock says no narration",
    );
  });

  test("a rewrite outside the mode whose script does not hold is refused, and nothing is recorded", async () => {
    configure({ mode: false });
    gagAgent(world, (script) => {
      // Outside the mode the writer gets the plain shape; this one narrates and has no piece.
      delete script["piece"];
      script["scenes"][0]["voiceover"] = "Pip again.";
    });
    const rewrite = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(rewrite.exit).toBe(0);
    const before = readStoryOf(world, QUICK).records.length;
    const result = await cli(["video-prompt", "--story", QUICK, "--json"]);
    expect(result.code).toBe(1);
    const data = JSON.parse(result.out) as { error: { code: string; message: string } };
    expect(data.error.code).toBe("video_prompt_invalid");
    expect(data.error.message).toContain("script needs a piece section");
    expect(readStoryOf(world, QUICK).records.length).toBe(before);
  });

  test("the command refuses inside a run, and names a missing rewrite", async () => {
    configure();
    expect(await code(() => cmdVideoPrompt(world.deps, world.root, QUICK, {}))).toBe(
      "rewrite_missing",
    );
    gagAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    world.deps.env[RUN_ENV] = "run-x";
    expect(await code(() => cmdVideoPrompt(world.deps, world.root, QUICK, {}))).toBe("host_only");
  });

  test("the command is on the help map, and next still reads the story", async () => {
    const help = await cli(["video-prompt", "--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toContain(
      'bungo video-prompt --story <id> [--rewrite <rewrite id>] [--label "<free text>"] [--dry-run]',
    );
    expect(help.out).toContain("bungo --skill video-prompt");
    const next = cmdNext(world.deps, world.root, QUICK);
    expect(next.exit).toBe(0);
  });
});

/** Every file under the project's story evidence, so a test can see that nothing was written. */
function evidenceFiles(): string[] {
  const root = path.join(world.root, "story-roadmap");
  if (!fs.existsSync(root)) return [];
  return (fs.readdirSync(root, { recursive: true }) as string[]).sort();
}

async function rejection(fn: () => Promise<unknown>): Promise<BungoError> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  throw new Error("no error");
}

describe("review 1 of the single-shot video prompt (D-68)", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("2", "This one sounds like me.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
  });

  test("the writer, the cinematographer and the reviewer get the whole cards, as a hashed input and in the packet", async () => {
    configure();
    withCinematographer();
    // withCinematographer replaces the style; the label is not needed here.
    const seen = gagAgent(world);
    const result = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(result.exit).toBe(0);
    for (const step of ["rewrite", "cinematography", "align"]) {
      const input = seen.cards[step];
      expect(input, step).toBeDefined();
      if (!input) continue;
      expect(createHash("sha256").update(input.text).digest("hex")).toBe(input.sha256);
      const held = JSON.parse(input.text) as { cards: Record<string, any>[] };
      expect(held.cards[0]).toMatchObject({
        id: "pip",
        kind: "character",
        names: "Pip, a small grey cat",
        text: "round, short-legged, one white sock on the left forepaw",
        expressions: [{ name: "deadpan", text: "half-closed eyes, flat mouth" }],
        from: { layer: "series", scope: "video_prompt.cards.pip" },
      });
      expect(seen.prompts[step]).toContain(
        "- `pip` (character): Pip, a small grey cat — round, short-legged, one white sock on the left forepaw",
      );
      expect(seen.prompts[step]).toContain(
        "  - expression `deadpan`: half-closed eyes, flat mouth",
      );
      expect(seen.prompts[step]).toContain("`video-prompt/cards.json`");
    }
  });

  test("the mode's instructions say how a silent or dialogue-only piece is written, shot and read", async () => {
    configure();
    withCinematographer();
    const seen = gagAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    const writer = seen.prompts["rewrite"] ?? "";
    expect(writer).toContain(
      "In this mode the general task above reads this way: a scene's voiceover is null when nothing is narrated there",
    );
    expect(writer).toContain(
      "On-screen text counts as spoken when it is spoken in that scene's voiceover or dialogue",
    );
    expect(writer).toContain("The rule for narration that flows applies to every spoken line");
    expect(seen.prompts["cinematography"]).toContain(
      "A scene with no voiceover has no span to quote: time its sound cues with at",
    );
    const reviewer = seen.prompts["align"] ?? "";
    expect(reviewer).toContain("In this mode fluency reads what is spoken, in time order");
    expect(reviewer).toContain(
      "In a piece with no spoken words, give each transition its verdict on picture and sound",
    );
  });

  test("a cinematographer that hands in a file that is not JSON is rejected with the problem named, never a crash", async () => {
    configure();
    withCinematographer();
    gagAgent(
      world,
      () => {},
      (script) => {
        script["__raw"] = "{ this is not json";
      },
    );
    const error = await rejection(() => cmdRewrite(world.deps, world.root, QUICK, "short-gag", {}));
    expect(error.code).toBe("draft_step_rejected");
    expect(error.message).toContain("What the cinematography step handed in was rejected");
    expect(readStoryOf(world, QUICK).records.some((r) => r["type"] === "rewrite")).toBe(false);
  });

  test("a scene sound that does not read is a problem in the mode, named by the host", async () => {
    configure();
    gagAgent(world, (script) => {
      script["scenes"][0]["sound"] = { cues: "silence" };
    });
    const error = await rejection(() => cmdRewrite(world.deps, world.root, QUICK, "short-gag", {}));
    expect(error.message).toContain(
      "scenes[0].sound must have a bed, and cues each with a sound, what it serves and at (a second) or on (a quoted span)",
    );
  });

  test("a style outside the mode files a script with old-shaped fields, and it reads back everywhere", async () => {
    configure({ mode: false });
    gagAgent(world, (script) => {
      delete script["piece"];
      script["scenes"][0]["voiceover"] = "Pip again.";
      script["scenes"][0]["beats"] = ["one", "two"];
      script["scenes"][1]["dialogue"] = "Pip: hi";
      script["scenes"][1]["sound"] = { cues: "silence" };
    });
    const rewrite = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(rewrite.exit).toBe(0);
    const id = String((readStoryOf(world, QUICK).records.at(-1) as Record<string, unknown>)["id"]);
    // Read back for a reaction: never evidence_changed.
    const feel = await cmdFeel(world.deps, world.root, QUICK, {
      rewrite: id,
      relayedFrom: "chat",
      verbatim: "the cat should talk more",
    });
    expect(feel.exit).toBe(0);
    // Read back for the prompt: refused as not a video prompt, not as changed evidence.
    const result = await cli(["video-prompt", "--story", QUICK, "--json"]);
    const data = JSON.parse(result.out) as { error: { code: string; message: string } };
    expect(data.error.code).toBe("video_prompt_invalid");
    expect(data.error.message).toContain('Style "short-gag" does not turn the mode on');
    expect(data.error.message).toContain(`then add --from-rewrite ${id}`);
    // A rewrite from that one, after the reaction, reads it back too.
    const again = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", { fromRewrite: id });
    expect(again.exit).toBe(0);
  });

  test("the recovery command of an invalid prompt runs as given", async () => {
    configure();
    gagAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    // The series card the script cites is gone from the layers since.
    editLayer(world, `series/${SERIES}.json`, (layer) => {
      delete layer["video_prompt"];
    });
    const result = await cli(["video-prompt", "--story", QUICK, "--json"]);
    const data = JSON.parse(result.out) as { error: { code: string; message: string } };
    expect(data.error.code).toBe("video_prompt_invalid");
    const command = `bungo rewrite --story ${QUICK} --style short-gag --fresh`;
    expect(data.error.message).toContain(command);
    gagAgent(world, (script) => {
      delete script["piece"]["cards"];
    });
    const again = await cli(command.split(" ").slice(1));
    expect(again.code).toBe(0);
    const prompt = await cli(["video-prompt", "--story", QUICK]);
    expect(prompt.code).toBe(0);
  });

  test("an option left without its value is refused before anything runs, and nothing is written", async () => {
    configure();
    gagAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    const records = readStoryOf(world, QUICK).records.length;
    const files = evidenceFiles();
    const result = await cli(["video-prompt", "--story", QUICK, "--label", "--dry-run", "--json"]);
    expect(result.code).toBe(2);
    const data = JSON.parse(result.out) as { error: { code: string; message: string } };
    expect(data.error.code).toBe("missing_value");
    expect(data.error.message).toContain('--label needs a value; "--dry-run" is an option');
    expect(readStoryOf(world, QUICK).records.length).toBe(records);
    expect(evidenceFiles()).toEqual(files);
    // A value that starts with -- is given with =.
    const dry = await cli(["video-prompt", "--story", QUICK, "--label=--any model", "--dry-run"]);
    expect(dry.code).toBe(0);
    expect(dry.out).toContain("For: --any model");
  });
});

describe("review 2 of the single-shot video prompt (D-69)", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("2", "This one sounds like me.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
  });

  test("outside the mode a cinematographer may drop beats and dialogue, and an alignment's video_prompt: null is ignored", async () => {
    configure();
    withCinematographer();
    // The same pairing without the mode.
    editShared(world, (layer) => {
      const types = layer["script_types"] as Record<string, Record<string, unknown>>;
      delete (types["short-gag"] as Record<string, unknown>)["video_prompt"];
    });
    gagAgent(
      world,
      (script) => {
        delete script["piece"];
        script["scenes"][0]["voiceover"] = "Pip waits.";
        script["scenes"][1]["voiceover"] = "Not today, toaster.";
      },
      (script) => {
        for (const scene of script["scenes"] as Script[]) {
          delete scene["beats"];
          delete scene["dialogue"];
        }
      },
      (doc) => {
        doc["video_prompt"] = null;
      },
    );
    const result = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(result.exit).toBe(0);
    const record = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    expect(record["type"]).toBe("rewrite");
    expect(record["alignment"]).not.toHaveProperty("video_prompt");
  });

  test("outside the mode a line the cinematographer adds is never copy, and legacy fields pass through as filed (D-71)", async () => {
    configure();
    withCinematographer();
    editShared(world, (layer) => {
      const types = layer["script_types"] as Record<string, Record<string, unknown>>;
      delete (types["short-gag"] as Record<string, unknown>)["video_prompt"];
    });
    gagAgent(
      world,
      (script) => {
        delete script["piece"];
        script["scenes"][0]["voiceover"] = "Pip waits.";
        script["scenes"][1]["voiceover"] = "Not today, toaster.";
        // Fields an older script carried in shapes of its own.
        script["scenes"][0]["dialogue"] = "PIP: (hums)";
        script["scenes"][0]["beats"] = "slow, then fast";
        delete script["scenes"][1]["dialogue"];
        delete script["scenes"][1]["beats"];
      },
      (script) => {
        // A line nobody checked, added by the cinematographer.
        (script["scenes"] as Script[])[1]["dialogue"] = [
          { speaker: "Pip", line: "The gold toaster is half price today." },
        ];
        // Shapes 0.22.1 held as filed (D-72): a sound with an empty music,
        // a camera with a null colour.
        const first = (script["scenes"] as Script[])[0] as Script;
        first["sound"] = { bed: "Rain", music: "", cues: [] };
        first["camera"] = { ...(first["camera"] as Script), colour: null };
        // More shapes 0.22.1 held (D-73): null cues, and a colour whose
        // departure gives no reason.
        const second = (script["scenes"] as Script[])[1] as Script;
        second["sound"] = { bed: "Rain", music: "", cues: null };
        second["camera"] = {
          ...(second["camera"] as Script),
          colour: {
            dominant: "cream",
            accent: "red",
            rest: "grey",
            departures: [{ knob: "warmth", to: "cooler", why: "" }],
          },
        };
      },
      (doc) => {
        doc["video_prompt"] = null;
      },
    );
    const result = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(result.exit).toBe(0);
    const data = result.data as { script: { scenes: Record<string, unknown>[] } };
    expect(data.script.scenes[0]?.["dialogue"]).toBe("PIP: (hums)");
    expect(data.script.scenes[0]?.["beats"]).toBe("slow, then fast");
    expect(data.script.scenes[0]?.["sound"]).toEqual({ bed: "Rain", music: "", cues: [] });
    expect(data.script.scenes[0]?.["camera"]).toMatchObject({ colour: null });
    expect(data.script.scenes[1]?.["sound"]).toEqual({ bed: "Rain", music: "", cues: [] });
    expect(data.script.scenes[1]?.["camera"]).toMatchObject({
      colour: { departures: [{ knob: "warmth", to: "cooler", why: "" }] },
    });
    expect(result.text.join("\n")).not.toContain("half price");
    expect(result.text.join("\n")).not.toContain("PIP: (hums)");
  });

  test("an empty, blank or several-line value is refused before anything runs, and nothing is written", async () => {
    configure();
    gagAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    const records = readStoryOf(world, QUICK).records.length;
    const files = evidenceFiles();
    for (const [argv, code] of [
      [["--rewrite="], "missing_value"],
      [["--rewrite", "   "], "missing_value"],
      [["--label="], "missing_value"],
      [["--label", "a model\n## 0. More"], "invalid_value"],
    ] as const) {
      const result = await cli(["video-prompt", "--story", QUICK, ...argv, "--json"]);
      expect(result.code, argv.join(" ")).toBe(2);
      const data = JSON.parse(result.out) as { error: { code: string } };
      expect(data.error.code).toBe(code);
    }
    expect(readStoryOf(world, QUICK).records.length).toBe(records);
    expect(evidenceFiles()).toEqual(files);
  });

  test("the recovery command survives a shell, for a style with a space, a dollar or a leading dash, in the mode or not yet (D-69, D-70, D-71)", async () => {
    for (const style of ["short gag", "under $5", "--label"])
      for (const inMode of [true, false]) {
        configure();
        editShared(world, (layer) => {
          layer["script_types"] = { [style]: inMode ? { video_prompt: {} } : {} };
        });
        editLayer(world, `series/${SERIES}.json`, (layer) => {
          layer["video_prompt"] = {
            cards: [{ id: "pip", names: "Pip, a small grey cat", text: "round, short-legged" }],
          };
        });
        // Outside the mode the writer writes an ordinary script.
        gagAgent(world, (script) => {
          if (!inMode) delete script["piece"];
        });
        expect((await cmdRewrite(world.deps, world.root, QUICK, style, { fresh: true })).exit).toBe(
          0,
        );
        if (inMode)
          editLayer(world, `series/${SERIES}.json`, (layer) => {
            delete layer["video_prompt"];
          });
        const result = await cli(["video-prompt", "--story", QUICK, "--json"]);
        const data = JSON.parse(result.out) as { error: { code: string; message: string } };
        expect(data.error.code).toBe("video_prompt_invalid");
        const line = /so the writer fills these fields: (bungo rewrite [^\n]*)/.exec(
          data.error.message,
        )?.[1];
        expect(line, style).toBeDefined();
        // The rendered command, split as a shell splits it.
        const argv = execFileSync("sh", ["-c", `printf '%s\\n' ${line ?? ""}`], {
          encoding: "utf8",
        })
          .split("\n")
          .filter((word) => word !== "");
        expect(argv.slice(0, 2)).toEqual(["bungo", "rewrite"]);
        // The person turns the mode on for the style, as the message says.
        if (!inMode)
          editShared(world, (layer) => {
            layer["script_types"] = { [style]: { video_prompt: {} } };
          });
        gagAgent(world, (script) => {
          if (inMode) delete script["piece"]["cards"];
        });
        const again = await cli(argv.slice(1));
        expect(again.code, `${style}: ${again.err}`).toBe(0);
        const story = readStoryOf(world, QUICK);
        expect(story.records.at(-1)).toMatchObject({ type: "rewrite", style });
        expect((await cli(["video-prompt", "--story", QUICK])).code).toBe(0);
      }
  });
});

/**
 * The mode under a shot book, with stand-ins for the writer, the
 * cinematographer and the reviewer. A test may change a cinematographer's
 * pass (counted from 1), give the reviewer's camera verdict per review, and
 * set camera rounds. Returns the prompts each step was given.
 */
function shotBookAgent(
  options: {
    rounds?: number;
    cinematography?: (pass: number, doc: Script) => void;
    cameraFit?: (review: number) => string;
  } = {},
): Record<string, string> {
  configure();
  fs.mkdirSync(path.join(world.root, "refs"), { recursive: true });
  fs.writeFileSync(
    path.join(world.root, "refs", "kitchen.png"),
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
      "base64",
    ),
  );
  fs.writeFileSync(
    path.join(world.root, "lock-cards.json"),
    JSON.stringify({
      schema: "bungo-lock-cards/v1",
      anchor: {
        format: "vertical frame",
        light: "soft window light",
        colour: {
          dominant: "cream owns the frame",
          accents: "chrome only punctuates",
          saturation: "low",
          contrast: "soft",
          blacks: "warm dark",
          highlights: "the window blooms",
        },
        texture: "flat colour, thick ink outlines",
        sound: "room tone",
        negatives: ["no printed text"],
      },
      cards: [
        {
          id: "pip-look",
          names: "Pip",
          text: "a small grey cat with one white sock",
          reference_images: ["refs/kitchen.png"],
        },
      ],
    }),
  );
  editShared(world, (layer) => {
    layer["script_types"] = {
      "short-gag": {
        writer: { kind: "agy", model: "writer-model", effort: "model-encoded" },
        cinematographer: { kind: "claude", model: "camera-model", effort: "high" },
        reviewer: { kind: "claude", model: "review-model", effort: "high" },
        reference_images: ["refs/kitchen.png"],
        shot_book: { lock_cards: "lock-cards.json", transition_kinds: ["hard-cut"] },
        video_prompt: options.rounds !== undefined ? { camera_rounds: options.rounds } : {},
      },
    };
  });
  const prompts: Record<string, string> = {};
  let passes = 0;
  let aligns = 0;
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
    prompts[step] = fs.readFileSync(path.join(params.cwd, "packet", "prompt.md"), "utf8");
    const dir = path.join(params.cwd, ...packet.output.dir.split("/"));
    const goalRef = packet.goal?.id ?? null;
    const input = (name: string): string => {
      const found = packet.inputs.find((i) => i.name === name);
      return found ? fs.readFileSync(path.join(params.cwd, ...found.path.split("/")), "utf8") : "";
    };
    if (step === "rewrite") {
      // The writer of a shot book writes a v1 script, the piece section with it.
      fs.writeFileSync(path.join(dir, "script.json"), JSON.stringify(gagScript(goalRef)));
    } else if (step === "cinematography") {
      const script = JSON.parse(input("rewrite/script.json")) as Script;
      const { transition_in: _in, transition_out: _out, ...camera } = CAMERA;
      const ids = (script["scenes"] as Script[]).map((scene) => scene["id"] as string);
      const doc: Script = {
        ...script,
        schema: "bungo-script/v2",
        sound: { bed: "room tone under the whole piece", music: null },
        seams: [
          {
            from: null,
            to: "scene-1",
            kind: "hard-cut",
            carries: "the stare",
            state: "Pip small on the counter",
            sound: null,
          },
          {
            from: "scene-1",
            to: "scene-2",
            kind: "hard-cut",
            carries: "the lever's click",
            state: "the toaster centred, lever down",
            sound: "the lever's click rings across the cut",
          },
          {
            from: "scene-2",
            to: null,
            kind: "hard-cut",
            carries: "the stare held",
            state: "Pip's face filling the frame",
            sound: null,
          },
        ],
        scenes: (script["scenes"] as Script[]).map((scene) => ({
          ...scene,
          sound: {
            bed: "kitchen hum",
            // Scene 2 speaks only a dialogue line: its cue on that line is timed with at.
            cues: [
              scene["id"] === "scene-2"
                ? { at: 1, sound: "a dry sniff under Pip's line", serves: "the line" }
                : { at: 1, sound: "a spring creaks", serves: "the wait" },
            ],
            music: null,
          },
          camera: {
            ...camera,
            colour: { dominant: "cream", accent: "chrome", rest: "grey", departures: [] },
          },
        })),
      };
      passes += 1;
      options.cinematography?.(passes, doc);
      fs.writeFileSync(path.join(dir, "script.json"), JSON.stringify(doc));
      const frame = (scene: string, moment: string, at: number) => ({
        id: `${scene}.${moment}`,
        scene,
        moment,
        at_seconds: at,
        same_as: null,
        cards: ["pip-look"],
        reference_images: ["reference-images/1-kitchen.png"],
        composition: "Pip on the right third, the toaster on the left",
        content: "the counter with Pip and the toaster",
        depth: "toaster in front, the window behind",
        light: "soft window light from frame right",
        colour: { dominant: "cream", accent: "chrome", rest: "grey" },
        keep_clear: "the top of frame",
        negatives: ["no second cat"],
      });
      fs.writeFileSync(
        path.join(dir, "frames.json"),
        JSON.stringify({
          schema: "bungo-frames/v1",
          goal_ref: goalRef,
          frames: ids.flatMap((id) => [
            frame(id, "start", 0),
            frame(id, "end", id === "scene-1" ? 4 : 6),
          ]),
        }),
      );
    } else {
      fs.writeFileSync(
        path.join(dir, "alignment.json"),
        JSON.stringify({
          schema: "bungo-alignment/v1",
          goal_ref: goalRef,
          voice: { fit: "yes", notes: "Plain.", markers: [] },
          goal: { fit: "yes", notes: "One gag." },
          facts: { kept: [], missing: [], invented: [] },
          camera: {
            fit: options.cameraFit?.((aligns += 1)) ?? "yes",
            notes: "Motivated.",
            breaks: [],
            pairs: [
              { from: null, to: "scene-1", holds: "yes", note: "Opens held." },
              { from: "scene-1", to: "scene-2", holds: "yes", note: "Cuts on the click." },
              { from: "scene-2", to: null, holds: "yes", note: "Rests held." },
            ],
          },
          sound: { fit: "yes", notes: "One bed.", breaks: [] },
          frames: { fit: "yes", notes: "Stills agree.", breaks: [] },
          visuals: { mismatches: [] },
          left_out: [],
          fluency: {
            fit: "yes",
            notes: "The one line lands.",
            breaks: [],
            transitions: [
              { from: null, to: "scene-1", holds: "yes", note: "Carries." },
              { from: "scene-1", to: "scene-2", holds: "yes", note: "Carries." },
              { from: "scene-2", to: null, holds: "yes", note: "Carries." },
            ],
          },
          video_prompt: { fit: "yes", notes: "The beat lands.", breaks: [] },
        }),
      );
    }
    fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify(BARE_RESULT));
    terminal.status = "done";
  };
  return prompts;
}

describe("the single-shot video prompt with a shot book (D-68)", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("2", "This one sounds like me.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
  });

  test("the writer keeps the piece section, the cinematographer the seams, and a seam's sound reaches the prompt", async () => {
    const prompts = shotBookAgent();
    const rewrite = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(rewrite.exit).toBe(0);
    // The writer is told the piece section is still theirs under the shot book.
    expect(prompts["rewrite"]).toContain(
      "the single-shot video prompt's piece section below is still yours",
    );
    expect(prompts["rewrite"]).toContain(
      "This rewrite also has a shot book: each scene's look, colour, sound section, the seams and the frames are the cinematographer's",
    );
    expect(prompts["cinematography"]).toContain(
      "A sound that crosses a handover goes on that seam's sound",
    );
    // Under a shot book a cue's on quotes the voiceover only (D-52, D-70).
    expect(prompts["cinematography"]).toContain(
      "A cue's on quotes the scene's voiceover only, never a dialogue line: time a cue on a spoken line with at.",
    );
    const result = await cli(["video-prompt", "--story", QUICK, "--json"]);
    expect(result.code).toBe(0);
    const data = JSON.parse(result.out) as {
      markdown: string;
      prompt: { sections: { key: string; parts: { from: string; text: string }[] }[] };
    };
    const sound = data.prompt.sections.find((section) => section.key === "sound-dialogue");
    expect(sound?.parts).toContainEqual({
      from: "seams[1].sound",
      text: "4 s · handover scene-1 to scene-2: the lever's click rings across the cut",
    });
    expect(sound?.parts).toContainEqual({
      from: "sound.bed",
      text: "Bed: room tone under the whole piece",
    });
    expect(sound?.parts.map((p) => p.text)).toContain(
      "4–10 s · scene-2: bed kitchen hum; 5 s a dry sniff under Pip's line",
    );
    expect(data.markdown).toContain('a dry sniff under Pip\'s line. Pip說："Not today, toaster."');
    // A sound over a cut stands in the line that the cut opens.
    expect(data.markdown).toMatch(
      /^4–10 s：.*剪接的時候，the lever's click rings across the cut\./mu,
    );
    expect(data.markdown).toContain("[Audio]\n");
    expect(data.markdown).toMatch(/環境音是room tone under the whole piece\./u);
  });

  test("a round whose camera pass carries a cue that quotes nothing is checked, never crashes, and the rewrite is filed (Astra 8.2)", async () => {
    shotBookAgent({
      rounds: 1,
      cameraFit: (review) => (review === 1 ? "no" : "yes"),
      cinematography: (pass, doc) => {
        if (pass === 2)
          (doc["scenes"] as Script[])[0]!["sound"]["cues"] = [
            { at: 1, on: null, sound: "a click", serves: "the beat" },
          ];
      },
    });
    const rewrite = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(rewrite.exit).toBe(0);
    const record = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    expect(record["camera_rounds"]).toHaveLength(1);
    expect(record["camera_rounds"][0]["review"]).toMatchObject({ fit: "no" });
    expect((await cli(["video-prompt", "--story", QUICK, "--rewrite", record["id"]])).code).toBe(0);
  });
});

describe("the shared craft knowledge is discoverable (D-67)", () => {
  test("bungo --skill names the references and the procedure, and each prints", async () => {
    const skill = await cli(["--skill"]);
    for (const name of ["camera-moves", "performance", "punchline", "negatives"]) {
      expect(skill.out).toContain(`- \`${name}\`: `);
      const ref = await cli(["--skill", "--ref", name]);
      expect(ref.code).toBe(0);
      expect(ref.out).toBe((REFERENCES.find((d) => d.name === name)?.text ?? "").trimEnd());
    }
    expect(skill.out).toContain("- `video-prompt`: ");
    const proc = await cli(["--skill", "video-prompt"]);
    expect(proc.out).toContain("bungo video-prompt --story <id>");
    // The person's words that fix what is said mean a lock (D-71).
    expect(proc.out).toContain("the writer fills\n`piece.dialogue_lock`");
    expect(proc.out).toContain('"no narration" or "no voiceover" mean a lock');
  });

  test("each reference gives the term, what it means and when to use it", async () => {
    const camera = (await cli(["--skill", "--ref", "camera-moves"])).out;
    for (const term of [
      "Smash zoom",
      "Whip pan",
      "Whip cut",
      "Worm's-eye",
      "Bird's-eye",
      "Rear three-quarter tracking",
      "Foreshortened push",
      "Dutch angle",
      "Crash zoom",
      "Rack focus",
      "Snap zoom",
    ])
      expect(camera).toContain(`| ${term} `);
    expect(camera).toMatch(/\| Term +\| What it is +\| Use it when +\|/);
    // What the camera can see (D-71).
    expect(camera).toContain("## What the camera can see");
    for (const term of [
      "Screen direction",
      "Camera side of a face",
      "Readable expression",
      "Light from the camera",
      "Framing for the feet",
      "The back of a head",
      "The 180-degree line",
    ])
      expect(camera).toContain(`| ${term} `);
    const performance = (await cli(["--skill", "--ref", "performance"])).out;
    for (const term of [
      "Anticipation",
      "Smear frame",
      "Impact frame",
      "Overshoot and settle",
      "Squash and stretch",
      "Hold",
      "Double-take",
      "Deadpan",
      "Wide-eyed",
      "Gritted teeth",
    ])
      expect(performance).toContain(`| ${term}`);
    const punchline = (await cli(["--skill", "--ref", "punchline"])).out;
    for (const term of [
      "Setup",
      "Escalation",
      "Silence before the beat",
      "The beat",
      "Reaction hold",
      "Callback",
      "Rule of three",
      "Cut on the laugh",
    ])
      expect(punchline).toContain(`| ${term}`);
    const negatives = (await cli(["--skill", "--ref", "negatives"])).out;
    for (const phrase of [
      "Every one you give is sent, the standing ones first, each once",
      "照片質感或 3D 算圖質感的畫面",
      "Watermarks, logos",
      "Extra or missing limbs, fingers",
      "Faces that morph",
      "Sliding feet",
      "Style drift between shots",
    ])
      expect(negatives).toContain(phrase);
  });
});

// The blind end-to-end test's gaps (D-71). Every fixture is invented.
describe("what bungo video-prompt tells the agent (D-71)", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("2", "This one sounds like me.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
  });

  test("a check the reviewer did not pass is a warning with its breaks, in --json and on the record; the prompt is still filed", async () => {
    configure();
    gagAgent(
      world,
      () => {},
      () => {},
      (doc) => {
        doc["video_prompt"] = {
          fit: "partly",
          notes: "One move is unnamed.",
          breaks: ["Beat 2 of scene-2 says the camera gets closer without naming the move"],
        };
      },
    );
    const rewrite = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(rewrite.exit).toBe(0);
    const rewriteId = String(
      (readStoryOf(world, QUICK).records.at(-1) as Record<string, unknown>)["id"],
    );
    const text = await cli(["video-prompt", "--story", QUICK, "--dry-run"]);
    expect(text.code).toBe(0);
    expect(text.out).toContain(
      'Warning: The rewrite\'s reviewer did not pass its video prompt check (partly): "Beat 2 of scene-2 says the camera gets closer without naming the move".',
    );
    expect(text.out).toContain(
      `bungo feel --story ${QUICK} --rewrite ${rewriteId}, then write it again from it: bungo rewrite --story ${QUICK} --style short-gag --from-rewrite ${rewriteId}`,
    );
    const result = await cli(["video-prompt", "--story", QUICK, "--json"]);
    expect(result.code).toBe(0);
    const data = JSON.parse(result.out) as {
      review: unknown;
      video_prompt: { review: unknown };
    };
    const review = {
      fit: "partly",
      checks: [
        {
          check: "video_prompt",
          fit: "partly",
          notes: "One move is unnamed.",
          breaks: ["Beat 2 of scene-2 says the camera gets closer without naming the move"],
        },
      ],
    };
    expect(data.review).toEqual(review);
    expect(data.video_prompt.review).toEqual(review);
    expect(readStoryOf(world, QUICK).records.at(-1)).toMatchObject({
      type: "video-prompt",
      review,
    });
  });

  test("the prompt's length is printed and recorded; a person's max_chars warns past it and blocks nothing", async () => {
    configure();
    editShared(world, (layer) => {
      layer["script_types"] = {
        "short-gag": { video_prompt: { label: "any video model", max_chars: 200 } },
      };
    });
    const seen = gagAgent(world);
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    const result = await cli(["video-prompt", "--story", QUICK, "--json"]);
    expect(result.code).toBe(0);
    const data = JSON.parse(result.out) as {
      characters: number;
      markdown: string;
      warnings: string[];
      video_prompt: { characters: number };
    };
    expect(data.characters).toBe(Array.from(data.markdown).length);
    expect(data.video_prompt.characters).toBe(data.characters);
    expect(data.warnings).toContainEqual(
      expect.stringContaining(
        `The assembled draft has ${data.characters.toLocaleString("en-US")} characters, over the 200 your person set (script_types."short-gag".video_prompt.max_chars). First make the final pass`,
      ),
    );
    // The writer is told the length to aim for (D-84).
    const rewrite = seen.prompts["rewrite"] ?? "";
    expect(rewrite).toContain("Aim for a model prompt of about 4000 to 7000 characters in all");
    expect(rewrite).toContain("The person set 200 characters as the most for this style");
    const text = await cli(["video-prompt", "--story", QUICK, "--dry-run"]);
    expect(text.out).toContain(
      `Length of the assembled draft: ${data.characters} characters (the limit you set: 200), `,
    );
  });

  test("the writer, cinematographer and reviewer are told to write what is seen, seconds only in beats, and the standing negatives", async () => {
    configure();
    withCinematographer();
    editLayer(world, "brand/demo-channel.json", (layer) => {
      layer["video_prompt"] = {
        art_direction: "Flat colour, thick ink outlines, a cream palette.",
        negatives: ["a watermark or logo"],
      };
    });
    const seen = gagAgent(world);
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    for (const step of ["rewrite", "cinematography", "align"]) {
      const prompt = seen.prompts[step] ?? "";
      expect(prompt, step).toContain("Write only what the camera can see and hear");
      expect(prompt, step).toContain(
        "Seconds live only in the beats' timing: never write a second or a time into camera, performance or sound text.",
      );
      expect(prompt, step).toContain("Keep each beat's camera to a short phrase");
      expect(prompt, step).toContain("- a watermark or logo");
    }
    // The host refuses a piece with no beat performance, so the writer is told it is required (Astra 10.2).
    expect(seen.prompts["rewrite"]).toContain(
      'At least one beat must give its performance: how a character times and shows it, never "none"; the host refuses a piece without one.',
    );
    const built = await cli(["video-prompt", "--story", QUICK, "--json"]);
    const data = JSON.parse(built.out) as {
      prompt: { sections: { key: string; parts: { from: string; text: string }[] }[] };
    };
    expect(data.prompt.sections.find((s) => s.key === "negatives")?.parts[0]).toEqual({
      from: "brand/demo-channel: video_prompt.negatives[0]",
      text: "a watermark or logo",
    });
  });
});

// Review 5 (D-72). Every fixture is invented.
describe("a mode script's spoken lines are checked as copy (D-72)", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world, {
      texts: ["The kettle sings.", "Pip's toaster browns bread in 40% less time."],
    });
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("2", "This one sounds like me.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
    // The number is locked: in the base and in the person's direction.
    await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "person",
      relayedFrom: "chat",
      verbatim: "Say it is 40% less time, nothing more.",
    });
  });

  test("a number spoken only in dialogue is kept or invented, and a marker quoted from dialogue is found", async () => {
    configure();
    const line = "Not today, toaster: 40% less time, done in 95 seconds.";
    gagAgent(
      world,
      (script) => {
        script["piece"]["dialogue_lock"]["lines"][0]["line"] = line;
        script["scenes"][1]["dialogue"][0]["line"] = line;
      },
      () => {},
      (doc) => {
        doc["voice"] = {
          fit: "yes",
          notes: "Plain.",
          markers: [{ marker: "dry list", found: "40% less time, done in", note: "Pip's voice." }],
        };
      },
    );
    const result = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(result.exit).toBe(0);
    const data = result.data as {
      facts: { kept: string[]; missing: string[]; invented: string[] };
      voice_markers_found: string[];
      voice_markers_missing: string[];
    };
    expect(data.facts.kept).toContain("40%");
    expect(data.facts.missing).not.toContain("40%");
    expect(data.facts.invented).toContain("95 seconds");
    expect(data.voice_markers_found).toEqual(["dry list"]);
    expect(data.voice_markers_missing).toEqual([]);
    const record = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    expect(record["alignment"]["facts_invented"]).toContain("95 seconds");
  });
});

describe("review 5: what the prompt rests on is kept and told (D-72)", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("2", "This one sounds like me.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
  });

  test("without a cinematographer, a reviewer's camera 'no' beside a video prompt 'yes' is kept and warned about", async () => {
    configure();
    gagAgent(
      world,
      () => {},
      () => {},
      (doc) => {
        doc["camera"] = {
          fit: "no",
          notes: "The camera fights the gag.",
          breaks: ["scene-2 cuts away from Pip's face on the beat"],
        };
        doc["sound"] = { fit: "partly", notes: "The click is buried.", breaks: [] };
        doc["video_prompt"] = { fit: "yes", notes: "The beat lands.", breaks: [] };
      },
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const rewrite = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    expect(rewrite["alignment"]["camera"]).toMatchObject({ fit: "no" });
    expect(rewrite["alignment"]["sound"]).toMatchObject({ fit: "partly" });
    const result = await cli(["video-prompt", "--story", QUICK, "--json"]);
    expect(result.code).toBe(0);
    const data = JSON.parse(result.out) as {
      review: { fit: string; checks: { check: string }[] };
      warnings: string[];
      video_prompt: { review: unknown };
    };
    expect(data.review.fit).toBe("no");
    expect(data.review.checks.map((c) => c.check)).toEqual(["camera", "sound"]);
    expect(data.warnings).toContain(
      "The rewrite's reviewer did not pass its camera check (no): \"scene-2 cuts away from Pip's face on the beat\".",
    );
    expect(data.warnings).toContain(
      "The rewrite's reviewer did not pass its sound check (partly): The click is buried.",
    );
    expect(data.video_prompt.review).toEqual(data.review);
    expect(readStoryOf(world, QUICK).records.at(-1)).toMatchObject({
      type: "video-prompt",
      review: data.review,
    });
  });

  test("the next-step lines after a rewrite and after a reaction to it quote the style for a shell", async () => {
    configure();
    editShared(world, (layer) => {
      layer["script_types"] = { "under $5": { video_prompt: {} } };
    });
    gagAgent(world);
    const rewrite = await cmdRewrite(world.deps, world.root, QUICK, "under $5", {});
    expect(rewrite.exit).toBe(0);
    const id = (rewrite.data as { rewrite: { id: string } }).rewrite.id;
    expect(rewrite.text.join("\n")).toContain(
      `bungo rewrite --story ${QUICK} --style 'under $5' --from-rewrite ${id}`,
    );
    const feel = await cmdFeel(world.deps, world.root, QUICK, {
      rewrite: id,
      relayedFrom: "chat",
      verbatim: "the cat should talk more",
    });
    expect(feel.exit).toBe(0);
    expect(feel.text.join("\n")).toContain(
      `Next: rewrite it again from this script: bungo rewrite --story ${QUICK} --style 'under $5' --from-rewrite ${id}`,
    );
  });

  test("the writer is told the person's 'no narration' or 'only these lines' needs a lock, and that camera_through counts from 0", async () => {
    configure();
    const seen = gagAgent(world);
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const writer = seen.prompts["rewrite"] ?? "";
    expect(writer).toContain(
      'when the person\'s words or a direction in the material say "only these lines", "nothing else is said", "no narration" or "no voiceover", the piece has fixed lines and needs the lock (with no_narration true for the last two)',
    );
    expect(writer).toContain("counting the scene's beats from 0");
    expect(writer).toContain(
      "a camera's motivation names the visible thing the move follows or reveals",
    );
  });

  test("with the layers' standing negatives, a piece that adds none of its own is assembled", async () => {
    configure();
    editLayer(world, "brand/demo-channel.json", (layer) => {
      layer["video_prompt"] = {
        art_direction: "Flat colour, thick ink outlines, a cream palette.",
        negatives: ["a watermark or logo"],
      };
    });
    const seen = gagAgent(world, (script) => {
      script["piece"]["negatives"] = [];
    });
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    expect(seen.prompts["rewrite"] ?? "").toContain("and may be empty:");
    const built = await cli(["video-prompt", "--story", QUICK, "--json"]);
    expect(built.code).toBe(0);
    const data = JSON.parse(built.out) as {
      prompt: { sections: { key: string; parts: { from: string; text: string }[] }[] };
    };
    expect(data.prompt.sections.find((s) => s.key === "negatives")?.parts).toEqual([
      { from: "brand/demo-channel: video_prompt.negatives[0]", text: "a watermark or logo" },
    ]);
  });

  test("the references' examples keep seconds in the beats, and the procedure gives the command for the person's words (D-72, D-73)", async () => {
    // A quoted example that "holds" names no seconds: the beat's timing does.
    const holds = /"([^"]+)"\s+holds/g;
    for (const name of ["camera-moves", "performance"]) {
      const text = (await cli(["--skill", "--ref", name])).out;
      const examples = [...text.matchAll(holds)].map((m) => m[1] ?? "");
      expect(examples.length, name).toBeGreaterThan(0);
      for (const example of examples)
        expect(example, name).not.toMatch(/\bseconds?\b|\d+(\.\d+)?\s?s\b/);
      expect(text, name).toContain("never a number in the text");
    }
    const procedure = (await cli(["--skill", "video-prompt"])).out;
    expect(procedure).toContain(
      'bungo direction --story <id> --decided-by person --relayed-from chat --verbatim "<their words, exactly>"',
    );
    // The read-back rule as D-71 to D-73 decided it (Astra 7.7), however the
    // procedure's lines wrap.
    const flat = procedure.replace(/\s+/g, " ");
    expect(flat).toContain(
      "without `piece`, its old `beats` and `dialogue`, its scene sound and its colour are kept exactly as filed, and beats and dialogue are never read as copy; with `piece`, what does not read is left out.",
    );
  });
});

// Review 6 and the video-model readings (D-73). Every fixture is invented.
describe("what video models needed in the prompt, and camera rounds (D-73)", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("2", "This one sounds like me.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
  });
  const setMode = (mode: Record<string, unknown>): void =>
    editShared(world, (layer) => {
      const types = layer["script_types"] as Record<string, Record<string, unknown>>;
      (types["short-gag"] as Record<string, unknown>)["video_prompt"] = mode;
    });
  /** A reviewer whose camera check reads from a list, one verdict per align run. */
  const verdicts = (fits: string[]) => {
    let n = 0;
    return (doc: Script): void => {
      const fit = fits[Math.min(n, fits.length - 1)] as string;
      n += 1;
      doc["camera"] = {
        fit,
        notes: fit === "yes" ? "Motivated moves." : "The push hides the paw.",
        breaks: fit === "yes" ? [] : ["scene-2 pushes in past the paw on the lever"],
      };
    };
  };

  test("with camera_rounds set, a camera the reviewer did not pass goes back to the cinematographer once, with the breaks", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 2 });
    const seen = gagAgent(
      world,
      () => {},
      () => {},
      verdicts(["no", "yes"]),
    );
    const result = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(result.exit).toBe(0);
    expect(seen.inputs["cinematography"]).toContain("camera-review");
    expect(seen.inputs["cinematography"]).toContain("previous/cinematography/script.json");
    expect(seen.prompts["cinematography"]).toContain(
      "Camera round 1 of 2: the reviewer did not pass your camera.",
    );
    // Without the person's length, the cinematographer is told a short default.
    expect(seen.prompts["cinematography"]).toContain("about 120 characters at most");
    expect(seen.prompts["cinematography"]).toContain("You may make a scene's state more exact");
    const record = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    expect(record["alignment"]["camera"]).toMatchObject({ fit: "yes" });
    expect(record["camera_rounds"]).toHaveLength(1);
    expect(record["camera_rounds"][0]).toMatchObject({
      round: 1,
      review: { fit: "no", breaks: ["scene-2 pushes in past the paw on the lever"] },
    });
    expect(record["camera_rounds"][0]["replaced"].map((r: { step: string }) => r.step)).toEqual([
      "cinematography",
      "align",
    ]);
    for (const ref of record["camera_rounds"][0]["replaced"] as { evidence: string }[])
      expect(fs.existsSync(path.join(world.root, ...ref.evidence.split("/")))).toBe(true);
    expect(record["runs"]).not.toContain(record["camera_rounds"][0]["replaced"][0]["run_id"]);
  });

  test("a camera round that fails keeps the rewrite as the reviewer checked it before", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    let passes = 0;
    gagAgent(
      world,
      () => {},
      (script) => {
        passes += 1;
        if (passes === 2) script["__raw"] = "not json";
      },
      verdicts(["no", "yes"]),
    );
    const result = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(result.exit).toBe(0);
    expect(passes).toBe(2);
    const record = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    expect(record["alignment"]["camera"]).toMatchObject({ fit: "no" });
    expect(record["camera_rounds"]).toEqual([
      expect.objectContaining({ round: 1, failed: expect.any(String), replaced: [] }),
    ]);
  });

  /** A cinematographer whose pass n (from 1) is changed by its own function. */
  const passes = (byPass: Record<number, (script: Script) => void>) => {
    let n = 0;
    return (script: Script): void => {
      n += 1;
      byPass[n]?.(script);
    };
  };
  const TRACK = "slow track right along the counter";
  /** The second pass mends the camera where the host allows: the camera sections and a state. */
  const repair = (script: Script): void => {
    for (const scene of script["scenes"])
      scene["camera"] = { ...scene["camera"], camera_move: TRACK };
    script["scenes"][1]["state"] = { start: "Toast in the slots", end: "Toast in the sink" };
  };
  const latest = () => readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
  const promptOf = async (rewrite: string): Promise<string> => {
    const result = await cli(["video-prompt", "--story", QUICK, "--rewrite", rewrite, "--json"]);
    expect(result.code).toBe(0);
    return (JSON.parse(result.out) as { markdown: string }).markdown;
  };

  test("a round that mends the camera is the rewrite: video-prompt and accept read the camera the reviewer passed (Fable 7.1, Astra 7.1)", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    const seen = gagAgent(world, () => {}, passes({ 2: repair }), verdicts(["no", "yes"]));
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    // The round's instruction asks only for what the host takes.
    expect(seen.prompts["cinematography"]).toContain(
      "changing only what is yours: each scene's camera section",
    );
    expect(seen.prompts["cinematography"]).toContain(
      "the host refuses a script whose beats changed",
    );
    expect(seen.prompts["cinematography"]).not.toContain(
      "the beats' camera and camera_through, and",
    );
    const record = latest();
    expect(record["camera_rounds"][0]).not.toHaveProperty("failed");
    const markdown = await promptOf(record["id"]);
    // The camera sections are the round's; the beat camera stays the writer's.
    expect(markdown).toContain(`全景，${TRACK}`);
    expect(markdown).not.toContain("全景，鎖定機位");
    expect(markdown).toContain("Toast in the slots.");
    const accept = await cmdAccept(world.deps, world.root, QUICK, {
      rewrite: record["id"],
      relayedFrom: "chat",
      verbatim: "This is the one we make.",
    });
    expect(accept.exit).toBe(0);
    const accepted = JSON.parse(
      fs.readFileSync(
        path.join(world.root, "story-roadmap", "stories", QUICK, "accepted", "script.json"),
        "utf8",
      ),
    ) as Script;
    expect(accepted["scenes"][0]["camera"]["camera_move"]).toBe(TRACK);
    // The digest accepted is the tree of the round's script, the run the
    // record names, never the run it replaced.
    const piece = latest()["piece"] as { tree_sha256: string };
    const replacedRef = (
      record["camera_rounds"][0]["replaced"] as { step: string; run_id: string; evidence: string }[]
    ).find((r) => r.step === "cinematography");
    if (!replacedRef) throw new Error("no replaced cinematography run");
    const tree = (evidence: string) =>
      candidateDigest(scanDir(path.join(world.root, ...evidence.split("/"), "candidate")));
    const keptId = (record["runs"] as string[]).find(
      (id) =>
        fs.existsSync(
          path.join(
            world.root,
            ...replacedRef.evidence.replace(replacedRef.run_id, id).split("/"),
            "candidate",
            "script.json",
          ),
        ) &&
        JSON.parse(
          fs.readFileSync(
            path.join(
              world.root,
              ...replacedRef.evidence.replace(replacedRef.run_id, id).split("/"),
              "candidate",
              "script.json",
            ),
            "utf8",
          ),
        )["scenes"][0]["camera"]?.["camera_move"] === TRACK,
    );
    if (keptId === undefined) throw new Error("the record names no run with the round's camera");
    expect(piece.tree_sha256).toBe(tree(replacedRef.evidence.replace(replacedRef.run_id, keptId)));
    expect(piece.tree_sha256).not.toBe(tree(replacedRef.evidence));
  });

  test("a rewrite from a rewrite that ran a round starts from the camera the reviewer passed", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    gagAgent(world, () => {}, passes({ 2: repair }), verdicts(["no", "yes"]));
    await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    const id = String(latest()["id"]);
    await cmdFeel(world.deps, world.root, QUICK, {
      rewrite: id,
      relayedFrom: "chat",
      verbatim: "keep the track, slower",
    });
    const seen = gagAgent(
      world,
      () => {},
      () => {},
      verdicts(["yes"]),
    );
    expect(
      (await cmdRewrite(world.deps, world.root, QUICK, "short-gag", { fromRewrite: id })).exit,
    ).toBe(0);
    expect(seen.previous["rewrite"]).toContain(TRACK);
    expect(seen.previous["rewrite"]).not.toContain('"camera_move": "locked off"');
  });

  test("a good camera pass whose review fails is not kept: the rewrite is the pair the reviewer checked", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    let aligns = 0;
    const reviewer = verdicts(["no", "yes"]);
    gagAgent(
      world,
      () => {},
      passes({ 2: repair }),
      (doc) => {
        reviewer(doc);
        aligns += 1;
        // The second review is handed in without its video_prompt section.
        if (aligns === 2) delete doc["video_prompt"];
      },
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const record = latest();
    expect(record["alignment"]["camera"]).toMatchObject({ fit: "no" });
    expect(record["camera_rounds"][0]["failed"]).toMatch(/^the reviewer's pass was rejected: /);
    const markdown = await promptOf(record["id"]);
    expect(markdown).toContain("全景，鎖定機位");
    expect(markdown).not.toContain(TRACK);
  });

  test("a round that changes a beat's camera is refused by the host and keeps the first pass", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    gagAgent(
      world,
      () => {},
      passes({
        2: (script) => {
          script["scenes"][1]["beats"][0]["camera"] = "Whip pan to the toaster";
        },
      }),
      verdicts(["no", "yes"]),
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const record = latest();
    expect(record["camera_rounds"][0]["failed"]).toContain(
      "the cinematographer's pass was rejected: scenes[1].beats was changed by the cinematographer",
    );
    expect(await promptOf(record["id"])).not.toContain("Whip pan to the toaster");
  });

  test("a round that runs out of time ends its terminal, says so plainly and files the rewrite", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    const seen = gagAgent(
      world,
      () => {},
      passes({ 2: (script) => (script["__hang"] = true) }),
      verdicts(["no"]),
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    expect(world.hc.killed).toContain(seen.terminals["cinematography"]);
    const failed = String(latest()["camera_rounds"][0]["failed"]);
    expect(failed).toMatch(/^the cinematographer did not finish within \d+ s, the wait cap$/);
    expect(failed).not.toContain("again");
    expect(latest()["alignment"]["camera"]).toMatchObject({ fit: "no" });
  });

  test("a round whose connection drops while its agent starts ends that terminal and files the rewrite as the reviewer checked it", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    const seen = gagAgent(
      world,
      () => {},
      passes({
        2: (script) => {
          script["__hang"] = true;
          world.hc.get = () => Promise.reject(new HcTransportError("connection lost"));
        },
      }),
      verdicts(["no"]),
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const record = latest();
    expect(record["camera_rounds"][0]["failed"]).toBe(
      "the connection to hc dropped while the cinematographer was starting",
    );
    expect(world.hc.killed).toContain(seen.terminals["cinematography"]);
    expect(runsOf("cinematography").at(-1)?.state).toBe("failed");
    expect(record["alignment"]["camera"]).toMatchObject({ fit: "no" });
  });

  /** The runs of a step for the story, oldest first. */
  const runsOf = (step: string) =>
    listDraftRuns(openProject(world.root), QUICK).filter((r) => r.step === step);

  test("a round whose start is uncertain finds its terminal by label and ends it (Fable 8.1, Astra 8.3)", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    // The connection dies after hc started the round's terminal: it has no address on record.
    gagAgent(
      world,
      () => {},
      () => {},
      (doc) => {
        verdicts(["no"])(doc);
        world.hc.failRun = "drop";
      },
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const round = runsOf("cinematography").at(-1);
    const terminal = world.hc.terminals.at(-1);
    expect(round?.run_id).toBe(terminal?.labels["bungo_run"]);
    expect(world.hc.killed).toContain(terminal?.address);
    expect(round?.state).toBe("failed");
    expect(round?.history.at(-1)?.note).toContain(`${terminal?.address} was ended`);
    const record = latest();
    expect(record["camera_rounds"][0]["failed"]).toBe(
      "the connection to hc dropped while the cinematographer was starting",
    );
    expect(record["camera_rounds"][0]).not.toHaveProperty("still_running");
    expect(record["runs"]).not.toContain(round?.run_id);
  });

  test("a round whose uncertain terminal cannot be looked up says it may still be running", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    gagAgent(
      world,
      () => {},
      () => {},
      (doc) => {
        verdicts(["no"])(doc);
        world.hc.failRun = "drop";
        world.hc.failList = true;
      },
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const round = runsOf("cinematography").at(-1);
    expect(round?.state).toBe("failed");
    expect(round?.history.at(-1)?.note).toContain("could not be looked up (list failed)");
    const left = latest()["camera_rounds"][0]["still_running"] as string[];
    expect(left).toEqual([
      expect.stringMatching(
        /^The terminal labelled bungo_attempt=\S+ may still be running: find it in hc and end it\.$/,
      ),
    ]);
    expect(world.progress.join("\n")).toContain(left[0]);
  });

  test("a round whose agent did not start and whose terminal could not be ended names it, with how to end it (Fable 8.1)", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    world.hc.screens = ["booting ..."];
    gagAgent(
      world,
      () => {},
      passes({
        2: (script) => {
          script["__boot"] = true;
          world.hc.unavailable.kill = 100;
        },
      }),
      verdicts(["no"]),
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const address = world.hc.terminals.at(-1)?.address ?? "";
    const round = latest()["camera_rounds"][0];
    // The start's own reason, not only its error code.
    expect(round["failed"]).toContain(
      "the cinematographer's pass did not finish: the agent did not start",
    );
    expect(round["failed"]).not.toContain("(agent_not_started)");
    expect(round["still_running"]).toEqual([
      `Terminal ${address} could not be ended and may still be running: end it with \`hc kill ${address}\`.`,
    ]);
    expect(world.progress.join("\n")).toContain(`hc kill ${address}`);
  });

  test("a connection lost while the round's agent works: a new connection ends its terminal (Fable 8.4, Astra 8.3)", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    // A client that, once its connection is lost, answers nothing, as the real one does.
    const fresh = new FakeHc();
    fresh.terminals = world.hc.terminals;
    world.deps.connectHc = () => Promise.resolve(world.hc);
    const lose = (): void => {
      let lost = false;
      const gone = <T>(real: () => Promise<T>): Promise<T> =>
        lost ? Promise.reject(new HcTransportError("connection lost")) : real();
      const hc = world.hc;
      const get = hc.get.bind(hc);
      const read = hc.read.bind(hc);
      const list = hc.list.bind(hc);
      const kill = hc.kill.bind(hc);
      let looks = 0;
      // The start is seen; the wait after it finds the connection gone, for good.
      world.hc.get = (address) => {
        if (++looks > 1) lost = true;
        return gone(() => get(address));
      };
      world.hc.read = () => gone(() => read());
      world.hc.list = (labels) => gone(() => list(labels));
      world.hc.kill = (address) => gone(() => kill(address));
      world.deps.connectHc = () => Promise.resolve(fresh);
    };
    const seen = gagAgent(
      world,
      () => {},
      passes({
        2: (script) => {
          script["__hang"] = true;
          lose();
        },
      }),
      verdicts(["no"]),
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const terminal = seen.terminals["cinematography"];
    expect(fresh.killed).toEqual([terminal]);
    const round = runsOf("cinematography").at(-1);
    expect(round?.state).toBe("failed");
    expect(round?.history.at(-1)?.note).toContain(`${terminal} was ended`);
    const record = latest();
    expect(record["camera_rounds"][0]["failed"]).toMatch(
      /^the connection to hc was lost while the cinematographer worked \(connection lost\)$/,
    );
    expect(record["camera_rounds"][0]).not.toHaveProperty("still_running");
    expect(record["alignment"]["camera"]).toMatchObject({ fit: "no" });
  });

  test("a connection lost with no new one to be had: the round's terminal is named as maybe running", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    const seen = gagAgent(
      world,
      () => {},
      passes({
        2: (script) => {
          script["__hang"] = true;
          const get = world.hc.get.bind(world.hc);
          let looks = 0;
          world.hc.get = (address) =>
            ++looks <= 1 ? get(address) : Promise.reject(new HcTransportError("connection lost"));
          world.hc.failConnect = true;
        },
      }),
      verdicts(["no"]),
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const terminal = seen.terminals["cinematography"];
    expect(latest()["camera_rounds"][0]["still_running"]).toEqual([
      `Terminal ${terminal} may still be running: end it with \`hc kill ${terminal}\`.`,
    ]);
    expect(runsOf("cinematography").at(-1)?.history.at(-1)?.note).toContain(
      "hc could not be reached to end it",
    );
  });

  test("a rewrite whose named run is gone, or that names a replaced camera only, is not read (Astra 8.1)", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    gagAgent(world, () => {}, passes({ 2: repair }), verdicts(["no", "yes"]));
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const record = latest();
    const [first, kept] = runsOf("cinematography");
    expect(record["runs"]).toContain(kept?.run_id);
    const project = openProject(world.root);
    const dir = path.join(project.state, "runs", kept?.run_id ?? "");
    const aside = path.join(world.root, "run-aside");
    // The kept camera's run is gone: neither the writer's script nor the replaced camera is read.
    fs.renameSync(dir, aside);
    const gone = await cli(["video-prompt", "--story", QUICK, "--rewrite", record["id"], "--json"]);
    expect(gone.code).not.toBe(0);
    expect(gone.out + gone.err).toContain("evidence_missing");
    expect(gone.out + gone.err).toContain(String(kept?.run_id));
    expect(gone.out + gone.err).not.toContain(String(first?.run_id));
    fs.renameSync(aside, dir);
    expect((await cli(["video-prompt", "--story", QUICK, "--rewrite", record["id"]])).code).toBe(0);
  });

  /** From now on, hc refuses to end any terminal that starts after the first `from`. */
  const killsFailFrom = (from: number): void => {
    const kill = world.hc.kill.bind(world.hc);
    world.hc.kill = (address: string) =>
      world.hc.terminals.findIndex((t) => t.address === address) >= from
        ? Promise.reject(new HcRpcError("internal", -32603, "kill failed"))
        : kill(address);
  };
  const stillRunning = (address: string) =>
    `Terminal ${address} could not be ended and may still be running: end it with \`hc kill ${address}\`.`;

  test("a rejected camera pass whose terminal could not be ended is named in still_running (Astra 9.1)", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    gagAgent(
      world,
      () => {},
      passes({
        2: (script) => {
          script["scenes"][1]["beats"][0]["camera"] = "Whip pan to the toaster";
          killsFailFrom(world.hc.terminals.length - 1);
        },
      }),
      verdicts(["no", "yes"]),
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const address = world.hc.terminals.at(-1)?.address ?? "";
    const pass = runsOf("cinematography").at(-1);
    expect(pass?.state).toBe("invalid");
    expect(pass?.left_running).toBe(address);
    const round = latest()["camera_rounds"][0];
    expect(round["failed"]).toContain("the cinematographer's pass was rejected");
    expect(round["still_running"]).toEqual([stillRunning(address)]);
    expect(world.progress.join("\n")).toContain(`hc kill ${address}`);
  });

  test("a camera pass that stops without a result, whose terminal could not be ended, is named in still_running (Fable 9.2)", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    gagAgent(
      world,
      () => {},
      passes({
        2: (script) => {
          script["__stop"] = true;
          killsFailFrom(world.hc.terminals.length - 1);
        },
      }),
      verdicts(["no"]),
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const address = world.hc.terminals.at(-1)?.address ?? "";
    const pass = runsOf("cinematography").at(-1);
    expect(pass?.state).toBe("failed");
    expect(pass?.history.at(-1)?.note).toContain("the agent stopped");
    expect(pass?.left_running).toBe(address);
    expect(latest()["camera_rounds"][0]["still_running"]).toEqual([stillRunning(address)]);
  });

  test("a camera pass hc answers with an error after its terminal started, whose terminal could not be ended, is named in still_running (Fable 9.2)", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    gagAgent(
      world,
      () => {},
      // It hands in nothing: bungo looks at its terminal to see it start.
      passes({ 2: (script) => (script["__hang"] = true) }),
      (doc) => {
        verdicts(["no"])(doc);
        // The next terminal starts; then hc answers its calls with an error.
        const from = world.hc.terminals.length;
        const broken = (address: string) =>
          world.hc.terminals.findIndex((t) => t.address === address) >= from;
        const refused = () =>
          Promise.reject(new HcRpcError("internal", -32603, "registry is broken"));
        const get = world.hc.get.bind(world.hc);
        const read = world.hc.read.bind(world.hc);
        world.hc.get = (address: string) => (broken(address) ? refused() : get(address));
        world.hc.read = ((address: string) =>
          broken(address) ? refused() : read()) as typeof world.hc.read;
        killsFailFrom(from);
      },
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const address = world.hc.terminals.at(-1)?.address ?? "";
    const pass = runsOf("cinematography").at(-1);
    expect(pass?.terminal.address).toBe(address);
    expect(pass?.state).toBe("failed");
    expect(pass?.history.at(-1)?.note).toContain(`after terminal ${address} had started`);
    expect(pass?.left_running).toBe(address);
    expect(latest()["camera_rounds"][0]["still_running"]).toEqual([stillRunning(address)]);
  });

  test("a rewrite whose named runs are all gone, with only a replaced camera left, is not read (Astra 9.4)", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    gagAgent(world, () => {}, passes({ 2: repair }), verdicts(["no", "yes"]));
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    const record = latest();
    const [replaced] = runsOf("cinematography");
    const named = record["runs"] as string[];
    expect(named).not.toContain(replaced?.run_id);
    const project = openProject(world.root);
    const aside = path.join(world.root, "runs-aside");
    fs.mkdirSync(aside);
    for (const id of named)
      fs.renameSync(path.join(project.state, "runs", id), path.join(aside, id));
    // Only what the round replaced is left on record: the first camera and its review.
    const superseded = (record["camera_rounds"][0]["replaced"] as { run_id: string }[]).map(
      (r) => r.run_id,
    );
    expect(superseded).toContain(replaced?.run_id);
    expect(
      listDraftRuns(project, QUICK)
        .filter((r) => r.rewrite_id === record["id"])
        .map((r) => r.run_id)
        .sort(),
    ).toEqual([...superseded].sort());
    const gone = await cli(["video-prompt", "--story", QUICK, "--rewrite", record["id"], "--json"]);
    expect(gone.code).not.toBe(0);
    expect(gone.out + gone.err).toContain("evidence_missing");
    for (const id of named) expect(gone.out + gone.err).toContain(id);
    for (const id of named)
      fs.renameSync(path.join(aside, id), path.join(project.state, "runs", id));
    expect((await cli(["video-prompt", "--story", QUICK, "--rewrite", record["id"]])).code).toBe(0);
  });

  test("a cue timed by its quote, with at null, prints the quote and never 'nulls' (Astra 10.3)", async () => {
    configure();
    withCinematographer();
    gagAgent(
      world,
      () => {},
      (script) => {
        script["scenes"][1]["sound"] = {
          bed: "kitchen hum",
          music: null,
          cues: [{ at: null, on: "Not today", sound: "a dry sniff", serves: "the line" }],
        };
      },
      () => {},
    );
    const result = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(result.exit).toBe(0);
    const text = result.text.join("\n");
    expect(text).toContain(
      'Sound: bed kitchen hum; cues on "Not today" a dry sniff (serves the line)',
    );
    expect(text).not.toContain("nulls");
  });

  test("rounds stop at the person's number, and without camera_rounds nothing runs again", async () => {
    configure();
    withCinematographer();
    setMode({ camera_rounds: 1 });
    gagAgent(
      world,
      () => {},
      () => {},
      verdicts(["no", "partly"]),
    );
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    let record = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    expect(record["camera_rounds"]).toHaveLength(1);
    expect(record["alignment"]["camera"]).toMatchObject({ fit: "partly" });

    setMode({});
    const seen = gagAgent(
      world,
      () => {},
      () => {},
      verdicts(["no"]),
    );
    expect(
      (await cmdRewrite(world.deps, world.root, QUICK, "short-gag", { fresh: true })).exit,
    ).toBe(0);
    record = readStoryOf(world, QUICK).records.at(-1) as Record<string, any>;
    expect(record).not.toHaveProperty("camera_rounds");
    expect(record["alignment"]["camera"]).toMatchObject({ fit: "no" });
    expect(seen.inputs["cinematography"]).not.toContain("camera-review");
  });

  test("the prompt says one request of several shots, warns of a line that cannot fit and a crowded beat, and reports the longest camera text", async () => {
    configure();
    setMode({ label: "any video model", max_camera_chars: 20 });
    const seen = gagAgent(world, (script) => {
      const long = "Not today, toaster, not tomorrow, not on any morning of this whole long week.";
      script["piece"]["dialogue_lock"]["lines"][0]["line"] = long;
      script["scenes"][1]["dialogue"][0]["line"] = long;
      script["scenes"][1]["dialogue"][0]["at_seconds"] = 5;
      script["piece"]["dialogue_lock"]["lines"][0]["at_seconds"] = 9;
      script["scenes"][1]["beats"] = [
        { duration: 3, action: "Pip speaks to the toaster.", camera: "Slow push in" },
        {
          duration: 0.5,
          action: "The lever snaps.",
          camera: "Whip pan to the lever",
          performance: "Pip flinches, then freezes.",
        },
        { duration: 2.5, action: "The toast launches.", camera: "Crash zoom onto Pip" },
      ];
      script["piece"]["continuity"] = {
        space: "The counter runs left to right; the toaster sits screen left of Pip.",
        light: "Window light from the set's right side.",
        hands: null,
      };
      script["scenes"][1]["state"] = {
        start: "Lever up, toast in the slots",
        end: "Toast in the sink",
      };
      script["piece"]["negatives"] = [
        "captions or subtitles of any kind",
        { text: "Mouth movement", except: "when Pip says the locked line." },
      ];
    });
    expect((await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {})).exit).toBe(0);
    expect(seen.prompts["rewrite"]).toContain("piece.continuity names the space");
    expect(seen.prompts["rewrite"]).toContain("stays under 20 characters");
    expect(seen.prompts["rewrite"]).toContain('"except": "<when a beat needs it>"');
    expect(seen.prompts["align"]).toContain("every spoken line can be said in the seconds it has");
    const result = await cli(["video-prompt", "--story", QUICK, "--json"]);
    expect(result.code).toBe(0);
    const data = JSON.parse(result.out) as {
      markdown: string;
      alignment: string;
      feasibility: string[];
      warnings: string[];
      camera_longest: { from: string; characters: number };
      video_prompt: Record<string, unknown>;
    };
    expect(data.markdown.split("\n")[1]).toMatch(/^10 秒，16:9，2 個鏡頭，鏡頭之間硬切。/u);
    expect(data.alignment).toContain(
      "2 shots over 10 seconds, generated together as one video and joined by the cuts and transitions the shots give; not one continuous take.",
    );
    expect(data.markdown).toContain(
      "\n全片一致：The counter runs left to right; the toaster sits screen left of Pip.",
    );
    expect(data.markdown).toContain("Lever up, toast in the slots.");
    expect(data.markdown).toContain("最後，Toast in the sink.");
    expect(data.markdown).toContain(
      "\n不要字幕。不要 Mouth movement（when Pip says the locked line 除外）。",
    );
    expect(data.feasibility).toHaveLength(2);
    expect(data.feasibility[0]).toContain("Pip's line \"Not today, toaster, not tomorrow");
    expect(data.feasibility[0]).toContain("has 1 s from 9 s to the end of its scene");
    expect(data.feasibility[1]).toContain(
      "Beat 1 (counting from 0) of scene scene-2 (7–7.5 s) is shorter than a second",
    );
    // Every warning is on the person's sheet, and none in what the model is given (D-82).
    for (const line of data.feasibility) expect(data.warnings).toContain(line);
    // The sheet speaks to the person, the JSON to the agent (D-84).
    for (const line of data.feasibility) expect(data.alignment).toContain(`- Warning: ${line}`);
    expect(data.alignment).toMatch(/- Warning: The camera text from .* over the 20 you set\./);
    // But for what goes against Kling's format, which is for the agent alone (D-95).
    const format = data.warnings.filter((line) =>
      /Kling's format|a name only a card explains|does not say how|how straight it is played/.test(
        line,
      ),
    );
    expect(format.length).toBeGreaterThan(0);
    for (const line of format) expect(data.alignment).not.toContain(line);
    expect(data.alignment.match(/- Warning: /g)).toHaveLength(data.warnings.length - format.length);
    expect(data.alignment).not.toMatch(/your person|bungo feel|script_types/);
    for (const line of data.warnings) expect(data.markdown).not.toContain(line);
    expect(data.camera_longest.characters).toBeGreaterThan(20);
    expect(data.warnings.some((w) => w.includes("max_camera_chars"))).toBe(true);
    expect(data.video_prompt).toMatchObject({
      feasibility: data.feasibility,
      camera_longest: data.camera_longest,
    });
    expect(readStoryOf(world, QUICK).records.at(-1)).toMatchObject({
      type: "video-prompt",
      feasibility: data.feasibility,
    });
    const text = await cli(["video-prompt", "--story", QUICK, "--dry-run"]);
    expect(text.out).toContain(
      "one generation request of 2 shots, 10 seconds, for any video model.",
    );
    expect(text.out).toContain(`Longest camera text: ${data.camera_longest.characters} characters`);
  });

  test("a misshapen continuity, state or scoped negative is a named problem in the mode", async () => {
    configure();
    gagAgent(world, (script) => {
      script["piece"]["continuity"] = { space: "left to right", weather: "rain" };
      script["scenes"][0]["state"] = { start: 3 };
      script["piece"]["negatives"] = [{ text: "a dog", unless: "never" }];
    });
    const result = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {}).catch(
      (error: unknown) => error,
    );
    const message = result instanceof BungoError ? result.message : JSON.stringify(result);
    expect(message).toContain(
      'piece.continuity has "weather", which it does not take (only space, light, hands)',
    );
    expect(message).toContain("scenes[0].state.start must be text");
    expect(message).toContain('piece.negatives must be a list of text, or of { "text", "except" }');
  });
});

describe("doc comments sit on their own functions (Fable 9.4, Astra 9.5)", () => {
  const source = fs.readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
      "src",
      "host",
      "commands.ts",
    ),
    "utf8",
  );
  /** The doc comments right above a declaration, with nothing but other doc comments between. */
  const docsAbove = (declaration: string): string[] => {
    const at = source.indexOf(`\n${declaration}`);
    expect(at, declaration).toBeGreaterThan(0);
    const docs: string[] = [];
    let end = at;
    for (;;) {
      const before = source.slice(0, end);
      if (!before.endsWith("*/")) break;
      const start = before.lastIndexOf("/**");
      docs.unshift(before.slice(start));
      end = start - 1;
      if (source[end] !== "\n") break;
    }
    return docs;
  };

  test("each named declaration has one doc comment, and it is its own", () => {
    for (const [declaration, says] of [
      ["function rewriteRunOf(", "The run whose script a rewrite holds"],
      ["function readRewriteScript(", "A rewrite's script, read from the host's own evidence"],
      ["type CameraRoundReview", "The reviewer's camera check"],
      ["async function runStep(", "Run one step of a round to a held, verified candidate"],
    ] as const) {
      const docs = docsAbove(declaration);
      expect(docs, declaration).toHaveLength(1);
      expect(docs[0], declaration).toContain(says);
    }
  });
});

describe("narration and lines are shown in the order they are spoken (Astra 11.1, D-78)", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("2", "This one sounds like me.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
  });
  const NARRATION = "The toaster has other plans.";
  /** Scene 2 narrates and speaks; the lock puts Pip's line at 4 s and the narration at 8 s. */
  const mixed = (script: Script): void => {
    script["piece"]["dialogue_lock"] = {
      no_narration: false,
      lines: [
        { speaker: "Pip", line: "Not today, toaster.", at_seconds: 4 },
        { speaker: "Narrator", line: NARRATION, at_seconds: 8 },
      ],
    };
    script["scenes"][1]["voiceover"] = NARRATION;
    // The line has no second of its own: the lock gives it.
    script["scenes"][1]["dialogue"] = [{ speaker: "Pip", line: "Not today, toaster." }];
  };
  const before = (text: string, first: string, second: string): void => {
    expect(text).toContain(first);
    expect(text).toContain(second);
    expect(text.indexOf(first), `${first} before ${second}`).toBeLessThan(text.indexOf(second));
  };

  test("the rewrite, feel --rewrite and accept --rewrite put Pip's line before the narration", async () => {
    configure();
    gagAgent(world, mixed);
    const rewrite = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {});
    expect(rewrite.exit).toBe(0);
    before(rewrite.text.join("\n"), 'Line: Pip: "Not today, toaster."', `Voiceover: ${NARRATION}`);
    const id = String((readStoryOf(world, QUICK).records.at(-1) as Record<string, unknown>)["id"]);
    // The prompt orders them the same way.
    const prompt = await cli(["video-prompt", "--story", QUICK, "--rewrite", id]);
    expect(prompt.code).toBe(0);
    before(prompt.out, 'Pip說："Not today, toaster."', `旁白說："${NARRATION}"`);

    world.human.answers.push("It lands.", "", "y");
    const said = world.human.said.length;
    expect((await cmdFeel(world.deps, world.root, QUICK, { rewrite: id })).exit).toBe(0);
    before(
      world.human.said.slice(said).join("\n"),
      'Line: Pip: "Not today, toaster."',
      `Voiceover: ${NARRATION}`,
    );

    const accept = await cmdAccept(world.deps, world.root, QUICK, {
      rewrite: id,
      relayedFrom: "chat",
      verbatim: "This is the one we make.",
    });
    expect(accept.exit).toBe(0);
    const copy = fs.readFileSync(
      path.join(world.root, "story-roadmap", "stories", QUICK, "accepted", "copy.md"),
      "utf8",
    );
    before(copy, 'Line: Pip: "Not today, toaster."', `Voiceover: ${NARRATION}`);
  });
});

describe("a rewrite whose alignment did not finish shows its lines (Fable 12.1, D-79)", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("2", "This one sounds like me.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
  });

  test("a dialogue-only script with a failed alignment prints its lines in the order they are spoken", async () => {
    configure();
    gagAgent(
      world,
      (script) => {
        // Written in the other order; the lock says "Fine." comes first.
        script["piece"]["dialogue_lock"]["lines"] = [
          { speaker: "Pip", line: "Fine.", at_seconds: 4 },
          { speaker: "Pip", line: "Not today, toaster.", at_seconds: 8 },
        ];
        script["scenes"][1]["dialogue"] = [
          { speaker: "Pip", line: "Not today, toaster." },
          { speaker: "Pip", line: "Fine." },
        ];
      },
      () => {},
      // The reviewer hands in an alignment the host rejects.
      (doc) => {
        delete doc["voice"];
      },
    );
    const failed = await cmdRewrite(world.deps, world.root, QUICK, "short-gag", {}).then(
      () => null,
      (error: unknown) => error,
    );
    expect(failed).toBeInstanceOf(BungoError);
    const progress = world.progress.join("\n");
    expect(progress).toContain("not yet aligned");
    const fine = progress.indexOf('Line: Pip: "Fine."');
    const notToday = progress.indexOf('Line: Pip: "Not today, toaster."');
    expect(fine).toBeGreaterThan(-1);
    expect(notToday).toBeGreaterThan(fine);
    expect(progress).not.toContain("Voiceover:");
  });
});
