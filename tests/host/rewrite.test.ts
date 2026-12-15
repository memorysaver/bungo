import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import { cmdAccept, cmdDraft, cmdRewrite, type CommandResult } from "../../src/host/commands.ts";
import {
  draftAgent,
  makeWorld,
  playDraftStep,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  type World,
} from "../helpers.ts";
import { openProject } from "../../src/host/project.ts";
import { listDraftRuns, loadAnyRun, type DraftRunFile } from "../../src/host/runs.ts";

let world: World;
beforeEach(() => {
  world = makeWorld();
});
afterEach(() => world.cleanup());

async function code(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

const all = (result: CommandResult): string => result.text.join("\n");
const shown = (): string => world.progress.join("\n");

/** Stand in for the agents of the rewrite and align steps: read the packet, write a candidate. */
function rewriteAgent(world: World): void {
  world.hc.onRun = (params, terminal) => {
    const text = fs.readFileSync(path.join(params.cwd, "packet", "work-packet.json"), "utf8");
    const packet = JSON.parse(text) as {
      draft?: { step: string; rewrite?: { style: string; align_to: string | null } };
      output: { dir: string };
      goal: { id: string } | null;
      inputs: { name: string; path: string }[];
    };
    const step = packet.draft?.step;
    if (step === "rewrite" || step === "align") {
      const dir = path.join(params.cwd, ...packet.output.dir.split("/"));
      const baseInput = packet.inputs.find((i) => i.name === "rewrite-base");
      const base = baseInput
        ? (
            JSON.parse(
              fs.readFileSync(path.join(params.cwd, ...baseInput.path.split("/")), "utf8"),
            ) as {
              text: string;
            }
          ).text
        : "";
      const firstLine = base.split("\n")[0] ?? "One habit that keeps a solo product moving.";
      if (step === "rewrite") {
        fs.writeFileSync(
          path.join(dir, "script.json"),
          JSON.stringify(
            {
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
                {
                  id: "scene-2",
                  picture: "The card lifts, and the morning moves",
                  voiceover: "Try it tonight, and see what moves.",
                  timing_seconds: "6",
                  on_screen: null,
                },
              ],
            },
            null,
            2,
          ),
        );
      } else {
        fs.writeFileSync(
          path.join(dir, "alignment.json"),
          JSON.stringify(
            {
              schema: "bungo-alignment/v1",
              goal_ref: packet.goal?.id ?? null,
              voice: {
                fit: "yes",
                notes: "Short sentences, plain words.",
                markers: [
                  {
                    marker: "short declarative sentences",
                    found: firstLine,
                    note: "Opens on a plain statement.",
                  },
                ],
              },
              goal: { fit: "yes", notes: "One topic, one picture." },
              facts: { kept: [], missing: [], invented: [] },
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
            },
            null,
            2,
          ),
        );
      }
      // The result file is the completion signal: the host collects only when it is there.
      fs.writeFileSync(
        path.join(dir, "result.json"),
        JSON.stringify({ outcome: "done", blockers: [] }),
      );
      terminal.status = "done";
      return;
    }
    if (playBrief(params.cwd)) terminal.status = "done";
  };
}

/** The brief step of a rewrite, played by the draft fake. */
function playBrief(cwd: string): boolean {
  // The draft fake writes a brief for the brief step and review.json for
  // anything else; the rewrite steps are intercepted before this runs.
  return playDraftStep(cwd);
}

async function acceptV2(): Promise<void> {
  world.human.answers.push("2", "This one sounds like me.", "y");
  const accepted = await cmdAccept(world.deps, world.root, QUICK, {});
  expect(accepted.exit).toBe(0);
}

