import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdAccept,
  cmdDraft,
  cmdFeel,
  cmdRewrite,
  cmdSeries,
  type RewriteOptions,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { listDraftRuns, type DraftRunFile } from "../../src/host/runs.ts";
import {
  draftAgent,
  editLayer,
  makeWorld,
  QUICK,
  readStoryOf,
  readVoiceLog,
  recordSetupGoal,
  scriptAgent,
  type World,
} from "../helpers.ts";

/** What a stand-in reviewer hands in on its nth attempt; the rest is scriptAgent's. */
type Spoil = (doc: Record<string, any>) => void;

let world: World;
/** The steps dispatched, in order. */
let steps: string[];
/** The prompt of every dispatched step, in order. */
let prompts: { step: string; text: string }[];

beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
  draftAgent(world);
  await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
  world.human.answers.push("2", "This one sounds like me.", "y");
  await cmdAccept(world.deps, world.root, QUICK, {});
  play([]);
});
afterEach(() => world.cleanup());

/** Play every step as scriptAgent does, and spoil the first reviews in turn. */
function play(spoils: Spoil[], file = "alignment.json", on = "align"): void {
  steps = [];
  prompts = [];
  scriptAgent(world);
  const agent = world.hc.onRun;
  world.hc.onRun = (params, terminal) => {
    agent?.(params, terminal);
    const packet = JSON.parse(
      fs.readFileSync(path.join(params.cwd, "packet", "work-packet.json"), "utf8"),
    ) as { draft?: { step: string }; output: { dir: string } };
    const step = packet.draft?.step ?? "";
    steps.push(step);
    prompts.push({
      step,
      text: fs.readFileSync(path.join(params.cwd, "packet", "prompt.md"), "utf8"),
    });
    const spoil = step === on ? spoils.shift() : undefined;
    if (spoil === undefined) return;
    const target = path.join(params.cwd, ...packet.output.dir.split("/"), file);
    const doc = JSON.parse(fs.readFileSync(target, "utf8")) as Record<string, any>;
    spoil(doc);
    fs.writeFileSync(target, JSON.stringify(doc));
  };
}

/** The review of 0.24.2's loop: no verdict for the last scene into the ending. */
const noEnding: Spoil = (doc) => {
  doc["fluency"].transitions.pop();
};

const rewrite = (options: RewriteOptions = {}, style = "screenplay") =>
  cmdRewrite(world.deps, world.root, QUICK, style, options);

async function refused(fn: () => Promise<unknown>): Promise<BungoError> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  throw new Error("nothing was refused");
}

const runs = (): DraftRunFile[] => listDraftRuns(openProject(world.root), QUICK);
const ids = (): string[] => [...new Set(runs().flatMap((r) => r.rewrite_id ?? []))];
const filed = (type: string): Record<string, any>[] =>
  readStoryOf(world, QUICK).records.filter((r) => r["type"] === type);

