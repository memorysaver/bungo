import { describe, expect, test } from "vite-plus/test";
import type { CheckedClaim } from "../../src/core/brief.ts";
import { fillCaps, type LayerRules, parseLayer, resolveModules } from "../../src/core/compose.ts";
import { DRAFT_STEPS, draftPlan, draftPlanProblems, draftStep } from "../../src/core/draft.ts";
import { BungoError } from "../../src/core/errors.ts";
import { quotedInMaterial } from "../../src/core/feedback.ts";
import {
  applyRecheck,
  checkFill,
  type FillGap,
  gapsToFill,
  isSourceUrl,
  renderFetched,
  snapshotNames,
  validateFill,
  validateRecheck,
} from "../../src/core/fill.ts";
import { modulesOff } from "../../src/core/model.ts";

const layer = (kind: LayerRules["layer"], extra: Record<string, unknown> = {}): LayerRules =>
  parseLayer({ schema: "bungo-layer/v1", layer: kind, id: kind, ...extra }, kind);

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof BungoError) return error.code;
    throw error;
  }
  return "no error";
}

const GAPS: FillGap[] = [
  {
    id: "c2",
    claim: "Human in the loop is the future",
    who: "a commenter",
    missing: "no how",
    get: "the comment",
  },
  {
    id: "c3",
    claim: "The brownfield exception",
    who: "a speaker",
    missing: "no example",
    get: null,
  },
];

/** What a page and a talk say, as an agent saved them. */
const PAGE =
  "kit wrote on 2026-11-30:\n\nI keep the agent on a short leash. Every diff comes back to me before it lands,\nbecause the slow part was never typing, it was deciding.\n";
const TALK =
  "[3:25] So when should you build one?\n[3:31] Brownfield. The thing already makes money, so you know what done looks like.\n[3:40] Next slide.\n";
const SNAPSHOTS = [
  { name: "source-1.txt", text: PAGE, sha256: "a".repeat(64) },
  { name: "source-2.txt", text: TALK, sha256: "b".repeat(64) },
];
const PRESENT = ["fill.json", "source-1.txt", "source-2.txt"];

const fill = (change: (doc: Record<string, any>) => void = () => undefined) => {
  const doc: Record<string, any> = {
    schema: "bungo-fill/v1",
    sources: [
      {
        id: "s1",
        url: "https://news.example.com/item?id=1",
        title: "A thread",
        kind: "page",
        retrieved_at: "2026-12-01",
        snapshot: "source-1.txt",
      },
      {
        id: "s2",
        url: "https://video.example.com/watch?v=abc",
        title: "A talk",
        kind: "recording",
        retrieved_at: "2026-12-01",
        snapshot: "source-2.txt",
      },
    ],
    gaps: [
      {
        id: "c2",
        status: "filled",
        passages: [
          {
            source: "s1",
            quote:
              "Every diff comes back to me before it lands, because the slow part was never typing, it was deciding.",
            where: "comment by kit, 2026-11-30",
          },
        ],
      },
      {
        id: "c3",
        status: "filled",
        passages: [
          {
            source: "s2",
            quote: "Brownfield. The thing already makes money, so you know what done looks like.",
            where: "3:31, the speaker",
          },
        ],
      },
    ],
  };
  change(doc);
  return doc;
};
const problems = (doc: unknown, present = PRESENT): string[] =>
  validateFill(doc, { gapIds: GAPS.map((g) => g.id), present });

