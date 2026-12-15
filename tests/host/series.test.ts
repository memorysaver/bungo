import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import { bibleDigest, type SeriesBible } from "../../src/core/series.ts";
import {
  cmdAccept,
  cmdDraft,
  cmdNext,
  cmdRewrite,
  cmdSeries,
  type CommandResult,
} from "../../src/host/commands.ts";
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
import { loadAnyRun, type DraftRunFile } from "../../src/host/runs.ts";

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

function bibleDoc(goalId: string | null) {
  return {
    schema: "bungo-series/v1",
    goal_ref: goalId,
    logline:
      "The Sun can work as a telescope, and NASA funded a study to use it to image alien worlds",
    episodes: [
      {
        n: 1,
        hook: "Imaging an alien world was impossible for generations",
        owns: ["the Sun as a telescope", "the 550 AU focal line"],
      },
      {
        n: 2,
        hook: "Getting there was impossible without fuel",
        owns: ["the solar sail unfurls", "the sail's slow push"],
      },
    ],
    space: "One continuous space, the Sun at one end and the 550 AU line running out from it",
    handoffs: ["Episode 1 ends on the sail; episode 2 starts on the sail"],
    facts: "By reference to the story's material (sources.md)",
  };
}

/** What the fake agents saw, per step, so a test can say what an input held. */
let seen: Record<string, string[]> = {};

