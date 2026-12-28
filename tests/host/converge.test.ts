/**
 * D-107: accepting a piece takes the person's pending words to a reviewed
 * principles proposal by itself; the acceptance never depends on it; what the
 * person dropped is not put to them again. Every word a person says here is
 * invented for the test.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdAccept,
  cmdDraft,
  cmdFeel,
  cmdInit,
  cmdLock,
  cmdNext,
  cmdSetup,
  type CommandResult,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { listSetupRuns, type SetupRunFile } from "../../src/host/runs.ts";
import {
  BARE_RESULT,
  draftAgent,
  editShared,
  makeWorld,
  playDraftStep,
  principlesReview,
  promptOf,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  type World,
  writeCandidate,
} from "../helpers.ts";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
  world.human.interactive = false;
});
afterEach(() => world.cleanup());

const FLOOR = "house/fact-floor";
const RULE = "Open on a scene, never on a rule.";
const all = (result: CommandResult): string => result.text.join("\n");
const said = (words: string) => ({ relayedFrom: "chat", verbatim: words });
const runs = (root = world.root): SetupRunFile[] => listSetupRuns(openProject(root));
const tasks = (): string[] => runs().map((r) => r.task);
const skillFile = (): string =>
  path.join(world.root, "story-rules", "skills", "fact-floor", "SKILL.md");
const packetInput = <T>(run: SetupRunFile, name: string): T =>
  JSON.parse(
    fs.readFileSync(path.join(run.run_dir, "packet", "inputs", `${name}.json`), "utf8"),
  ) as T;

const add = (id: string, text: string, run: SetupRunFile, extra: object = {}) => ({
  id,
  skill: FLOOR,
  change: "add",
  text,
  because: [(run.context.entries ?? []).at(-1)],
  conflicts: [],
  scope: "project",
  note: "what the person said",
  ...extra,
});

/** Agents that write rounds, propose principle edits and review them. */
function agents(
  script: {
    edits?: (run: SetupRunFile) => unknown[];
    fail?: string[];
    silent?: string;
    in?: World;
  } = {},
): void {
  const w = script.in ?? world;
  draftAgent(w);
  w.hc.onRun = (params, terminal) => {
    if (playDraftStep(params.cwd)) {
      terminal.status = "done";
      return;
    }
    const run = runs(w.root).find((r) => r.run_dir === params.cwd);
    if (!run || run.task === script.silent) return;
    if (run.task === "principles")
      writeCandidate(w, run.run_id, "principles-proposal.json", {
        schema: "bungo-principles-proposal/v1",
        edits: script.edits ? script.edits(run) : [add("e1", RULE, run)],
      });
    else writeCandidate(w, run.run_id, "review.json", principlesReview(run, script.fail));
    writeCandidate(w, run.run_id, "result.json", BARE_RESULT);
    terminal.status = "done";
  };
}

const draft = (story = QUICK) => cmdDraft(world.deps, world.root, story, { dryRun: false });
const feel = (words: string, story = QUICK) => cmdFeel(world.deps, world.root, story, said(words));
const accept = (words: string, story = QUICK) =>
  cmdAccept(world.deps, world.root, story, { variant: "v1", ...said(words) });
const converge = () => cmdSetup(world.deps, world.root, "converge", {});
const answer = (words: string, keep: string[] = []) =>
  cmdSetup(world.deps, world.root, "principles", {
    ...said(words),
    ...(keep.length > 0 ? { keepText: keep } : { noEntries: true }),
  });
const came = (result: CommandResult) =>
  result.data["principles_convergence"] as Record<string, unknown>;
async function refused(fn: () => unknown): Promise<BungoError> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  throw new Error("expected a refusal");
}