describe("the fill module in the rules layers", () => {
  test("it is a module like the others: off unless a layer switches it on, and a genre can rule it out", () => {
    expect(modulesOff().fill).toBe(false);
    expect(draftPlan(modulesOff()).map((s) => s.id)).toEqual(["brief", "write", "review"]);
    const shared = layer("shared", {
      modules: { fill: true },
      genres: { fiction: { kind: "fiction", modules: { fill: false } }, report: {} },
      genre: "report",
    });
    const on = resolveModules([shared]);
    expect(on.switches.fill).toBe(true);
    expect(draftPlan(on.switches).map((s) => s.id)).toEqual([
      "brief",
      "fill",
      "recheck",
      "write",
      "review",
    ]);
    const fiction = resolveModules([shared, layer("brand", { genre: "fiction" })]);
    expect(fiction.switches.fill).toBe(false);
    expect(fiction.from.fill).toBe("genre fiction");
    expect(draftPlan(fiction.switches).map((s) => s.id)).toEqual(["brief", "write", "review"]);
  });

  test("what it may spend is the project's: both caps or none, and no number in the code", () => {
    expect(fillCaps([layer("shared")])).toBeUndefined();
    const caps = fillCaps([
      layer("shared", { fill: { max_attempts: 1, max_gaps: 4 } }),
      layer("brand", { fill: { max_attempts: 2, max_gaps: 6 } }),
    ]);
    expect(caps).toMatchObject({ max_attempts: 2, max_gaps: 6, from: { layer: "brand" } });
    for (const bad of [
      { max_attempts: 2 },
      { max_gaps: 2 },
      { max_attempts: 0, max_gaps: 2 },
      { max_attempts: 1.5, max_gaps: 2 },
      { max_attempts: 1, max_gaps: 2, model: "x" },
      true,
    ])
      expect(code(() => layer("shared", { fill: bad }))).toBe("invalid_layer");
  });

  test("the fetch is the one step with network access; whoever fetched does not say whether it explains, and neither writes", () => {
    const fetch = draftStep("fill");
    const again = draftStep("recheck");
    expect(DRAFT_STEPS.filter((s) => s.network).map((s) => s.id)).toEqual([
      "fill",
      "research",
      "fact-check",
    ]);
    expect(fetch.module).toBe("fill");
    expect(again.module).toBe("fill");
    expect(fetch.role).not.toBe(again.role);
    expect(fetch.role).not.toBe(draftStep("write").role);
    expect(again.network).toBe(false);
    expect(fetch.task).toContain("Write no copy.");
    expect(fetch.task).toContain("Never invent, complete, translate or tidy a passage");
    expect(fetch.optional).toEqual(["notes.md", ...snapshotNames()]);
    const all = draftPlan({ ...modulesOff(), fill: true });
    expect(draftPlanProblems(all)).toEqual([]);
    expect(draftPlanProblems(all.filter((s) => s.id !== "recheck"))).toContain(
      "what the fill step fetched is not checked again before the draft",
    );
    expect(
      draftPlanProblems(all.map((s) => (s.id === "recheck" ? { ...s, role: fetch.role } : s))),
    ).toContain("the re-check is made by the role that fetched the passages");
  });

  test("a brief's gaps are handed on in its order, each with what is missing", () => {
    const claims: CheckedClaim[] = [
      { id: "c1", claim: "explained", who: null, status: "explained", looked_in: [] },
      {
        id: "c2",
        claim: "named",
        who: "x",
        status: "gap",
        why: "brief",
        missing: "how",
        get: "the post",
        looked_in: [],
      },
      {
        id: "c3",
        claim: "cited",
        who: null,
        status: "gap",
        why: "quote_not_found",
        material: "a.md",
        quote: "nope",
        looked_in: [],
      },
    ];
    expect(gapsToFill(claims)).toEqual([
      { id: "c2", claim: "named", who: "x", missing: "how", get: "the post" },
      {
        id: "c3",
        claim: "cited",
        who: null,
        missing: 'the passage cited for it is not in a.md: "nope"',
        get: null,
      },
    ]);
  });
});

