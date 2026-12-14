import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdAccept,
  cmdDraft,
  cmdFeel,
  cmdRewrite,
  cmdSeries,
  type CommandResult,
} from "../../src/host/commands.ts";
import {
  draftAgent,
  makeWorld,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  scriptAgent,
  type ScriptAgentSeen,
  type World,
} from "../helpers.ts";

let world: World;
let seen: ScriptAgentSeen;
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

type Rewrite = { id: string; type: string; series?: { id: string; episode: number } };

async function rewrite(options: Parameters<typeof cmdRewrite>[4]): Promise<Rewrite> {
  const result = await cmdRewrite(world.deps, world.root, QUICK, "narration", options);
  expect(result.exit).toBe(0);
  const record = readStoryOf(world, QUICK).records.at(-1) as unknown as Rewrite;
  expect(record.type).toBe("rewrite");
  return record;
}

async function react(id: string, words: string): Promise<void> {
  const felt = await cmdFeel(world.deps, world.root, QUICK, {
    rewrite: id,
    relayedFrom: "chat",
    verbatim: words,
  });
  expect(felt.exit).toBe(0);
}

async function bible(): Promise<{ id: string; digest: string }> {
  const drafted = await cmdSeries(world.deps, world.root, QUICK, "draft", {});
  const id = (drafted.data["series"] as { id: string }).id;
  const accepted = await cmdSeries(world.deps, world.root, QUICK, "accept", {
    series: id,
    relayedFrom: "chat",
    verbatim: "Two nights, one bakery. Yes.",
  });
  return { id, digest: accepted.data["digest"] as string };
}