describe("accepting a piece proposes principles from what the person said", () => {
  test("a proposal is written and reviewed, and the person is shown what to keep or drop; nothing is changed yet", async () => {
    agents();
    await draft();
    await feel("The scene is what got me.");
    const before = fs.readFileSync(skillFile(), "utf8");
    const accepted = await accept("Yes, because it starts in the kitchen.");
    expect(accepted.exit).toBe(0);
    expect(tasks()).toEqual(["principles", "principles-review"]);
    expect(came(accepted)).toMatchObject({
      state: "ready",
      items: [{ text: `add to ${FLOOR}: ${RULE}` }],
    });
    expect(all(accepted)).toContain(`add to ${FLOOR}: ${RULE}`);
    expect(all(accepted)).toContain("bungo setup principles --relayed-from");
    expect(fs.readFileSync(skillFile(), "utf8")).toBe(before);
    // Told before the wait that the acceptance is safe, and how to go on.
    expect(world.progress.join("\n")).toContain("The acceptance is on record");
    expect(world.progress.join("\n")).toContain("bungo setup converge goes on");
    // What they said when they took it counts, and is not called a reason.
    const proposal = runs()[0] as SetupRunFile;
    const given = packetInput<{ acceptances: { words: string }[] }>(proposal, "person-acceptances");
    expect(given.acceptances.map((a) => a.words)).toEqual([
      "Yes, because it starts in the kitchen.",
    ]);
    expect(promptOf(world, proposal.run_id)).toContain("that they took it is not a reason");
    // The review reads the same words.
    expect(
      packetInput<{ acceptances: unknown[] }>(runs()[1] as SetupRunFile, "person-acceptances")
        .acceptances,
    ).toHaveLength(1);
  });

  test("their keep is written and locked, so the next piece is written with it at once", async () => {
    agents();
    await draft();
    await accept("It starts in a scene.");
    const kept = await answer("Keep it.", [`add to ${FLOOR}: ${RULE}`]);
    expect(all(kept)).toContain(`the skills lock holds the new text of ${FLOOR}`);
    expect(kept.data).toMatchObject({ locked: [FLOOR], not_locked: [] });
    expect(fs.readFileSync(skillFile(), "utf8")).toContain(RULE);
    expect(cmdLock(world.deps, world.root, { check: true }).exit).toBe(0);
    await feel("One more round.");
    expect((await draft()).exit).toBe(0);
    // Answered: nothing is pending but what was said after.
    expect(all(cmdNext(world.deps, world.root, QUICK))).not.toContain("on accepting a piece");
  });

  test("another skill that drifted is left for bungo lock and the person's look", async () => {
    agents();
    await draft();
    await accept("It starts in a scene.");
    const other = path.join(world.root, "story-rules", "skills", "voice-demo", "SKILL.md");
    fs.appendFileSync(other, "\nA line nobody looked at.\n");
    const kept = await answer("Keep it.", [`add to ${FLOOR}: ${RULE}`]);
    expect(kept.data).toMatchObject({ locked: [FLOOR] });
    const drift = cmdLock(world.deps, world.root, { check: true });
    expect(new Set((drift.data["drift"] as { id: string }[]).map((d) => d.id))).toEqual(
      new Set(["house/voice-demo"]),
    );
  });

  test("at a terminal only the command is named; nothing is asked in the middle of accept", async () => {
    agents();
    await draft();
    world.human.interactive = true;
    world.human.answers.push("The scene.", "y");
    const accepted = await cmdAccept(world.deps, world.root, QUICK, { variant: "v1" });
    expect(all(accepted)).toContain(
      "Reviewed principle edits wait for your keep or drop: bungo setup principles",
    );
    expect(world.human.answers).toEqual([]);
  });

  test("a conflict with a principle on record goes to the person first, as before", async () => {
    agents({
      edits: (run) => [
        add("e1", "Say how sure you are.", run, {
          change: "replace",
          find: "supports it at the width the sentence claims. Otherwise narrow the sentence or",
          conflicts: [
            {
              skill: FLOOR,
              quote:
                "supports it at the width the sentence claims. Otherwise narrow the sentence or",
              kind: "rescopes",
            },
          ],
        }),
      ],
    });
    await draft();
    const accepted = await accept("Say how sure you are instead.");
    expect(came(accepted)["state"]).toBe("conflicts_undecided");
    expect(all(accepted)).toContain("bungo setup decide --flag");
  });
});

