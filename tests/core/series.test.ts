import { describe, expect, test } from "vite-plus/test";
import {
  bibleDigest,
  bibleOf,
  checkContinuity,
  episodeOf,
  latestAcceptedSeries,
  latestReactionToSeries,
  newSeriesRecord,
  SERIES_BIBLE_FILE,
  SERIES_REVIEW_FILE,
  SERIES_STEPS,
  seriesStep,
  validateBible,
  validateSeriesReview,
  type SeriesBible,
} from "../../src/core/series.ts";
import type { HumanSource } from "../../src/core/next.ts";

const GOAL = "goal-1";

function bibleDoc(): Record<string, unknown> {
  return {
    schema: "bungo-series/v1",
    goal_ref: GOAL,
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

function reviewDoc() {
  return {
    schema: "bungo-series-review/v1",
    goal_ref: GOAL,
    fit: "yes",
    notes: "The arc holds.",
    findings: [],
  };
}

describe("series: the bible and its review", () => {
  test("a bible needs a logline, episodes with hooks and owned details, a space and a fact lock", () => {
    expect(validateBible(bibleDoc(), GOAL)).toEqual([]);
    expect(validateBible({ ...bibleDoc(), episodes: [] }, GOAL)).toContain(
      "bible needs at least one episode",
    );
    const noHook = bibleDoc();
    (noHook["episodes"] as { hook: string }[])[0] = {
      ...(noHook["episodes"] as { hook: string }[])[0],
      hook: "",
    };
    expect(validateBible(noHook, GOAL)).toContain("episodes[0] needs a hook");
    const noOwns = bibleDoc();
    (noOwns["episodes"] as { owns: unknown }[])[1] = {
      ...(noOwns["episodes"] as { owns: unknown }[])[1],
      owns: [],
    };
    expect(validateBible(noOwns, GOAL)).toContain(
      "episodes[1] needs owns, the details it explains",
    );
    const twice = bibleDoc();
    (twice["episodes"] as { n: number }[])[1] = {
      ...(twice["episodes"] as { n: number }[])[1],
      n: 1,
    };
    expect(validateBible(twice, GOAL)).toContain("episodes[1] repeats episode 1");
    expect(validateBible({ ...bibleDoc(), facts: "" }, GOAL)).toContain(
      "bible needs a fact lock, by reference to the material",
    );
    expect(validateBible({ ...bibleDoc(), goal_ref: "other" }, GOAL)).toContain(
      "bible goal_ref must name the goal it is for",
    );
  });

  test("a bible review needs a fit, notes and findings, and never passes or fails", () => {
    expect(validateSeriesReview(reviewDoc(), GOAL)).toEqual([]);
    const badFit = reviewDoc();
    badFit.fit = "mostly";
    expect(validateSeriesReview(badFit, GOAL)).toContain(
      "series-review fit must be yes, partly or no",
    );
    const noFindings = reviewDoc() as { findings: unknown };
    noFindings.findings = "none";
    expect(validateSeriesReview(noFindings, GOAL)).toContain("findings must be a list of text");
  });

  test("the series step drafts and the series-review step reviews, never the same role", () => {
    expect(SERIES_STEPS.map((s) => s.id)).toEqual(["series", "series-review"]);
    expect(seriesStep("series")?.role).toBe("writer");
    expect(seriesStep("series")?.kind).toBe("content");
    expect(seriesStep("series-review")?.role).toBe("reviewer");
    expect(seriesStep("series-review")?.kind).toBe("review");
    expect(seriesStep("series")?.required).toEqual([SERIES_BIBLE_FILE]);
    expect(seriesStep("series-review")?.required).toEqual([SERIES_REVIEW_FILE]);
    expect(seriesStep("rewrite")).toBeUndefined();
  });

  test("the bible reads back with its episodes, and an episode is found by number", () => {
    const bible = bibleOf(bibleDoc()) as SeriesBible;
    expect(bible.logline).toContain("telescope");
    expect(episodeOf(bible, 2)?.hook).toBe("Getting there was impossible without fuel");
    expect(episodeOf(bible, 3)).toBeNull();
  });

  test("the digest of a bible is stable, and changes when the bible changes", () => {
    const bible = bibleOf(bibleDoc()) as SeriesBible;
    expect(bibleDigest(bible)).toBe(bibleDigest(bibleOf(bibleDoc()) as SeriesBible));
    const changed = bibleOf({
      ...bibleDoc(),
      logline: "A different arc",
    }) as SeriesBible;
    expect(bibleDigest(changed)).not.toBe(bibleDigest(bible));
  });
});

describe("series: acceptance and staleness", () => {
  const bible = (id: string) => newSeriesRecord({ id, bible: bibleOf(bibleDoc()) as SeriesBible });

  test("the latest accepted bible is the one episodes are measured against", () => {
    const first = bible("series-s1-a");
    const second = bible("series-s2-b");
    expect(latestAcceptedSeries([first, second])).toBeNull();
    const accepted = { ...first, accepted: true, digest: bibleDigest(first.bible) };
    expect(latestAcceptedSeries([accepted, second])).toBe(accepted);
    const newer = { ...second, accepted: true, digest: "other" };
    expect(latestAcceptedSeries([accepted, newer])).toBe(newer);
  });
});

describe("series: the open reaction to a bible", () => {
  const HUMAN: HumanSource = { kind: "human", channel: "tty", recorded_by: "bungo-host" };
  const record = (id: string) => newSeriesRecord({ id, bible: bibleOf(bibleDoc()) as SeriesBible });
  const reaction = (id: string, seriesId?: string) => ({
    type: "reaction" as const,
    id,
    stage: "copy" as const,
    draft: "draft-r1",
    round: 1,
    ...(seriesId !== undefined ? { series: seriesId } : {}),
    words: "episode 2 should own the relay, not the sail",
    direction: { from: "none" as const },
    source: HUMAN,
    recorded_at: "2026-01-01T00:00:00.000Z",
  });

  test("the latest reaction after a bible, unanswered by a newer bible, is the one the next draft answers", () => {
    const records = [record("series-s1-a"), reaction("reaction-1", "series-s1-a")];
    expect(latestReactionToSeries({ records }, "series-s1-a")?.id).toBe("reaction-1");
    const answered = [...records, record("series-s2-b")];
    expect(latestReactionToSeries({ records: answered }, "series-s1-a")).toBeNull();
  });

  test("no reaction, a reaction before the bible, or one to another bible does not count", () => {
    expect(latestReactionToSeries({ records: [record("series-s1-a")] }, "series-s1-a")).toBeNull();
    expect(
      latestReactionToSeries(
        { records: [reaction("reaction-0", "series-s1-a"), record("series-s1-a")] },
        "series-s1-a",
      ),
    ).toBeNull();
    expect(
      latestReactionToSeries(
        { records: [record("series-s1-a"), reaction("reaction-1", "series-s2-b")] },
        "series-s1-a",
      ),
    ).toBeNull();
  });
});

describe("series: the host's continuity check", () => {
  const bible = bibleOf(bibleDoc()) as SeriesBible;

  test("a script that explains a detail the bible gives to another episode lists it as a break", () => {
    const checked = checkContinuity({
      script: "The Sun bends light, and the solar sail unfurls to carry the pearls home.",
      bible,
      episode: 1,
    });
    expect(checked.breaks).toEqual([
      'explains "the solar sail unfurls", which the bible gives to episode 2',
    ]);
  });

  test("a script that explains only its own details lists no break", () => {
    expect(
      checkContinuity({
        script: "The Sun bends light. 550 AU out, it becomes a telescope.",
        bible,
        episode: 1,
      }).breaks,
    ).toEqual([]);
    expect(
      checkContinuity({
        script: "The solar sail unfurls, and the sail's slow push carries it out.",
        bible,
        episode: 2,
      }).breaks,
    ).toEqual([]);
  });
});