describe("a rewrite whose review was rejected is gone on with (D-104, #85)", () => {
  test("the same command keeps the rewrite id, reuses the held steps and tells the reviewer why", async () => {
    play([noEnding, noEnding]);
    const first = await refused(() => rewrite());
    expect(first.code).toBe("draft_step_rejected");
    // What was rejected can be read: the message says where it is.
    const kept = /still there to read: (.+)$/m.exec(first.message)?.[1] ?? "";
    expect(fs.existsSync(path.join(kept, "alignment.json"))).toBe(true);
    expect(steps).toEqual(["brief", "rewrite", "align"]);
    await refused(() => rewrite());
    const done = await rewrite();
    expect(done.exit).toBe(0);
    // One rewrite, one brief, one script; only the review ran again.
    expect(steps).toEqual(["brief", "rewrite", "align", "align", "align"]);
    expect(ids()).toHaveLength(1);
    const [record] = filed("rewrite");
    expect(filed("rewrite")).toHaveLength(1);
    expect(record?.["id"]).toBe(ids()[0]);
    const aligned = runs().filter((r) => r.step === "align");
    expect(aligned.map((r) => [r.attempt, r.state])).toEqual([
      [1, "invalid"],
      [2, "invalid"],
      [3, "adopted"],
    ]);
    expect(record?.["runs"]).toContain(aligned[2]?.run_id);
    expect(record?.["runs"]).toHaveLength(3);
    expect(prompts[2]?.text).not.toContain("An earlier attempt was rejected");
    for (const n of [3, 4]) {
      expect(prompts[n]?.text).toContain("## An earlier attempt was rejected");
      expect(prompts[n]?.text).toContain(
        "alignment fluency.transitions has no verdict for scene-2 -> ending",
      );
    }
    expect(world.progress.join("\n")).toContain("using the result already collected");
  });

  test("once it is on record, the same command waits for the person's words; --fresh writes a new one without them (D-108)", async () => {
    await rewrite();
    const error = await refused(() => rewrite());
    expect(error.code).toBe("rewrite_waiting_for_reaction");
    const first = String(filed("rewrite")[0]?.["id"]);
    expect(error.message).toContain(`bungo feel --story ${QUICK} --rewrite ${first}`);
    expect(error.message).toContain(`--style screenplay --from-rewrite ${first}`);
    expect(steps).toEqual(["brief", "rewrite", "align"]);
    await rewrite({ fresh: true });
    expect(steps).toEqual(["brief", "rewrite", "align", "brief", "rewrite", "align"]);
    expect(filed("rewrite").map((r) => String(r["id"]).slice(0, 11))).toEqual([
      "rewrite-r1-",
      "rewrite-r2-",
    ]);
  });

  test("--fresh starts another one, says what is left behind, and is what is gone on with after", async () => {
    play([noEnding, noEnding]);
    await refused(() => rewrite());
    const [left] = ids();
    world.progress.length = 0;
    await refused(() => rewrite({ fresh: true }));
    expect(steps).toEqual(["brief", "rewrite", "align", "brief", "rewrite", "align"]);
    expect(world.progress.join("\n")).toContain(
      `--fresh was given, so the unfinished ${left} is left as it is and none of what it holds (brief, rewrite) is used.`,
    );
    const fresh = ids().find((id) => id !== left);
    await rewrite();
    expect(steps.slice(6)).toEqual(["align"]);
    expect(filed("rewrite").map((r) => r["id"])).toEqual([fresh]);
  });

  test("another request is another rewrite: the style, the person, the base", async () => {
    play([noEnding, noEnding, noEnding, noEnding]);
    await refused(() => rewrite());
    await refused(() => rewrite({}, "narration-script"));
    await refused(() => rewrite({ alignTo: "Ming" }));
    await refused(() => rewrite({ from: "v1" }));
    expect(ids()).toHaveLength(4);
    expect(steps.filter((s) => s === "brief")).toHaveLength(4);
    expect(steps.filter((s) => s === "rewrite")).toHaveLength(4);
    // Each is found again by its own request.
    await rewrite({}, "narration-script");
    expect(steps.slice(12)).toEqual(["align"]);
    expect(filed("rewrite")[0]).toMatchObject({ style: "narration-script" });
  });

  test("what a step is given decides: a changed topic runs its steps again, under the same id", async () => {
    play([noEnding]);
    await refused(() => rewrite());
    editLayer(world, `story/${QUICK}.json`, (layer) => {
      layer["topic"] = "Another habit that keeps a solo product moving";
    });
    await rewrite();
    expect(steps).toEqual(["brief", "rewrite", "align", "brief", "rewrite", "align"]);
    expect(ids()).toHaveLength(1);
    // What was rejected was about other inputs, so it is not told.
    expect(prompts[5]?.text).not.toContain("An earlier attempt was rejected");
    // The script that is read back is the one the review passed.
    const again = runs().filter((r) => r.step === "rewrite");
    const record = filed("rewrite")[0];
    expect(record?.["runs"]).toContain(again[1]?.run_id);
    expect(record?.["runs"]).not.toContain(again[0]?.run_id);
    await cmdFeel(world.deps, world.root, QUICK, {
      rewrite: String(record?.["id"]),
      relayedFrom: "chat",
      verbatim: "Cut the second scene.",
    });
    const heard = readVoiceLog(world).at(-1) as { origin: { run_id: string } };
    expect(heard.origin.run_id).toBe(again[1]?.run_id ?? "");
  });

  test("a rewrite from a rewrite: the hint is the whole command, and running it finishes the rewrite", async () => {
    await rewrite({ alignTo: "Ming" });
    const base = String(filed("rewrite")[0]?.["id"]);
    await cmdFeel(world.deps, world.root, QUICK, {
      rewrite: base,
      relayedFrom: "chat",
      verbatim: "Merge the first two scenes.",
    });
    play([noEnding]);
    const error = await refused(() => rewrite({ fromRewrite: base, alignTo: "Ming" }));
    expect(error.message).toContain(
      `Run \`bungo rewrite --story ${QUICK} --style screenplay --from-rewrite ${base} --align-to Ming\` again for another attempt; steps that are already done are kept; with --fresh a new rewrite is started and none of them is used.`,
    );
    await rewrite({ fromRewrite: base, alignTo: "Ming" });
    expect(steps).toEqual(["brief", "rewrite", "align", "align"]);
    expect(filed("rewrite")).toHaveLength(2);
    // Written and not heard: the same request waits for the person's words (D-108).
    const waits = await refused(() => rewrite({ fromRewrite: base, alignTo: "Ming" }));
    expect(waits.code).toBe("rewrite_waiting_for_reaction");
    // A new reaction is a new request.
    play([noEnding]);
    await refused(() => rewrite({ fromRewrite: base, alignTo: "Ming", fresh: true }));
    await cmdFeel(world.deps, world.root, QUICK, {
      rewrite: base,
      relayedFrom: "chat",
      verbatim: "And end on the oven.",
    });
    await rewrite({ fromRewrite: base, alignTo: "Ming" });
    expect(steps).toEqual(["brief", "rewrite", "align", "brief", "rewrite", "align"]);
  });

  test("a review that ran past the wait is waited for again, not started again", async () => {
    const agent = world.hc.onRun;
    let finish = (): void => {};
    world.hc.onRun = (params, terminal) => {
      const prompt = fs.readFileSync(path.join(params.cwd, "packet", "work-packet.json"), "utf8");
      const step = (JSON.parse(prompt) as { draft?: { step: string } }).draft?.step;
      if (step === "align") {
        terminal.status = "working";
        finish = () => agent?.(params, terminal);
      } else agent?.(params, terminal);
    };
    const error = await refused(() => rewrite({ waitTimeout: 5 }));
    expect(error.code).toBe("still_working");
    finish();
    await rewrite();
    expect(runs().filter((r) => r.rewrite_id !== undefined)).toHaveLength(3);
    expect(filed("rewrite")).toHaveLength(1);
    expect(world.progress.join("\n")).toContain("align: picking up run");
  });

  test("a dry run says which one it would go on with, and changes nothing", async () => {
    play([noEnding]);
    await refused(() => rewrite());
    const [id] = ids();
    const dry = await rewrite({ dryRun: true });
    const assembly = (dry.data as { assembly: Record<string, unknown> }).assembly;
    expect(assembly["unfinished"]).toEqual({
      id,
      held: ["brief", "rewrite"],
      terminals: [],
      resumed: true,
    });
    expect(dry.text.join("\n")).toContain(
      `goes on with: ${id}, not finished; it holds brief, rewrite.`,
    );
    expect(ids()).toEqual([id]);
    expect(steps).toHaveLength(3);
  });

  test("runs of an earlier bungo, which say nothing of their request, are left alone", async () => {
    play([noEnding]);
    await refused(() => rewrite());
    const project = openProject(world.root);
    for (const run of listDraftRuns(project, QUICK)) {
      const file = path.join(world.root, ".bungo", "runs", run.run_id, "state.json");
      const state = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
      delete state["request_sha256"];
      fs.writeFileSync(file, JSON.stringify(state));
    }
    await rewrite();
    expect(steps).toEqual(["brief", "rewrite", "align", "brief", "rewrite", "align"]);
  });
});