describe("the acceptance never depends on the proposal", () => {
  const stands = (accepted: CommandResult): void => {
    expect(accepted.exit).toBe(0);
    expect(readStoryOf(world, QUICK).records.at(-1)).toMatchObject({ type: "acceptance" });
    expect(all(accepted)).toContain("Recorded: the person accepted variant v1");
  };

  test("the agent leaves nothing usable: it says so and names one command, which goes on", async () => {
    agents({ edits: () => [{ id: "e1" }] });
    await draft();
    const accepted = await accept("It starts in a scene.");
    stands(accepted);
    expect(came(accepted)).toMatchObject({ state: "failed", problem: "principles_rejected" });
    expect(all(accepted)).toContain("The acceptance stands. To go on: bungo setup converge");
    agents();
    expect(came(await converge())["state"]).toBe("ready");
  });

  test("the review fails to come back: the proposal is kept and only the review runs again", async () => {
    agents({ silent: "principles-review" });
    await draft();
    const accepted = await accept("It starts in a scene.");
    stands(accepted);
    expect(came(accepted)["state"]).toBe("failed");
    // It was left at work: the same command waits for it, sees that it stopped with nothing, and ends it.
    world.hc.finishAll();
    expect((await refused(converge)).code).toBe("no_result");
    agents();
    expect(came(await converge())["state"]).toBe("ready");
    expect(tasks().filter((t) => t === "principles")).toHaveLength(1);
  });

  test("hc cannot be reached", async () => {
    agents();
    await draft();
    const connect = world.deps.connectHc;
    world.deps.connectHc = () => Promise.reject(new Error("no hc here"));
    const accepted = await accept("It starts in a scene.");
    world.deps.connectHc = connect;
    stands(accepted);
    expect(came(accepted)["state"]).toBe("failed");
    expect(all(accepted)).toContain("no hc here");
  });

  test("the review passes nothing: nothing to decide, and the same words are not proposed for again", async () => {
    agents({ fail: ["e1"] });
    await draft();
    const accepted = await accept("It starts in a scene.");
    stands(accepted);
    expect(came(accepted)["state"]).toBe("review_failed");
    expect(all(accepted)).not.toContain("bungo setup principles --relayed-from");
  });

  test("setup is not complete: everything that is missing is named at once, and no agent is started", async () => {
    agents();
    await draft();
    editShared(world, (layer) => {
      layer["routing"] = {
        "copy.writer": { kind: "claude", model: "example", effort: "high" },
      };
    });
    fs.appendFileSync(skillFile(), "\nChanged by hand.\n");
    const accepted = await accept("It starts in a scene.");
    stands(accepted);
    expect(came(accepted)).toMatchObject({
      state: "missing",
      needs: [{ code: "routes" }, { code: "lock" }],
    });
    // One route is enough for both, so only one is asked for.
    expect(all(accepted)).toContain(
      'Fill in the route in story-rules/layers/shared.json ("setup.reviewer")',
    );
    expect(all(accepted)).toContain("bungo lock");
    expect(tasks()).toEqual([]);
  });

  test("without a setup.writer route the reviewer's proposes, in a run of its own, and the output says which model wrote it", async () => {
    agents();
    await draft();
    const route = (model: string) => ({ kind: "claude", model, effort: "high" });
    const routing = (more: object) =>
      editShared(world, (layer) => {
        layer["routing"] = {
          "copy.writer": route("example-copy-writer"),
          "copy.reviewer": route("example-reviewer"),
          ...more,
        };
      });
    routing({});
    const accepted = await accept("It starts in a scene.");
    stands(accepted);
    expect(came(accepted)).toMatchObject({
      state: "ready",
      proposed_by: { model: "example-reviewer", route_key: "copy.reviewer" },
      reviewed_by: { model: "example-reviewer", route_key: "copy.reviewer" },
    });
    expect(all(accepted)).toContain(
      'Proposed by claude example-reviewer (high), the project\'s reviewer route "copy.reviewer" ("setup.writer" was not set). Reviewed by claude example-reviewer (high), in a run of its own.',
    );
    const [proposal, review] = runs() as [SetupRunFile, SetupRunFile];
    expect(proposal.run_id).not.toBe(review.run_id);
    expect(proposal.run_dir).not.toBe(review.run_dir);
    expect(proposal.terminal.name).not.toBe(review.terminal.name);
    expect([proposal.role, review.role]).toEqual(["writer", "reviewer"]);

    // A route of its own still wins.
    await answer("Neither.");
    routing({ "setup.writer": route("example-own") });
    await feel("The ending is flat.");
    const own = await converge();
    expect(came(own)).toMatchObject({
      proposed_by: { model: "example-own", route_key: "setup.writer" },
      reviewed_by: { model: "example-reviewer" },
    });
    expect(all(own)).toContain("Proposed by claude example-own (high). Reviewed by");
  });

  test("a project can switch it off, and one that switched the offer off has it off", async () => {
    agents();
    for (const compounding of [{ propose_on_accept: false }, { offer_on_iterate: false }]) {
      editShared(world, (layer) => {
        layer["compounding"] = compounding;
      });
      await draft();
      const accepted = await accept("It starts in a scene.");
      expect(came(accepted)).toEqual({ state: "off" });
      await feel("Again.");
    }
    expect(tasks()).toEqual([]);
  });
});

