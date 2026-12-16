import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { draftState } from "../../src/core/draft.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdAccept,
  cmdDraft,
  cmdFeel,
  cmdRewrite,
  type CommandResult,
} from "../../src/host/commands.ts";
import { loadStory, openProject } from "../../src/host/project.ts";
import { listDraftRuns, loadAnyRun, type DraftRunFile } from "../../src/host/runs.ts";
import {
  draftAgent,
  makeWorld,
  playDraftStep,
  QUICK,
  readStoryOf,
  readVoiceLog,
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
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

const all = (result: CommandResult): string => result.text.join("\n");

/**
 * Stand in for the agents of the rewrite and align steps: read the packet,
 * write a candidate. When the packet hands it a previous script, it starts
 * from that script — one scene, the first two merged, the voiceover kept —
 * the way a rewrite from a rewrite should.
 */
function iteratingAgent(world: World): void {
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
      const readInput = (name: string): unknown => {
        const input = packet.inputs.find((i) => i.name === name);
        return input
          ? JSON.parse(fs.readFileSync(path.join(params.cwd, ...input.path.split("/")), "utf8"))
          : null;
      };
      const base = readInput("rewrite-base") as { text?: string } | null;
      const previous = readInput("previous-script") as {
        scenes?: { voiceover: string }[];
      } | null;
      const firstLine =
        previous?.scenes?.[0]?.voiceover ??
        base?.text?.split("\n")[0] ??
        "One habit that keeps a solo product moving.";
      if (step === "rewrite") {
        const scenes = previous
          ? [
              {
                id: "scene-1",
                picture: "The first two scenes merged into one card",
                voiceover: firstLine,
                timing_seconds: "14",
                on_screen: "One habit",
              },
            ]
          : [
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
            ];
        fs.writeFileSync(
          path.join(dir, "script.json"),
          JSON.stringify(
            { schema: "bungo-script/v1", goal_ref: packet.goal?.id ?? null, scenes },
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
                markers: [{ marker: "short declarative sentences", found: firstLine, note: "" }],
              },
              goal: { fit: "yes", notes: "One topic, one picture." },
              facts: { kept: [], missing: [], invented: [] },
              visuals: { mismatches: [] },
              left_out: [],
              fluency: {
                fit: "yes",
                notes: "Reads aloud in order.",
                breaks: [],
                transitions: previous
                  ? [
                      { from: null, to: "scene-1", holds: "yes", note: "Carries." },
                      { from: "scene-1", to: null, holds: "yes", note: "Carries." },
                    ]
                  : [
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
      fs.writeFileSync(
        path.join(dir, "result.json"),
        JSON.stringify({ outcome: "done", blockers: [] }),
      );
      terminal.status = "done";
      return;
    }
    if (playDraftStep(params.cwd)) terminal.status = "done";
  };
}

async function acceptV2(): Promise<void> {
  world.human.answers.push("2", "This one sounds like me.", "y");
  const accepted = await cmdAccept(world.deps, world.root, QUICK, {});
  expect(accepted.exit).toBe(0);
}

async function firstRewrite(): Promise<string> {
  await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {});
  const story = readStoryOf(world, QUICK);
  const record = story.records.at(-1) as { id: string; type: string };
  expect(record.type).toBe("rewrite");
  return record.id;
}

describe("rewrite iteration: a reaction to a rewrite, and the next rewrite from it", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    await acceptV2();
    iteratingAgent(world);
  });

  test("feel --rewrite records the person's reaction to a rewrite, relayed verbatim", async () => {
    const id = await firstRewrite();
    const result = await cmdFeel(world.deps, world.root, QUICK, {
      rewrite: id,
      relayedFrom: "chat",
      verbatim: "merge the first two scenes",
    });
    expect(result.exit).toBe(0);
    expect(all(result)).toContain(`the person's reaction to rewrite ${id}`);
    expect(all(result)).toContain("merge the first two scenes");
    expect(all(result)).toContain(`--from-rewrite ${id}`);
    const story = readStoryOf(world, QUICK);
    expect(story.records.at(-1)).toMatchObject({
      type: "reaction",
      rewrite: id,
      words: "merge the first two scenes",
      source: expect.objectContaining({ kind: "relayed" }),
    });
    expect(readVoiceLog(world).map((e) => e["words"])).toContain("merge the first two scenes");
    // D-59: the person's words on a rewrite are offered for convergence; the rewrite itself offers nothing.
    expect(all(result)).toContain("Principle convergence pending");
    // The draft loop does not move: the piece is still accepted.
    expect(draftState(loadStory(openProject(world.root), QUICK), 3).next).toBe("accepted");
  });

  test("feel --rewrite refuses an unknown rewrite, and entry flags with it", async () => {
    expect(
      await code(() =>
        cmdFeel(world.deps, world.root, QUICK, {
          rewrite: "rewrite-r9-z",
          relayedFrom: "chat",
          verbatim: "merge the scenes",
        }),
      ),
    ).toBe("rewrite_missing/3");
    const id = await firstRewrite();
    expect(
      await code(() =>
        cmdFeel(world.deps, world.root, QUICK, {
          rewrite: id,
          relayedFrom: "chat",
          verbatim: "merge the scenes",
          keepText: ["an entry's text"],
        }),
      ),
    ).toBe("rewrite_feel_takes_words/2");
  });

  test("rewrite --from-rewrite refuses with no open reaction, and with --from together", async () => {
    const id = await firstRewrite();
    expect(
      await code(() =>
        cmdRewrite(world.deps, world.root, QUICK, "screenplay", { fromRewrite: id }),
      ),
    ).toBe("no_rewrite_reaction/3");
    expect(
      await code(() =>
        cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
          from: "v2",
          fromRewrite: id,
        }),
      ),
    ).toBe("conflicting_base/2");
  });

  test("dry-run from a rewrite carries the reaction and the previous script", async () => {
    const id = await firstRewrite();
    await cmdFeel(world.deps, world.root, QUICK, {
      rewrite: id,
      relayedFrom: "chat",
      verbatim: "merge the first two scenes",
    });
    const dry = await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
      fromRewrite: id,
      dryRun: true,
    });
    expect(dry.exit).toBe(0);
    const packet = dry.data["packet"] as Record<string, unknown>;
    const draft = packet["draft"] as Record<string, unknown>;
    expect(draft["rewrite"]).toMatchObject({
      style: "screenplay",
      from_rewrite: id,
      previous_script: "previous-script",
    });
    const inputs = packet["inputs"] as { name: string }[];
    expect(inputs.map((i) => i.name)).toContain("reaction");
    expect(inputs.map((i) => i.name)).toContain("previous-script");
    expect(inputs.map((i) => i.name)).toContain("previous/rewrite/script.json");
    const prompt = dry.data["prompt"] as string;
    expect(prompt).toContain("previous script");
    expect(prompt).toContain("merge the first two scenes");
    expect(all(dry)).toContain(`base:        rewrite ${id} (2 scenes)`);
    expect(all(dry)).toContain('you said:    "merge the first two scenes"');
  });

  test("the second rewrite starts from the first script and keeps its voiceover", async () => {
    const first = await firstRewrite();
    await cmdFeel(world.deps, world.root, QUICK, {
      rewrite: first,
      relayedFrom: "chat",
      verbatim: "merge the first two scenes",
    });
    const result = await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
      fromRewrite: first,
    });
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("The first two scenes merged into one card");
    // D-59: a rewrite adds none of the person's words, so it offers no convergence.
    expect(all(result)).not.toContain("Principle convergence");
    const story = readStoryOf(world, QUICK);
    expect(story.records.at(-1)).toMatchObject({
      type: "rewrite",
      style: "screenplay",
      base: { draft: expect.any(String), variant: "v2", rewrite: first },
      script: { scenes: 1, timing_seconds: "14" },
    });
    // The voiceover is the first scene's voiceover of the first rewrite, kept.
    const firstScript = JSON.parse(
      fs.readFileSync(
        path.join(
          world.root,
          "story-roadmap",
          "stories",
          QUICK,
          "evidence",
          "runs",
          (
            listDraftRuns(openProject(world.root), QUICK).find(
              (r: DraftRunFile) => r.step === "rewrite" && r.rewrite_id === first,
            ) as DraftRunFile
          ).run_id,
          "candidate",
          "script.json",
        ),
        "utf8",
      ),
    ) as { scenes: { voiceover: string }[] };
    expect(all(result)).toContain(firstScript.scenes[0]?.voiceover ?? "");
    // The align run targets the second rewrite's own run, never the first.
    const record = story.records.at(-1) as { runs: string[] };
    const alignRun = loadAnyRun(openProject(world.root), record.runs[2] as string) as DraftRunFile;
    expect(alignRun.step).toBe("align");
    expect(alignRun.review_targets[0]?.run_id).toBe(record.runs[1]);
  });
});