/** Stand in for the agents of the series, review, rewrite and align steps. */
function seriesAgent(world: World): void {
  world.hc.onRun = (params, terminal) => {
    const packet = JSON.parse(
      fs.readFileSync(path.join(params.cwd, "packet", "work-packet.json"), "utf8"),
    ) as {
      draft?: {
        step: string;
        rewrite?: { series?: { episode: number } };
      };
      output: { dir: string };
      goal: { id: string } | null;
      inputs: { name: string; path: string }[];
    };
    const step = packet.draft?.step;
    const dir = path.join(params.cwd, ...packet.output.dir.split("/"));
    const goalId = packet.goal?.id ?? null;
    const write = (name: string, doc: unknown): void => {
      fs.writeFileSync(path.join(dir, name), JSON.stringify(doc, null, 2));
      fs.writeFileSync(
        path.join(dir, "result.json"),
        JSON.stringify({ outcome: "done", blockers: [] }),
      );
      terminal.status = "done";
    };
    if (step === "series") {
      seen["series"] = packet.inputs.map((i) => i.name);
      // A second bible is a revised one: its logline changes, so its digest does.
      const doc = bibleDoc(goalId);
      const round = (packet.draft as unknown as { round?: number }).round;
      if (round !== undefined && round > 1)
        doc.logline = `${doc.logline} (revised: the sail carries the relay)`;
      write("bible.json", doc);
      return;
    }
    if (step === "series-review") {
      seen["series-review"] = packet.inputs.map((i) => i.name);
      write("series-review.json", {
        schema: "bungo-series-review/v1",
        goal_ref: goalId,
        fit: "yes",
        notes: "The arc holds.",
        findings: [],
      });
      return;
    }
    if (step === "rewrite" || step === "align") {
      seen[step] = packet.inputs.map((i) => i.name);
      const episode = packet.draft?.rewrite?.series?.episode ?? 1;
      const previous = packet.inputs.some((i) => i.name === "previous-episode");
      if (step === "rewrite") {
        const scenes =
          episode === 1
            ? [
                {
                  id: "scene-1",
                  picture: "A paper Sun on a dark card",
                  voiceover: "For generations, imaging an alien world was impossible.",
                  timing_seconds: "8",
                  on_screen: "Impossible",
                },
                {
                  id: "scene-2",
                  picture: "The Sun bends light, and a sail lifts",
                  voiceover:
                    "The Sun bends light, and the solar sail unfurls to carry the pearls home.",
                  timing_seconds: "10",
                  on_screen: null,
                },
              ]
            : [
                {
                  id: "scene-1",
                  picture: "The sail opens in the dark",
                  voiceover: "The solar sail unfurls, and the sail's slow push carries it out.",
                  timing_seconds: "9",
                  on_screen: "The sail",
                },
              ];
        write("script.json", { schema: "bungo-script/v1", goal_ref: goalId, scenes });
        return;
      }
      write("alignment.json", {
        schema: "bungo-alignment/v1",
        goal_ref: goalId,
        voice: {
          fit: "yes",
          notes: "Short sentences, plain words.",
          markers: [
            {
              marker: "short declarative sentences",
              found: "For generations, imaging an alien world was impossible.",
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
        continuity: previous
          ? {
              fit: "partly",
              notes: "Opens on the impossibility; the ending hands off.",
              breaks: ["the opening does not follow the previous episode's ending"],
            }
          : {
              fit: "yes",
              notes: "Opens on the impossibility; the ending hands off to the sail.",
              breaks: [],
            },
      });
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

async function draftBible(): Promise<Record<string, unknown>> {
  const result = await cmdSeries(world.deps, world.root, QUICK, "draft", {});
  expect(result.exit).toBe(0);
  return result.data["series"] as Record<string, unknown>;
}

async function acceptBible(id: string): Promise<string> {
  const result = await cmdSeries(world.deps, world.root, QUICK, "accept", {
    series: id,
    relayedFrom: "chat",
    verbatim: "Yes, this is the arc. Four episodes, one space.",
  });
  expect(result.exit).toBe(0);
  return result.data["digest"] as string;
}

describe("series: one command drafts a bible from the accepted copy", () => {
  beforeEach(async () => {
    seen = {};
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    await acceptV2();
    seriesAgent(world);
  });

  test("it drafts a bible with a logline, episodes, a space and handoffs, and records it", async () => {
    const result = await cmdSeries(world.deps, world.root, QUICK, "draft", {});
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("Series 1 for story quick-story");
    expect(all(result)).toContain("Logline: The Sun can work as a telescope");
    expect(all(result)).toContain(
      "── Episode 1: Imaging an alien world was impossible for generations ──",
    );
    expect(all(result)).toContain("Owns: the Sun as a telescope; the 550 AU focal line");
    expect(all(result)).toContain("Space: One continuous space");
    expect(all(result)).toContain("Review: yes — The arc holds.");
    expect(shown()).toContain("Series 1 for story quick-story");

    const story = readStoryOf(world, QUICK);
    expect(story.records.at(-1)).toMatchObject({
      type: "series",
      accepted: false,
      digest: null,
      bible: {
        logline: expect.stringContaining("telescope"),
        episodes: expect.arrayContaining([
          expect.objectContaining({ n: 1, hook: expect.any(String) }),
          expect.objectContaining({ n: 2, hook: expect.any(String) }),
        ]),
      },
      review: expect.objectContaining({ fit: "yes" }),
    });
    // The bible's runs are its own: the series-review run targets the series run.
    const record = story.records.at(-1) as { runs: string[] };
    const reviewRun = loadAnyRun(openProject(world.root), record.runs[2] as string) as DraftRunFile;
    expect(reviewRun.step).toBe("series-review");
    expect(reviewRun.review_targets[0]?.run_id).toBe(record.runs[1]);
    expect(reviewRun.series_id).toBe((story.records.at(-1) as { id: string }).id);
  });

  test("the packet names the base, and the prompt says to draft the bible", async () => {
    const dry = await cmdSeries(world.deps, world.root, QUICK, "draft", { dryRun: true });
    expect(dry.exit).toBe(0);
    // The agent timeouts in force, as every assembly shows them (D-60).
    expect(all(dry)).toContain(
      "  timeouts:    start 3 minutes (built-in default), wait 30 minutes (built-in default)",
    );
    expect((dry.data["assembly"] as Record<string, unknown>)["limits"]).toMatchObject({
      start_seconds: 180,
      wait_seconds: 1800,
    });
    const packet = dry.data["packet"] as Record<string, unknown>;
    const draft = packet["draft"] as Record<string, unknown>;
    expect(draft["series"]).toMatchObject({
      base: { draft: expect.any(String), variant: "v2" },
    });
    const prompt = dry.data["prompt"] as string;
    expect(prompt).toContain("## Series bible");
    expect(prompt).toContain("never a second copy of the facts");
    expect(all(dry)).toContain("Dry run: nothing was written and hc was not contacted.");
  });

  test("feel records the person's reaction to the bible, relayed verbatim, and does not move the draft loop", async () => {
    const bible = await draftBible();
    const id = bible["id"] as string;
    const felt = await cmdSeries(world.deps, world.root, QUICK, "feel", {
      series: id,
      relayedFrom: "chat",
      verbatim: "Episode 2 should own the relay, not the sail.",
      direction: "Give the relay to episode 2.",
    });
    expect(felt.exit).toBe(0);
    expect(all(felt)).toContain(`the person's reaction to bible ${id}`);
    // D-59: the person's words on a bible are offered for convergence.
    expect(all(felt)).toContain("Principle convergence pending");
    const story = readStoryOf(world, QUICK);
    const reaction = story.records.at(-1) as Record<string, unknown>;
    expect(reaction).toMatchObject({
      type: "reaction",
      series: id,
      words: "Episode 2 should own the relay, not the sail.",
    });
    // The draft loop is untouched: the piece stays accepted.
    expect(cmdNext(world.deps, world.root, QUICK).data["draft"]).toMatchObject({
      next: "accepted",
    });
    // And the next draft answers those words.
    const dry = await cmdSeries(world.deps, world.root, QUICK, "draft", { dryRun: true });
    const packet = dry.data["packet"] as Record<string, unknown>;
    const draft = packet["draft"] as Record<string, unknown>;
    expect(draft["series"]).toMatchObject({
      reaction: { words: "Episode 2 should own the relay, not the sail." },
      previous_bible: { id },
    });
  });

  test("accept records the digest; a second accept refuses", async () => {
    const bible = await draftBible();
    const id = bible["id"] as string;
    const digest = await acceptBible(id);
    const record = readStoryOf(world, QUICK).records.at(-1) as unknown as {
      bible: SeriesBible;
    };
    expect(digest).toBe(bibleDigest(record.bible));
    const story = readStoryOf(world, QUICK);
    expect(story.records.at(-1)).toMatchObject({
      type: "series",
      id,
      accepted: true,
      digest,
    });
    expect(
      await code(() =>
        cmdSeries(world.deps, world.root, QUICK, "accept", {
          series: id,
          relayedFrom: "chat",
          verbatim: "Yes again.",
        }),
      ),
    ).toBe("series_accepted/2");
  });
});

describe("series: an episode rewrite binds to the bible", () => {
  let bibleId: string;
  let digest: string;
  beforeEach(async () => {
    seen = {};
    await recordSetupGoal(world);
    draftAgent(world);
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    await acceptV2();
    seriesAgent(world);
    const bible = await draftBible();
    bibleId = bible["id"] as string;
    digest = await acceptBible(bibleId);
  });

  test("episode 1 records the bible digest, and the host reports the detail it explains for another episode", async () => {
    const result = await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
      series: bibleId,
      episode: 1,
    });
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("episode 1 of series");
    expect(all(result)).toContain("Continuity: yes — Opens on the impossibility");
    expect(all(result)).toContain(
      'explains "the solar sail unfurls", which the bible gives to episode 2 (host check)',
    );
    expect(result.data["continuity_breaks_host"]).toEqual([
      'explains "the solar sail unfurls", which the bible gives to episode 2',
    ]);
    const story = readStoryOf(world, QUICK);
    expect(story.records.at(-1)).toMatchObject({
      type: "rewrite",
      style: "screenplay",
      series: { id: bibleId, episode: 1, bible_digest: digest },
      alignment: expect.objectContaining({
        continuity: expect.objectContaining({ fit: "yes" }),
      }),
    });
    // Episode 1 has no previous episode: the align step saw the bible, not a previous script.
    expect(seen["align"]).toContain("series-bible");
    expect(seen["align"]).not.toContain("previous-episode");
    expect(seen["rewrite"]).toContain("series-bible");
  });

  test("episode 2 gets the previous episode's script, and the align step's break is reported", async () => {
    await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
      series: bibleId,
      episode: 1,
    });
    const result = await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
      series: bibleId,
      episode: 2,
    });
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("Continuity: partly — Opens on the impossibility");
    expect(all(result)).toContain(
      "Continuity breaks: the opening does not follow the previous episode's ending",
    );
    expect(seen["align"]).toContain("previous-episode");
    const story = readStoryOf(world, QUICK);
    expect(story.records.at(-1)).toMatchObject({
      type: "rewrite",
      series: { id: bibleId, episode: 2, bible_digest: digest },
      alignment: expect.objectContaining({
        continuity: expect.objectContaining({
          breaks: ["the opening does not follow the previous episode's ending"],
        }),
      }),
    });
  });

  test("the writer of an episode never reviews it: the align run targets the rewrite run", async () => {
    await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
      series: bibleId,
      episode: 1,
    });
    const story = readStoryOf(world, QUICK);
    const record = story.records.at(-1) as { runs: string[] };
    const alignRun = loadAnyRun(openProject(world.root), record.runs[2] as string) as DraftRunFile;
    expect(alignRun.step).toBe("align");
    expect(alignRun.review_targets[0]?.run_id).toBe(record.runs[1]);
  });

  test("a rewrite with --series but no --episode, or --episode but no --series, is refused before anything is read", async () => {
    expect(
      await code(() =>
        cmdRewrite(world.deps, world.root, QUICK, "screenplay", { series: bibleId }),
      ),
    ).toBe("series_needs_episode/2");
    expect(
      await code(() => cmdRewrite(world.deps, world.root, QUICK, "screenplay", { episode: 1 })),
    ).toBe("series_needs_episode/2");
  });

  test("a rewrite bound to a bible that is not accepted is refused, naming bungo series accept", async () => {
    const draft = await draftBible();
    const unaccepted = draft["id"] as string;
    expect(
      await code(() =>
        cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
          series: unaccepted,
          episode: 1,
        }),
      ),
    ).toBe("series_not_accepted/3");
    expect(
      await code(() =>
        cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
          series: "series-s9-nope",
          episode: 1,
        }),
      ),
    ).toBe("series_missing/3");
    expect(
      await code(() =>
        cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
          series: bibleId,
          episode: 9,
        }),
      ),
    ).toBe("episode_missing/3");
  });

  test("--series with --from-rewrite together is refused before anything is read", async () => {
    const first = await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
      series: bibleId,
      episode: 1,
    });
    const rewriteId = (first.data["rewrite"] as { id: string }).id;
    expect(
      await code(() =>
        cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
          series: bibleId,
          episode: 2,
          fromRewrite: rewriteId,
        }),
      ),
    ).toBe("series_with_from_rewrite/2");
  });

  test("a re-accepted bible marks episodes written against the old digest as stale in show; nothing is rewritten for them", async () => {
    await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
      series: bibleId,
      episode: 1,
    });
    const second = await draftBible();
    const secondId = second["id"] as string;
    await acceptBible(secondId);
    const show = await cmdSeries(world.deps, world.root, QUICK, "show", {});
    expect(show.exit).toBe(0);
    expect(all(show)).toContain("stale");
    const data = show.data["series"] as {
      id: string;
      episodes: { n: number; rewrites: { id: string; stale: boolean }[] }[];
    }[];
    const first = data.find((s) => s.id === bibleId);
    expect(first?.episodes[0]?.rewrites[0]?.stale).toBe(true);
    // Nothing was rewritten for it: still one rewrite on the ledger.
    const story = readStoryOf(world, QUICK);
    expect(story.records.filter((r) => r["type"] === "rewrite")).toHaveLength(1);
    // And a rewrite against the new bible is not stale.
    await cmdRewrite(world.deps, world.root, QUICK, "screenplay", {
      series: secondId,
      episode: 1,
    });
    const showAgain = await cmdSeries(world.deps, world.root, QUICK, "show", {});
    const dataAgain = showAgain.data["series"] as {
      id: string;
      episodes: { n: number; rewrites: { id: string; stale: boolean }[] }[];
    }[];
    expect(dataAgain.find((s) => s.id === secondId)?.episodes[0]?.rewrites[0]?.stale).toBe(false);
  });

  test("show names one bible with --series, and refuses an unknown one", async () => {
    const show = await cmdSeries(world.deps, world.root, QUICK, "show", { series: bibleId });
    expect(show.exit).toBe(0);
    expect(all(show)).toContain(`Series ${bibleId} — accepted`);
    expect(
      await code(() =>
        cmdSeries(world.deps, world.root, QUICK, "show", { series: "series-s9-nope" }),
      ),
    ).toBe("series_missing/3");
  });
});