describe("a bible whose review was rejected is gone on with (D-104)", () => {
  const badReview: Spoil = (doc) => {
    doc["fit"] = "maybe";
  };
  const draft = (options: { fresh?: boolean } = {}) =>
    cmdSeries(world.deps, world.root, QUICK, "draft", options);

  test("the same command keeps the series id and the bible; --fresh drafts another", async () => {
    play([badReview, badReview], "series-review.json", "series-review");
    await refused(() => draft());
    await refused(() => draft());
    expect(steps).toEqual(["brief", "series", "series-review", "series-review"]);
    await draft({ fresh: true });
    expect(steps.slice(4)).toEqual(["brief", "series", "series-review"]);
    const seriesIds = [...new Set(runs().flatMap((r) => r.series_id ?? []))];
    expect(seriesIds).toHaveLength(2);
    const [record] = filed("series");
    expect(record?.["id"]).toBe(seriesIds[1]);
    // The bible is read from the run its record names.
    const shown = await cmdSeries(world.deps, world.root, QUICK, "show", {});
    expect(shown.exit).toBe(0);
  });

  test("--fresh is only for draft", async () => {
    const error = await refused(() =>
      cmdSeries(world.deps, world.root, QUICK, "show", { fresh: true }),
    );
    expect(error.code).toBe("fresh_is_for_draft");
  });
});
