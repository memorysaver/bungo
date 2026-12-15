import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdAccept,
  cmdDraft,
  cmdNext,
  cmdRewrite,
  cmdVideoPrompt,
} from "../../src/host/commands.ts";
import { RUN_ENV } from "../../src/host/human.ts";
import { REFERENCES } from "../../src/skill/index.ts";
import {
  BARE_RESULT,
  draftAgent,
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
  motivation: "the stillness is the joke",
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
  prompts: Record<string, string>;
}

/** Stand in for the writer and the reviewer of a single-shot rewrite. */
function gagAgent(
  world: World,
  change: (script: Script) => void = () => {},
  cinematography: (script: Script) => void = () => {},
): Seen {
  const seen: Seen = { inputs: {}, prompts: {} };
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
    if (step !== "rewrite" && step !== "align" && step !== "cinematography") {
      if (playDraftStep(params.cwd)) terminal.status = "done";
      return;
    }
    seen.inputs[step] = packet.inputs.map((i) => i.name);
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
      fs.writeFileSync(path.join(dir, "script.json"), JSON.stringify(script, null, 2));
    } else {
      fs.writeFileSync(
        path.join(dir, "alignment.json"),
        JSON.stringify({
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
        }),
      );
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

  test("the writer and reviewer get the craft references, and bungo video-prompt files one prompt in eight sections", async () => {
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
    expect(seen.prompts["rewrite"]).toContain("`pip` (Pip, a small grey cat)");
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
    const headings = result.out.split("\n").filter((l) => /^## \d\. /.test(l));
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
    expect(result.out).toContain("For: any video model");
    // The brand's anchor and the series' card, word for word.
    expect(result.out).toContain("- Flat colour, thick ink outlines, a cream palette.");
    expect(result.out).toContain(
      "- Pip, a small grey cat (character): round, short-legged, one white sock on the left forepaw",
    );
    expect(result.out).toContain('  - 5 s · Pip: "Not today, toaster."');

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
    expect(md.startsWith("# Single-shot video, 10 seconds\n")).toBe(true);
    const json = JSON.parse(fs.readFileSync(path.join(dir, "video-prompt.json"), "utf8"));
    expect(json.schema).toBe("bungo-video-prompt/v1");
    expect(json.sections).toHaveLength(8);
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
    // No label on the style: no "For:" line.
    expect(prompt.out).not.toContain("For:");
    expect(prompt.out).toContain("- 0–4 s · scene-1: wide; locked off — the stillness is the joke");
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
    expect(data["markdown"]).toContain("## 8. Punchline");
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
      "Subtitles, captions",
      "Watermarks, logos",
      "Extra or missing limbs, fingers",
      "Faces that morph",
      "Sliding feet",
      "Style drift between shots",
    ])
      expect(negatives).toContain(phrase);
  });
});