describe("what a fetch hands in is checked", () => {
  test("a well-formed fetch has no problems", () => {
    expect(problems(fill())).toEqual([]);
  });

  test("every source needs an address a person can open, a day and a saved copy that was handed in", () => {
    expect(isSourceUrl("https://example.com/a?b=1")).toBe(true);
    for (const bad of [
      "",
      "example.com/a",
      "ftp://example.com/a",
      "file:///etc/passwd",
      "https://exa mple.com",
    ])
      expect(isSourceUrl(bad)).toBe(false);
    expect(problems(fill((d) => delete d.sources[0].url))).toContain(
      "sources[0] needs url: the http(s) address of the original source",
    );
    expect(problems(fill((d) => (d.sources[0].url = "from memory")))).toContain(
      "sources[0] needs url: the http(s) address of the original source",
    );
    expect(problems(fill((d) => (d.sources[0].retrieved_at = "yesterday")))).toContain(
      "sources[0] needs retrieved_at: the day it was fetched, as YYYY-MM-DD",
    );
    expect(problems(fill((d) => (d.sources[0].retrieved_at = "2026-02-31")))).toContain(
      "sources[0] needs retrieved_at: the day it was fetched, as YYYY-MM-DD",
    );
    expect(problems(fill((d) => (d.sources[0].snapshot = "page.html")))[0]).toContain(
      "sources[0] needs snapshot",
    );
    expect(problems(fill(), ["fill.json", "source-2.txt"])).toContain(
      "sources[0] names source-1.txt, which was not handed in",
    );
    expect(problems(fill((d) => (d.sources[1].snapshot = "source-1.txt")))).toContain(
      "sources[1]: source-1.txt is named by two sources; save each source to its own file",
    );
  });

  test("a passage is tied to a gap it was asked about and to a source; a recording needs the time", () => {
    expect(problems(fill((d) => (d.gaps[0].passages[0].source = "s9")))).toContain(
      "gaps[0].passages[0] needs source: the id of one of the sources, so the passage has an address",
    );
    expect(problems(fill((d) => delete d.gaps[0].passages[0].source))).toContain(
      "gaps[0].passages[0] needs source: the id of one of the sources, so the passage has an address",
    );
    expect(problems(fill((d) => (d.gaps[1].passages[0].where = "near the start")))).toContain(
      "gaps[1].passages[0]: a passage of a recording needs the time it starts at in where, like 3:31",
    );
    expect(problems(fill((d) => (d.gaps[1].passages[0].where = "1:02:03")))).toEqual([]);
    expect(problems(fill((d) => (d.gaps[0].passages[0].quote = " ")))).toContain(
      "gaps[0].passages[0] needs quote: the exact words of the source",
    );
    expect(problems(fill((d) => (d.gaps[0].id = "c9")))).toEqual([
      'gaps[0]: "c9" is not one of the gaps you were given',
      'gap "c2" is not answered; say filled or unfilled for every gap',
    ]);
    expect(problems(fill((d) => d.gaps.push(d.gaps[0])))).toContain(
      'gaps[2]: gap "c2" is answered twice',
    );
  });

  test("a gap marked filled carries a passage; an unfilled one carries its reason", () => {
    expect(problems(fill((d) => (d.gaps[0].passages = [])))).toContain(
      'gaps[0] ("c2") is marked filled and carries no passage; a gap with nothing fetched is unfilled',
    );
    expect(
      problems(
        fill(
          (d) =>
            (d.gaps[0] = { id: "c2", status: "unfilled", why: "no_access", note: "Paywalled." }),
        ),
      ),
    ).toEqual([]);
    expect(
      problems(fill((d) => (d.gaps[0] = { id: "c2", status: "unfilled", why: "lazy", note: "x" }))),
    ).toContain(
      'gaps[0] ("c2").why must be one of not_found, no_access, no_transcript, editorial, other',
    );
    expect(
      problems(fill((d) => (d.gaps[0] = { id: "c2", status: "unfilled", why: "editorial" }))),
    ).toContain('gaps[0] ("c2") needs a note: what you tried, or whose decision it is');
  });
});

