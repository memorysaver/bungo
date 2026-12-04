/**
 * The host binds what a worker hands in to the attempt it dispatched. No
 * agent is asked to copy an id, a digest, a nonce or a schema name, and a
 * slip in copying one (a real run once lost five digits of the package
 * digest) no longer fails a step. What the old echoes protected against is
 * still refused: a result from another package, another run or an earlier
 * attempt, a candidate dir that is not the one the host made, a packet that
 * is not the one it dispatched.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import { RESULT_DONE } from "../../src/core/packet.ts";
import { cmdApprove, cmdDraft, cmdFeel, type CommandResult } from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { type AnyRun, listDraftRuns, listFeelRuns } from "../../src/host/runs.ts";
import {
  draftAgent,
  type DraftScript,
  editLayer,
  editShared,
  fetchAll,
  makeWorld,
  playDraftStep,
  promptOf,
  QUICK,
  recordSetupGoal,
  routeExtractor,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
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

const draft = (): Promise<CommandResult> =>
  cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
const draftRuns = () => listDraftRuns(openProject(world.root), QUICK);
const feelRuns = () => listFeelRuns(openProject(world.root), QUICK);
const runOf = (step: string) => draftRuns().findLast((r) => r.step === step);
const candidateOf = (run: AnyRun): string =>
  path.join(run.run_dir, ...run.candidate_dir.split("/"));

/** In the sample's notes, word for word. */
const NOTES = "quick-story-notes.md";
const IN_NOTES = "starting is the expensive part, and the line makes starting cheap.";
/** One claim the notes explain and one they only name, so the fill step and the re-check run. */
const CLAIMS = [
  {
    id: "c1",
    claim: "Starting is what costs, not the work",
    who: null,
    status: "explained",
    material: NOTES,
    quote: IN_NOTES,
    looked_in: [NOTES],
  },
  {
    id: "c2",
    claim: "Shutdown ritual",
    who: "a productivity author",
    status: "gap",
    missing: "The notes never say what the ritual is or show anyone doing it.",
    get: "The post where the ritual is described, with its example.",
    looked_in: [NOTES],
  },
];

/** Every step a round can have, switched on for the quick story, and the extractor of `bungo feel` routed. */
function everyStep(): void {
  editLayer(world, "story/quick-story.json", (layer) => {
    layer["modules"] = {
      ...(layer["modules"] as Record<string, boolean>),
      research: true,
      outline: true,
      fact_check: true,
      fill: true,
    };
  });
  editShared(world, (layer) => {
    layer["fill"] = { max_attempts: 2, max_gaps: 3 };
  });
  routeExtractor(world);
}

const EVERY_STEP = [
  "brief",
  "fill",
  "recheck",
  "research",
  "outline",
  "write",
  "fact-check",
  "review",
];

/** Play one round and a reaction to it, with the fake agent repeating what `echo` says. */
async function roundAndReaction(echo: DraftScript["echo"]): Promise<string[]> {
  everyStep();
  const script = draftAgent(world, { played: [], claims: CLAIMS, fetch: fetchAll, echo });
  expect((await draft()).exit).toBe(3);
  await cmdApprove(world.deps, world.root, QUICK, "draft-outline-approved", {
    run: runOf("outline")?.run_id,
    relayedFrom: "test conversation",
    verbatim: "Write this outline.",
  });
  const written = await draft();
  expect(written.exit).toBe(0);
  const said = await cmdFeel(world.deps, world.root, QUICK, {
    relayedFrom: "chat, 2026-12-04",
    verbatim: "v2 is closer to what I meant.",
  });
  expect(said.exit).toBe(0);
  return script.played ?? [];
}

describe("no agent copies an id the host knows", () => {
  test("every step of a round, and the extractor, pass with a result that repeats nothing", async () => {
    const played = await roundAndReaction("none");
    expect([...played].sort()).toEqual([...EVERY_STEP, "extract"].sort());
    for (const run of [...draftRuns(), ...feelRuns()]) {
      expect(run.state === "held" || run.state === "adopted", `${run.run_id}: ${run.state}`).toBe(
        true,
      );
      const result = JSON.parse(
        fs.readFileSync(path.join(candidateOf(run), "result.json"), "utf8"),
      );
      expect(result).toEqual({ outcome: "done", blockers: [] });
    }
  });

  test("replay of a real failure: digests cut to 59 characters are a slip, not a reason to fail a step", async () => {
    const played = await roundAndReaction("slip");
    expect([...played].sort()).toEqual([...EVERY_STEP, "extract"].sort());
    for (const run of [...draftRuns(), ...feelRuns()]) {
      expect(run.state === "held" || run.state === "adopted", `${run.run_id}: ${run.state}`).toBe(
        true,
      );
      const result = JSON.parse(
        fs.readFileSync(path.join(candidateOf(run), "result.json"), "utf8"),
      ) as { package_sha256: string };
      expect(result.package_sha256).toHaveLength(59);
      expect(run.package_sha256.startsWith(result.package_sha256)).toBe(false);
      // The host noted what it ignored, and why.
      expect(run.warnings.join("\n")).toContain("package_sha256");
      expect(run.warnings.join("\n")).toContain("slip in copying");
    }
  });

  test("an older agent that repeats every value exactly is still accepted", async () => {
    const played = await roundAndReaction("exact");
    expect([...played].sort()).toEqual([...EVERY_STEP, "extract"].sort());
    for (const run of [...draftRuns(), ...feelRuns()])
      expect(run.state === "held" || run.state === "adopted").toBe(true);
  });

  test("no prompt asks for a run id, an attempt, a nonce, a digest, a goal id or a schema name", async () => {
    await roundAndReaction("none");
    const runs = [...draftRuns(), ...feelRuns()];
    expect(runs.length).toBe(EVERY_STEP.length + 1);
    for (const run of runs) {
      const prompt = promptOf(world, run.run_id);
      const where = `${run.run_id} prompt`;
      expect(prompt.match(/[0-9a-f]{64}/g), where).toBeNull();
      expect(prompt, where).not.toContain(run.nonce);
      expect(prompt, where).not.toContain(run.package_sha256);
      for (const word of [
        "package_sha256",
        '"nonce"',
        "run_id",
        "goal_ref",
        "attempt_id",
        "tree_sha256",
        '"schema"',
        "bungo-worker-result",
        "Copy these three values",
      ])
        expect(prompt, `${where}: ${word}`).not.toContain(word);
      expect(prompt, where).toContain(RESULT_DONE);
      expect(prompt, where).toContain("Write no run id, attempt, nonce or digest into any file");
    }
    // The reviewers are told what they review, and that the host binds their notes to it.
    expect(promptOf(world, runOf("review")?.run_id as string)).toContain(
      "The host binds your review to exactly the files it gave you",
    );
  });
});