describe("a rewrite from a rewrite whose filed evidence changed (Astra 10.1)", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("2", "This one sounds like me.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
    iteratingAgent(world);
  });

  test("the previous script and the previous rewrite's files both come from the verified copy", async () => {
    await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {});
    const first = (readStoryOf(world, QUICK).records.at(-1) as { id: string }).id;
    const run = listDraftRuns(openProject(world.root), QUICK).find(
      (r: DraftRunFile) => r.step === "rewrite" && r.rewrite_id === first,
    ) as DraftRunFile;
    const filed = path.join(
      world.root,
      ...`story-roadmap/stories/${QUICK}/evidence/runs/${run.run_id}/candidate/script.json`.split(
        "/",
      ),
    );
    const verified = fs.readFileSync(filed, "utf8");
    // The filed copy is altered after the fact; the host's frozen copy still matches its digest.
    fs.writeFileSync(filed, verified.replace(/"voiceover": "[^"]*"/, '"voiceover": "ALTERED"'));
    expect(fs.readFileSync(filed, "utf8")).toContain("ALTERED");
    await cmdFeel(world.deps, world.root, QUICK, {
      rewrite: first,
      relayedFrom: "chat",
      verbatim: "merge the first two scenes",
    });
    const handed: Record<string, string> = {};
    const agent = world.hc.onRun;
    world.hc.onRun = (params, terminal) => {
      const packet = JSON.parse(
        fs.readFileSync(path.join(params.cwd, "packet", "work-packet.json"), "utf8"),
      ) as { draft?: { step: string }; inputs: { name: string; path: string }[] };
      if (packet.draft?.step === "rewrite")
        for (const input of packet.inputs)
          if (input.name === "previous-script" || input.name.startsWith("previous/rewrite/"))
            handed[input.name] = fs.readFileSync(
              path.join(params.cwd, ...input.path.split("/")),
              "utf8",
            );
      agent?.(params, terminal);
    };
    const result = await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
      fromRewrite: first,
    });
    expect(result.exit).toBe(0);
    expect(Object.keys(handed)).toContain("previous/rewrite/script.json");
    for (const [name, text] of Object.entries(handed)) expect(text, name).not.toContain("ALTERED");
    expect(JSON.parse(handed["previous/rewrite/script.json"] ?? "{}")).toEqual(
      JSON.parse(verified),
    );
  });
});