describe("a passage is looked up in the saved copy of its source, not believed", () => {
  test("a passage that is there is kept in the saved copy's own characters; one that is not is rejected", () => {
    const doc = fill((d) => {
      // Re-wrapped by the agent: still the words of the page.
      d.gaps[0].passages[0].quote =
        "Every diff comes back to me   before it lands, because the slow part was never typing, it was deciding.";
      d.gaps[1].passages.push({
        source: "s2",
        quote: "Greenfield is where factories shine.",
        where: "4:10",
      });
    });
    const [c2, c3] = checkFill(doc, SNAPSHOTS, GAPS);
    expect(c2?.status).toBe("filled");
    expect(c2?.passages[0]?.quote).toBe(
      "Every diff comes back to me before it lands,\nbecause the slow part was never typing, it was deciding.",
    );
    expect(c2?.passages[0]?.source).toMatchObject({
      url: "https://news.example.com/item?id=1",
      retrieved_at: "2026-12-01",
      snapshot: "source-1.txt",
      snapshot_sha256: "a".repeat(64),
    });
    expect(c3?.status).toBe("filled");
    expect(c3?.passages).toHaveLength(1);
    expect(c3?.rejected).toEqual([
      {
        url: "https://video.example.com/watch?v=abc",
        snapshot: "source-2.txt",
        quote: "Greenfield is where factories shine.",
        why: "quote_not_in_saved_copy",
      },
    ]);
  });

  test("a gap whose every passage is rejected is a gap, whatever the agent called it", () => {
    const doc = fill((d) => {
      d.gaps[0].passages = [
        { source: "s1", quote: "He says humans stay in the loop forever.", where: "the comment" },
        { source: "s1", quote: "kit", where: "the comment" },
      ];
    });
    const [c2] = checkFill(doc, SNAPSHOTS, GAPS);
    expect(c2).toMatchObject({ status: "unfilled", why: "rejected", passages: [] });
    expect(c2?.rejected.map((r) => r.why)).toEqual(["quote_not_in_saved_copy", "quote_too_short"]);
    // The words exist in the other source's copy; that does not count for this one.
    const crossed = fill((d) => (d.gaps[0].passages[0].source = "s2"));
    expect(checkFill(crossed, SNAPSHOTS, GAPS)[0]?.status).toBe("unfilled");
  });

  test("the agent's own reason for an unfilled gap is kept; a gap it said nothing about has no result", () => {
    const doc = fill((d) => {
      d.gaps = [{ id: "c2", status: "unfilled", why: "no_transcript", note: "No captions." }];
    });
    expect(checkFill(doc, SNAPSHOTS, GAPS)).toMatchObject([
      { id: "c2", status: "unfilled", why: "no_transcript", note: "No captions." },
      { id: "c3", status: "unfilled", why: "no_result" },
    ]);
  });

  test("the material file holds only passages that held, each with its address, where, day and saved copy, and can be cited", () => {
    const outcomes = checkFill(fill(), SNAPSHOTS, GAPS);
    const about = { story: "a-story", round: 2, run_id: "run-1" };
    const text = renderFetched(about, outcomes) as string;
    expect(text).toContain("# Fetched material: story a-story, draft round 2");
    expect(text).toContain("The host did not open the sources itself.");
    expect(text).toContain("## c2: a commenter: Human in the loop is the future");
    expect(text).toContain("- Address: https://news.example.com/item?id=1");
    expect(text).toContain("- Where: comment by kit, 2026-11-30");
    expect(text).toContain("- At: 3:31, the speaker");
    expect(text).toContain("- Fetched: 2026-12-01");
    expect(text).toContain("- Saved copy: source-2.txt (sha256 bbbbbbbbbbbb)");
    expect(text).toContain(
      "> Every diff comes back to me before it lands,\n> because the slow part",
    );
    // The same bytes every time: a round that is run again attaches nothing new.
    expect(renderFetched(about, outcomes)).toBe(text);
    expect(quotedInMaterial(text, "because the slow part was never typing, it was deciding.")).toBe(
      true,
    );
    // Nothing held: nothing to attach.
    const none = fill((d) => {
      d.gaps = GAPS.map((g) => ({ id: g.id, status: "unfilled", why: "not_found", note: "No." }));
    });
    expect(renderFetched(about, checkFill(none, SNAPSHOTS, GAPS))).toBeNull();
  });
});