describe("a new project", () => {
  test("with only the two routes a round needs, the first acceptance lays out the principles file and proposes", async () => {
    const root = path.join(world.root, "..", `${path.basename(world.root)}-new`);
    fs.mkdirSync(root);
    try {
      await cmdInit(world.deps, root, {
        story: "first",
        topic: "Handing over a newsletter",
        material: [],
        maxRounds: 3,
      });
      const shared = path.join(root, "story-rules", "layers", "shared.json");
      const route = { kind: "claude", model: "example", effort: "high" };
      const layer = JSON.parse(fs.readFileSync(shared, "utf8")) as Record<string, unknown>;
      layer["routing"] = {
        "copy.writer": route,
        "copy.reviewer": route,
      };
      fs.writeFileSync(shared, JSON.stringify(layer, null, 2));
      const small = { ...world, root } as World;
      const id = "house/principles";
      world.human.interactive = true;
      await recordSetupGoal(small);
      world.human.interactive = false;
      agents({ in: small, edits: (run) => [add("e1", RULE, run, { skill: id })] });
      await cmdDraft(world.deps, root, "first", { dryRun: false });
      const accepted = await cmdAccept(world.deps, root, "first", {
        variant: "v1",
        ...said("It starts in a scene."),
      });
      expect(accepted.exit).toBe(0);
      const laidOut = "Laid out an empty principles file: story-rules/skills/principles/SKILL.md";
      expect(all(accepted)).toContain(laidOut);
      expect(world.progress.join("\n")).toContain(laidOut);
      expect(came(accepted)["state"]).toBe("ready");
      await cmdSetup(world.deps, root, "principles", {
        ...said("Keep it."),
        keepText: [`add to ${id}: ${RULE}`],
      });
      expect(
        fs.readFileSync(path.join(root, "story-rules", "skills", "principles", "SKILL.md"), "utf8"),
      ).toContain(RULE);
      expect(cmdLock(world.deps, root, { check: true }).exit).toBe(0);
      // It is written with from the next round on.
      await cmdFeel(world.deps, root, "first", said("Another one."));
      const next = await cmdDraft(world.deps, root, "first", { dryRun: true });
      expect(JSON.stringify(next.data["assembly"])).toContain(id);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("the person is not asked twice", () => {
  test("while a proposal waits for their answer, another acceptance makes no second one", async () => {
    agents();
    await draft();
    await accept("It starts in a scene.");
    await feel("Shorter.");
    await draft();
    const again = await accept("Short enough now.");
    expect(came(again)["state"]).toBe("waiting");
    expect(tasks()).toEqual(["principles", "principles-review"]);
  });

  test("an edit they dropped is told to the next proposal and its review, and is not shown when it comes back", async () => {
    agents();
    await draft();
    await accept("It starts in a scene.");
    await answer("No, that was only this piece.");
    await feel("Shorter.");
    await draft();
    const again = await accept("Short enough now.");
    expect(came(again)["state"]).toBe("nothing_proposed");
    expect(all(again)).toContain("there is nothing for them to decide");
    expect(all(again)).not.toContain(RULE);
    for (const run of runs().slice(2)) {
      const dropped = packetInput<{ edits: Record<string, unknown>[] }>(run, "dropped-edits");
      expect(dropped.edits).toMatchObject([
        { skill: FLOOR, change: "add", text: RULE, reply: "No, that was only this piece." },
      ]);
    }
    expect(promptOf(world, (runs()[2] as SetupRunFile).run_id)).toContain("they said no to these");
    // Nothing in next either: it would only send them to what they said no to.
    expect(all(cmdNext(world.deps, world.root, QUICK))).not.toContain("Principle convergence");
    expect((await refused(() => cmdSetup(world.deps, world.root, "principles", {}))).code).toBe(
      "principles_nothing_new",
    );
  });

  test("it is shown again only with words of theirs that ask for it now, and says so", async () => {
    agents();
    await draft();
    await accept("It starts in a scene.");
    await answer("No, that was only this piece.");
    agents({
      edits: (run) => [
        add("e1", RULE, run, { asked_again: "always open on a scene from now on" }),
        add("e2", "Keep it short.", run),
      ],
    });
    await feel("Shorter.");
    await draft();
    // Words nobody said do not bring it back.
    const made = await accept("Short enough now.");
    expect(came(made)).toMatchObject({ state: "ready", items: [{ id: "e2" }] });
    expect(all(made)).toContain("not offered again: e1");
    await answer("No.");
    await feel("OK, always open on a scene from now on.");
    await draft();
    agents({
      edits: (run) => [
        add("e1", RULE, run, {
          because: [run.context.entries?.[0]],
          asked_again: "always open on a scene from now on",
        }),
      ],
    });
    const back = await accept("This one.");
    expect(came(back)).toMatchObject({ state: "ready", items: [{ id: "e1" }] });
    expect(all(back)).toContain(
      'the person dropped this before; it is back because they since said: "always open on a scene from now on"',
    );
  });

  test("words that led to nothing are not read again until more is said", async () => {
    agents({ edits: () => [] });
    await draft();
    const accepted = await accept("This one.");
    expect(came(accepted)["state"]).toBe("nothing_proposed");
    // Nothing was proposed, so no reviewer was sent.
    expect(tasks()).toEqual(["principles"]);
    expect(all(await cmdSetup(world.deps, world.root, "status", {}))).not.toContain(
      "proposed principle edits",
    );
    expect(came(await converge())["state"]).toBe("nothing_new");
    expect(tasks()).toEqual(["principles"]);
    await feel("Shorter.");
    await draft();
    await accept("Now.");
    const last = runs().at(-1) as SetupRunFile;
    expect(last.task).toBe("principles");
    // Everything still pending goes along.
    expect(last.context.entries).toHaveLength(3);
  });
});

test("bungo setup converge from the command line: its exit code and --json", async () => {
  agents();
  await draft();
  await feel("The scene is what got me.");
  const out: string[] = [];
  const code = await main(
    ["setup", "converge", "--json"],
    { ...world.deps, cwd: world.root },
    (line) => out.push(line),
    () => {},
  );
  expect(code).toBe(0);
  expect(JSON.parse(out.join("\n"))).toMatchObject({
    ok: true,
    principles_convergence: { state: "ready", items: [{ text: `add to ${FLOOR}: ${RULE}` }] },
  });
});