describe("series: every rewrite of an episode keeps the bible and its binding", () => {
  let series: { id: string; digest: string };
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    world.human.answers.push("2", "That one.", "y");
    await cmdAccept(world.deps, world.root, QUICK, {});
    seen = scriptAgent(world);
    series = await bible();
  });

  test("a chain of --from-rewrite iterations of episode 2 carries the bible, the previous episode, and the binding", async () => {
    const one = await rewrite({ series: series.id, episode: 1 });
    const two = await rewrite({ series: series.id, episode: 2 });
    expect(seen.inputs["align"]).toContain("previous-episode");

    await react(two.id, "Start on the oven door, not the street.");
    const twoB = await rewrite({ fromRewrite: two.id });
    // The iteration is still episode 2 of the bible, with both its inputs.
    expect(twoB.series).toEqual({ id: series.id, episode: 2, bible_digest: series.digest });
    for (const step of ["rewrite", "align"]) {
      expect(seen.inputs[step], step).toContain("series-bible");
      expect(seen.inputs[step], step).toContain("previous-episode");
      expect(seen.inputs[step], step).toContain("previous-script");
      expect(seen.episodes[step], step).toBe(2);
    }

    await react(twoB.id, "Shorter still.");
    const twoC = await rewrite({ fromRewrite: twoB.id });
    expect(twoC.series).toEqual({ id: series.id, episode: 2, bible_digest: series.digest });
    expect(seen.inputs["align"]).toContain("series-bible");
    expect(seen.inputs["align"]).toContain("previous-episode");

    // An iteration of episode 1 is episode 1, with no previous episode.
    await react(one.id, "Slower open.");
    const oneB = await rewrite({ fromRewrite: one.id });
    expect(oneB.series).toEqual({ id: series.id, episode: 1, bible_digest: series.digest });
    expect(seen.inputs["align"]).toContain("series-bible");
    expect(seen.inputs["align"]).not.toContain("previous-episode");

    // series show lists every iteration under its episode.
    const show = await cmdSeries(world.deps, world.root, QUICK, "show", { series: series.id });
    const data = show.data["series"] as {
      episodes: { n: number; rewrites: { id: string; stale: boolean }[] }[];
    }[];
    const episodes = data[0]?.episodes ?? [];
    expect(episodes.find((e) => e.n === 1)?.rewrites.map((r) => r.id)).toEqual([one.id, oneB.id]);
    expect(episodes.find((e) => e.n === 2)?.rewrites.map((r) => r.id)).toEqual([
      two.id,
      twoB.id,
      twoC.id,
    ]);
  });

  test("an iteration written against a bible that was accepted again is stale in series show", async () => {
    const two = await rewrite({ series: series.id, episode: 2 });
    await react(two.id, "Start on the oven door.");
    const twoB = await rewrite({ fromRewrite: two.id });
    const revised = await bible();
    const show = await cmdSeries(world.deps, world.root, QUICK, "show", {});
    const data = show.data["series"] as {
      id: string;
      episodes: { n: number; rewrites: { id: string; stale: boolean }[] }[];
    }[];
    const old = data.find((s) => s.id === series.id)?.episodes.find((e) => e.n === 2);
    expect(old?.rewrites.find((r) => r.id === twoB.id)?.stale).toBe(true);
    expect(all(show)).toContain(`rewrite ${twoB.id}, style narration`);

    // Naming the revised bible with the same episode re-binds the iteration to it.
    await react(twoB.id, "Same, against the new bible.");
    const twoC = await rewrite({ fromRewrite: twoB.id, series: revised.id, episode: 2 });
    expect(twoC.series).toEqual({ id: revised.id, episode: 2, bible_digest: revised.digest });
  });

  test("an iteration kept on an older bible is not rebound, and says which bible is newer and how to rebind", async () => {
    const two = await rewrite({ series: series.id, episode: 2 });
    await react(two.id, "Start on the oven door.");
    const revised = await bible();
    const result = await cmdRewrite(world.deps, world.root, QUICK, "narration", {
      fromRewrite: two.id,
    });
    expect(result.exit).toBe(0);
    // Warnings are shown before the steps run, hints with the result.
    const out = [...world.progress, ...result.text].join("\n");
    expect(out).toContain(`Warning: A newer series bible is accepted: ${revised.id}`);
    expect(out).toContain(
      `bungo rewrite --story ${QUICK} --style narration --series ${revised.id} --episode 2 --from-rewrite ${two.id}`,
    );
    expect(out).not.toContain("the latest accepted");
    expect(out).not.toContain("as the host holds them now");
    const kept = readStoryOf(world, QUICK).records.at(-1) as unknown as Rewrite;
    expect(kept.series).toEqual({ id: series.id, episode: 2, bible_digest: series.digest });
  });

  test("the rebind command keeps --align-to when the iteration aligns to a person", async () => {
    const two = await rewrite({ series: series.id, episode: 2 });
    await react(two.id, "Start on the oven door.");
    const revised = await bible();
    await cmdRewrite(world.deps, world.root, QUICK, "narration", {
      fromRewrite: two.id,
      alignTo: "an invented narrator",
    });
    expect(world.progress.join("\n")).toContain(
      `--series ${revised.id} --episode 2 --from-rewrite ${two.id} --align-to an invented narrator`,
    );
  });

  test("on the current bible, the kept binding is named as the latest accepted, with no warning", async () => {
    const two = await rewrite({ series: series.id, episode: 2 });
    await react(two.id, "Start on the oven door.");
    const result = await cmdRewrite(world.deps, world.root, QUICK, "narration", {
      fromRewrite: two.id,
    });
    expect(all(result)).toContain(
      `${series.id} (digest ${series.digest.slice(0, 12)}), the latest accepted`,
    );
    expect(all(result)).not.toContain("A newer series bible");
  });

  test("an episode rebound to a newer bible still gets the previous episode, labelled with its own bible", async () => {
    await rewrite({ series: series.id, episode: 1 });
    const two = await rewrite({ series: series.id, episode: 2 });
    await react(two.id, "Start on the oven door.");
    const revised = await bible();
    await rewrite({ fromRewrite: two.id, series: revised.id, episode: 2 });
    expect(seen.inputs["align"]).toContain("previous-episode");
    const prompt = seen.prompts["align"] ?? "";
    expect(prompt).toContain(`written against another bible of this story, \`${series.id}\``);
    expect(prompt).not.toContain("this is the first");
  });

  test("episode 2 with no episode 1 written is never told it is the first", async () => {
    await rewrite({ series: series.id, episode: 2 });
    expect(seen.inputs["align"]).not.toContain("previous-episode");
    const prompt = seen.prompts["align"] ?? "";
    expect(prompt).toContain("No script of episode 1 is written yet");
    expect(prompt).not.toContain("this is the first");
  });

  test("--from-rewrite with --series naming another episode, or binding an unbound rewrite, is refused", async () => {
    const one = await rewrite({ series: series.id, episode: 1 });
    await react(one.id, "Slower.");
    expect(
      await code(() =>
        cmdRewrite(world.deps, world.root, QUICK, "narration", {
          fromRewrite: one.id,
          series: series.id,
          episode: 2,
        }),
      ),
    ).toBe("series_with_from_rewrite/2");
    const plain = await rewrite({});
    expect(plain.series).toBeUndefined();
    await react(plain.id, "Fine.");
    expect(
      await code(() =>
        cmdRewrite(world.deps, world.root, QUICK, "narration", {
          fromRewrite: plain.id,
          series: series.id,
          episode: 1,
        }),
      ),
    ).toBe("series_with_from_rewrite/2");
  });

  test("a plain rewrite of a story that has episodes stays plain, and says how to bind it", async () => {
    await rewrite({ series: series.id, episode: 1 });
    const result = await cmdRewrite(world.deps, world.root, QUICK, "narration", {});
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("--series <series id> --episode <n>");
    const record = readStoryOf(world, QUICK).records.at(-1) as unknown as Rewrite;
    expect(record.series).toBeUndefined();
  });
});