describe("the re-check of the gaps that got passages", () => {
  const FETCHED = "fetched-r1.md";
  const materials = [
    { name: "notes.md", text: "The notes name the loop and never say how it works.\n" },
    {
      name: FETCHED,
      text: renderFetched(
        { story: "s", round: 1, run_id: "r" },
        checkFill(fill(), SNAPSHOTS, GAPS),
      ) as string,
    },
  ];
  const before: CheckedClaim[] = [
    {
      id: "c1",
      claim: "kept",
      who: null,
      status: "explained",
      material: "notes.md",
      quote: "The notes name the loop",
      looked_in: ["notes.md"],
    },
    {
      id: "c2",
      claim: "Human in the loop is the future",
      who: "a commenter",
      status: "gap",
      why: "brief",
      missing: "no how",
      get: "the comment",
      looked_in: ["notes.md"],
    },
    {
      id: "c3",
      claim: "The brownfield exception",
      who: "a speaker",
      status: "gap",
      why: "brief",
      missing: "no example",
      looked_in: ["notes.md"],
    },
  ];
  const expected = { ids: ["c2", "c3"], materialNames: materials.map((m) => m.name) };

  test("it answers every gap that got passages, and no other claim", () => {
    const good = {
      schema: "bungo-recheck/v1",
      claims: [
        {
          id: "c2",
          status: "explained",
          material: `material/${FETCHED}`,
          quote: "Every diff comes back to me before it lands",
        },
        { id: "c3", status: "gap", missing: "It names brownfield and gives no example." },
      ],
    };
    expect(validateRecheck(good, expected)).toEqual([]);
    expect(validateRecheck({ ...good, claims: good.claims.slice(0, 1) }, expected)).toEqual([
      'gap "c3" is not answered; say explained or gap',
    ]);
    expect(
      validateRecheck(
        { ...good, claims: [...good.claims, { id: "c1", status: "gap", missing: "x" }] },
        expected,
      ),
    ).toContain('claims[2]: "c1" is not one of the gaps to re-check');
    expect(
      validateRecheck(
        {
          ...good,
          claims: [
            { id: "c2", status: "explained", material: "web.md", quote: "x" },
            good.claims[1],
          ],
        },
        expected,
      ),
    ).toContain('claims[0] ("c2") names "web.md", which is not part of the material');
    expect(
      validateRecheck({ ...good, claims: [good.claims[0], { id: "c3", status: "gap" }] }, expected),
    ).toContain('claims[1] ("c3") is still a gap and needs missing: what is still not said');
  });

  test("an answer is looked up like any claim of a brief: found, the gap is explained; not found, it stays a gap", () => {
    const after = applyRecheck(
      before,
      {
        claims: [
          {
            id: "c2",
            status: "explained",
            material: `material/${FETCHED}`,
            quote: "Every diff comes back to me before it lands",
          },
          {
            id: "c3",
            status: "explained",
            material: FETCHED,
            quote: "Brownfield means rewriting everything from scratch.",
          },
          // A claim that was never a gap is not the re-check's to change.
          { id: "c1", status: "gap", missing: "changed my mind" },
        ],
      },
      materials,
      FETCHED,
    );
    expect(after[0]).toEqual(before[0]);
    expect(after[1]).toMatchObject({
      id: "c2",
      status: "explained",
      material: FETCHED,
      quote: "Every diff comes back to me before it lands",
      looked_in: ["notes.md", FETCHED],
    });
    expect(after[2]).toMatchObject({
      id: "c3",
      status: "gap",
      why: "quote_not_found",
      material: FETCHED,
      looked_in: ["notes.md", FETCHED],
    });
    // Still a gap: the new reason is shown, and what to go and get is kept.
    const still = applyRecheck(
      before,
      { claims: [{ id: "c2", status: "gap", missing: "Still only the conclusion." }] },
      materials,
      FETCHED,
    );
    expect(still[1]).toMatchObject({
      status: "gap",
      why: "brief",
      missing: "Still only the conclusion.",
      get: "the comment",
    });
    expect(still[2]).toEqual(before[2]);
  });
});