describe("rewrite: one command rewrites the accepted copy into a script", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    await acceptV2();
    rewriteAgent(world);
  });

  test("it rewrites from the accepted variant and records the script and its alignment", async () => {
    const result = await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {});
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("Rewrite 1 for story quick-story, style screenplay");
    expect(all(result)).toContain("── Scene scene-1 (8s) ──");
    expect(all(result)).toContain("Voice: yes — Short sentences, plain words.");
    expect(all(result)).toContain("Goal: yes — One topic, one picture.");
    expect(all(result)).toContain("Facts kept: none");
    expect(shown()).toContain("Rewrite 1 for story quick-story");
    expect(shown()).toContain("base:        draft-r1-");

    const story = readStoryOf(world, QUICK);
    expect(story.records.at(-1)).toMatchObject({
      type: "rewrite",
      style: "screenplay",
      align_to: null,
      base: { draft: expect.any(String), variant: "v2" },
      script: { scenes: 2, timing_seconds: "14" },
      alignment: expect.objectContaining({ voice_fit: "yes" }),
    });
    // The rewrite's runs are its own: the brief step is attempt 1 of this
    // rewrite, not a continuation of the draft round's brief step.
    const briefRun = listDraftRuns(openProject(world.root), QUICK).findLast(
      (r) => r.step === "brief" && r.rewrite_id !== undefined,
    );
    expect(briefRun?.attempt).toBe(1);
    expect(briefRun?.rewrite_id).toBe((story.records.at(-1) as { id: string }).id);
  });

  test("the packet names the style and the base, and the prompt says what to rewrite", async () => {
    const dry = await cmdRewrite(world.deps, world.root, QUICK, "storyboard-script", {
      dryRun: true,
    });
    expect(dry.exit).toBe(0);
    const packet = dry.data["packet"] as Record<string, unknown>;
    const draft = packet["draft"] as Record<string, unknown>;
    expect(draft["rewrite"]).toMatchObject({
      style: "storyboard-script",
      align_to: null,
      base: { draft: expect.any(String), variant: "v2" },
    });
    const prompt = dry.data["prompt"] as string;
    expect(prompt).toContain("## Rewrite");
    expect(prompt).toContain("storyboard-script");
    expect(prompt).toContain("No person to align to is named for this rewrite");
    expect(all(dry)).toContain("Dry run: nothing was written and hc was not contacted.");
  });

  test("the assembly shows the agent timeouts in force and where each comes from (D-60)", async () => {
    const dry = await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
      dryRun: true,
      waitTimeout: 3600,
    });
    expect(all(dry)).toContain(
      "  timeouts:    start 3 minutes (built-in default), wait 60 minutes (--wait-timeout for this run)",
    );
    expect((dry.data["assembly"] as Record<string, unknown>)["limits"]).toMatchObject({
      start_seconds: 180,
      wait_seconds: 3600,
    });
  });

  test("align-to with no voice skill leaves the markers unconfirmed, never passed", async () => {
    const result = await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
      alignTo: "shakespeare",
    });
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("aligned to shakespeare");
    expect(all(result)).toContain(
      "1 voice marker(s) rest on no composed voice skill and stay unconfirmed: short declarative sentences",
    );
    expect(result.data["voice_markers_unconfirmed"]).toEqual(["short declarative sentences"]);
    expect(result.data["voice_markers_missing"]).toEqual([]);
    const story = readStoryOf(world, QUICK);
    expect(story.records.at(-1)).toMatchObject({
      type: "rewrite",
      align_to: "shakespeare",
      alignment: expect.objectContaining({
        voice_markers_unconfirmed: ["short declarative sentences"],
      }),
    });
  });

  test("with no acceptance it rewrites the latest round's v1; with --from it rewrites that variant", async () => {
    // A second story in the same project has a round but no acceptance.
    const other = "second-story";
    fs.writeFileSync(
      path.join(world.root, "story-ledger", "stories", `${other}.json`),
      JSON.stringify({
        schema: "bungo-story/v1",
        id: other,
        brand: "demo-channel",
        status: "active",
        revision: 1,
        records: [],
      }),
    );
    fs.writeFileSync(
      path.join(world.root, "story-rules", "layers", "story", `${other}.json`),
      JSON.stringify({
        schema: "bungo-layer/v1",
        layer: "story",
        id: other,
        topic: "One habit that keeps a solo product moving",
        material: [{ path: "notes/quick-story-notes.md", kind: "notes" }],
        modules: { research: false, outline: false, fact_check: false },
      }),
    );
    draftAgent(world);
    await cmdDraft(world.deps, world.root, other, { dryRun: false });
    rewriteAgent(world);
    const result = await cmdRewrite(world.deps, world.root, other, "narration-script", {});
    expect(result.exit).toBe(0);
    const story = readStoryOf(world, other);
    expect(story.records.at(-1)).toMatchObject({
      type: "rewrite",
      base: { draft: expect.any(String), variant: "v1" },
    });
    const from = await cmdRewrite(world.deps, world.root, other, "screenplay", { from: "v2" });
    expect(from.exit).toBe(0);
    expect(readStoryOf(world, other).records.at(-1)).toMatchObject({
      type: "rewrite",
      base: { draft: expect.any(String), variant: "v2" },
    });
    expect(
      await code(() => cmdRewrite(world.deps, world.root, other, "screenplay", { from: "v9" })),
    ).toBe("base_variant_missing/3");
  });

  test("the writer of a rewrite never reviews it: the align run targets the rewrite run", async () => {
    await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {});
    const story = readStoryOf(world, QUICK);
    const record = story.records.at(-1) as { runs: string[] };
    const alignRun = loadAnyRun(openProject(world.root), record.runs[2] as string) as DraftRunFile;
    expect(alignRun.step).toBe("align");
    expect(alignRun.review_targets[0]?.run_id).toBe(record.runs[1]);
  });
});