/** Let the fake agent answer, then change what it left in its run dir before the host collects. */
function tamper(step: string, change: (candidate: string, cwd: string) => void): DraftScript {
  const script: DraftScript = { played: [] };
  world.hc.onRun = (params, terminal) => {
    if (!playDraftStep(params.cwd, script)) return;
    if (script.played?.at(-1) === step) {
      const packet = JSON.parse(
        fs.readFileSync(path.join(params.cwd, "packet", "work-packet.json"), "utf8"),
      ) as { output: { dir: string } };
      change(path.join(params.cwd, ...packet.output.dir.split("/")), params.cwd);
    }
    terminal.status = "done";
  };
  return script;
}

function rewriteResult(candidate: string, fields: Record<string, unknown>): void {
  const file = path.join(candidate, "result.json");
  const result = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  fs.writeFileSync(file, JSON.stringify({ ...result, ...fields }));
}

describe("what the old echoes protected against is still refused, by the host", () => {
  test("a result that names another package is refused", async () => {
    tamper("brief", (candidate) => rewriteResult(candidate, { package_sha256: "f".repeat(64) }));
    expect(await code(draft)).toBe("draft_step_rejected/1");
    expect(runOf("brief")?.state).toBe("invalid");
    expect(runOf("brief")?.problems?.join("\n")).toContain("the file belongs to another package");
  });

  test("a result that names another run, or an earlier attempt, is refused", async () => {
    tamper("brief", (candidate) =>
      rewriteResult(candidate, { run_id: "20260101-draft-brief-0f0f0f0f" }),
    );
    expect(await code(draft)).toBe("draft_step_rejected/1");
    expect(runOf("brief")?.problems?.join("\n")).toContain("the file belongs to another run");

    tamper("brief", (candidate) => rewriteResult(candidate, { attempt: 1 }));
    expect(await code(draft)).toBe("draft_step_rejected/1");
    expect(runOf("brief")?.attempt).toBe(2);
    expect(runOf("brief")?.problems?.join("\n")).toContain("the file belongs to another attempt");
  });

  test("files carried over from an earlier attempt's candidate dir are refused", async () => {
    // The first attempt hands in a result as an older prompt asked for it, and is rejected.
    const first: DraftScript = { played: [], echo: "exact", badReview: true };
    draftAgent(world, first);
    expect(await code(draft)).toBe("draft_step_rejected/1");
    const earlier = runOf("review") as AnyRun;
    expect(earlier.state).toBe("invalid");
    // The next attempt copies that result instead of writing its own.
    tamper("review", (candidate) =>
      fs.copyFileSync(
        path.join(candidateOf(earlier), "result.json"),
        path.join(candidate, "result.json"),
      ),
    );
    expect(await code(draft)).toBe("draft_step_rejected/1");
    const again = runOf("review") as AnyRun;
    expect(again.run_id).not.toBe(earlier.run_id);
    expect(again.problems?.join("\n")).toContain("the file belongs to another run");
  });

  test("a candidate dir that is not the one the host made for the attempt is refused", async () => {
    tamper("brief", (candidate) => {
      const moved = `${candidate}-moved`;
      fs.renameSync(candidate, moved);
      fs.mkdirSync(candidate);
      for (const name of fs.readdirSync(moved))
        fs.copyFileSync(path.join(moved, name), path.join(candidate, name));
      fs.rmSync(moved, { recursive: true });
    });
    expect(await code(draft)).toBe("draft_step_rejected/1");
    expect(runOf("brief")?.problems?.join("\n")).toContain(
      "the candidate dir is not the one the host made for this attempt",
    );
  });

  test("a packet in the run dir that is not the one the host dispatched is refused", async () => {
    tamper("brief", (_candidate, cwd) => {
      const file = path.join(cwd, "packet", "work-packet.json");
      const packet = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
      fs.writeFileSync(file, JSON.stringify({ ...packet, task: "Something else." }));
    });
    expect(await code(draft)).toBe("draft_step_rejected/1");
    expect(runOf("brief")?.problems?.join("\n")).toContain(
      "the packet in the run dir is not the one the host dispatched for this attempt",
    );
  });
});
