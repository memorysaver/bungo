import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, test } from "vite-plus/test";
import type { LedgerRecord, PersonSource } from "../../src/core/next.ts";
import {
  effectsOf,
  matchEffects,
  parseTechnique,
  suggestionLines,
  suggestTechniques,
  type HistoryStory,
  type SuggestInput,
  type Technique,
  type TechniqueChoiceRecord,
  techniqueHistories,
} from "../../src/core/technique.ts";
import { FIXTURE } from "../helpers.ts";

const SEEDED = path.join(FIXTURE, "story-rules", "skills", "techniques");
const RELAYED: PersonSource = {
  kind: "relayed",
  channel: "relay",
  said_at: "chat",
  words_sha256: "0".repeat(64),
  recorded_by: "bungo-host",
};

function technique(skill: string, block: string): Technique {
  const { meta, problems } = parseTechnique(`---\nname: x\ntechnique:\n${block}\n---\n# body\n`);
  expect(problems).toEqual([]);
  return { skill, offered_by: ["shared:shared"], tree_sha256: `${skill.length}`.repeat(64), meta };
}

const STAKES = technique(
  "t/stakes",
  [
    "  title: Put the stake in the title",
    "  effects: click",
    "  fits: a cost is shown",
    "  not_for: a plain win",
    "  requires: the material shows the cost",
    "  evidence: verified",
    "  source: an article",
    "  clashes: upbeat | 不要負面",
  ].join("\n"),
);
const FRAMES = technique(
  "t/frames",
  [
    "  title: Three frames",
    "  effects: click",
    "  fits: one idea",
    "  not_for: only one frame is true",
    "  evidence: unconfirmed",
    "  source: an article",
  ].join("\n"),
);
const PROOF = technique(
  "t/proof",
  [
    "  title: Proof first",
    "  effects: hold, trust",
    "  fits: there is proof",
    "  not_for: no proof",
    "  evidence: verified",
    "  source: an article",
  ].join("\n"),
);
const CATALOG = [STAKES, FRAMES, PROOF];

function input(over: Partial<SuggestInput> = {}): SuggestInput {
  return {
    catalog: CATALOG,
    effects: ["click"],
    words: [],
    hasMaterial: true,
    history: [],
    ...over,
  };
}

let n = 0;
function choice(
  picked: Technique[],
  setAside: Technique[] = [],
  words = "my words",
): TechniqueChoiceRecord {
  const item = (t: Technique) => ({
    skill: t.skill,
    title: t.meta?.title ?? "",
    tree_sha256: t.tree_sha256 ?? "",
  });
  n += 1;
  return {
    type: "technique-choice",
    id: `technique-${n}`,
    effects: ["click"],
    offered: CATALOG.map(item),
    picked: picked.map(item),
    set_aside: setAside.map(item),
    words,
    source: RELAYED,
    recorded_at: `2026-12-0${n % 9}T00:00:00.000Z`,
  };
}

function round(id: string, num: number, skills: string[] | null): LedgerRecord {
  return {
    type: "draft",
    id,
    stage: "copy",
    round: num,
    runs: [],
    goal: { id: "g", sha256: "0", from: "story" },
    genre: null,
    modules: {
      research: false,
      outline: false,
      fact_check: false,
      fill: false,
      rewrite: false,
      series: false,
    },
    variants: ["v1"],
    ...(skills ? { techniques: { choice: "c", skills } } : {}),
    recorded_at: "2026-12-01T00:00:00.000Z",
  } as LedgerRecord;
}

describe("parseTechnique", () => {
  test("every seeded skill of the sample project is a technique with effects, fit, misfit, evidence and source", () => {
    const dirs = fs.readdirSync(SEEDED).sort();
    expect(dirs).toHaveLength(8);
    const effects = new Set<string>();
    for (const dir of dirs) {
      const text = fs.readFileSync(path.join(SEEDED, dir, "SKILL.md"), "utf8");
      const { meta, problems } = parseTechnique(text);
      expect(problems, dir).toEqual([]);
      expect(meta, dir).not.toBeNull();
      for (const e of meta?.effects ?? []) effects.add(e);
      expect(meta?.source).toContain("https://x.com/tuanle/status/2128215753988165962");
      expect(meta?.evidence.length).toBeGreaterThan(10);
      // Each one keeps the article's own words as its source text.
      expect(text).toContain("## Source text");
      expect(text).toMatch(/^> /m);
      // The guide's order: what to do, the effect, why, fits, does not fit, an example.
      const order = [
        "## What to do",
        "## The effect it helps",
        "## Why it works",
        "## When it fits",
        "## When it does not fit",
        "## Example",
      ].map((h) => text.indexOf(h));
      expect(
        order.every((at) => at > 0),
        dir,
      ).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    }
    expect([...effects].sort()).toEqual(["click", "hold", "join", "remember", "trust"]);
  });

  test("a file without a technique block is not a technique, and no problem", () => {
    expect(parseTechnique("---\nname: x\nmetadata:\n  axis: principles\n---\n# x\n")).toEqual({
      meta: null,
      problems: [],
    });
    expect(parseTechnique("# no front matter\n")).toEqual({ meta: null, problems: [] });
  });

  test("an incomplete or odd block is refused with every reason", () => {
    const { meta, problems } = parseTechnique(
      "---\ntechnique:\n  title: T\n  effects: Click, ok\n  color: red\n---\n",
    );
    expect(meta).toBeNull();
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.stringContaining('unknown key "color"'),
        expect.stringContaining('effect "Click" is not a name'),
        expect.stringContaining('"fits" is missing'),
        expect.stringContaining('"not_for" is missing'),
        expect.stringContaining('"evidence" is missing'),
        expect.stringContaining('"source" is missing'),
      ]),
    );
  });

  test("effects are a comma list, clashes a | list, quotes are taken off", () => {
    expect(STAKES.meta?.effects).toEqual(["click"]);
    expect(PROOF.meta?.effects).toEqual(["hold", "trust"]);
    expect(STAKES.meta?.clashes).toEqual(["upbeat", "不要負面"]);
    expect(STAKES.meta?.requires).toBe("the material shows the cost");
    expect(FRAMES.meta?.requires).toBeUndefined();
    const quoted = parseTechnique(
      '---\ntechnique:\n  title: "A: quoted"\n  effects: click\n  fits: f\n  not_for: n\n  evidence: e\n  source: s\n---\n',
    );
    expect(quoted.meta?.title).toBe("A: quoted");
  });
});

describe("effects", () => {
  test("the effects come from the techniques, in the order they first appear; bungo has no list", () => {
    expect(effectsOf(CATALOG)).toEqual([
      { name: "click", techniques: ["t/stakes", "t/frames"] },
      { name: "hold", techniques: ["t/proof"] },
      { name: "trust", techniques: ["t/proof"] },
    ]);
    expect(effectsOf([])).toEqual([]);
  });

  test("a named effect matches exactly once trimmed; anything else is unknown", () => {
    expect(matchEffects(CATALOG, [" click ", "trust", "click"])).toEqual({
      known: ["click", "trust"],
      unknown: [],
    });
    expect(matchEffects(CATALOG, ["Click", "share"])).toEqual({
      known: [],
      unknown: ["Click", "share"],
    });
  });
});

describe("suggestTechniques", () => {
  test("it offers only what helps the effect asked for, in the layers' order when nobody decided anything", () => {
    const result = suggestTechniques(input());
    expect(result.offered.map((s) => s.skill)).toEqual(["t/stakes", "t/frames"]);
    expect(result.ordered_by).toBe("layers");
    expect(result.offered.map((s) => s.rank)).toEqual([1, 2]);
    expect(result.offered[0]?.why_here).toContain("order the rules layers list it");
    expect(suggestTechniques(input({ effects: ["trust"] })).offered.map((s) => s.skill)).toEqual([
      "t/proof",
    ]);
    // The same input gives the same answer.
    expect(suggestTechniques(input())).toEqual(suggestTechniques(input()));
  });

  test("a clash phrase in the person's own words is a conflict, quoted as they wrote it; the technique is still offered", () => {
    const result = suggestTechniques(
      input({
        words: [
          { where: "your goal (what they take away)", text: "Keep it UPBEAT and short" },
          { where: "your feedback on round 1", text: "標題不要負面的" },
        ],
      }),
    );
    const stakes = result.offered.find((s) => s.skill === "t/stakes");
    expect(stakes?.conflicts).toEqual([
      {
        kind: "stated",
        where: "your goal (what they take away)",
        quote: "UPBEAT",
        phrase: "upbeat",
      },
      { kind: "stated", where: "your feedback on round 1", quote: "不要負面", phrase: "不要負面" },
    ]);
    expect(result.offered.find((s) => s.skill === "t/frames")?.conflicts).toEqual([]);
  });

  test("a technique that requires material is withheld while the story has none, with the reason", () => {
    const result = suggestTechniques(input({ hasMaterial: false }));
    expect(result.offered.map((s) => s.skill)).toEqual(["t/frames"]);
    expect(result.withheld).toEqual([
      expect.objectContaining({ skill: "t/stakes", code: "no_material", serves: ["click"] }),
    ]);
    expect(result.withheld[0]?.why).toContain("would promise what the piece cannot deliver");
  });

  test("a technique that is not locked or cannot be read is withheld, not offered", () => {
    const unlocked = { ...STAKES, tree_sha256: null };
    const broken: Technique = { ...FRAMES, meta: null, problem: "its entry file does not exist" };
    const result = suggestTechniques(input({ catalog: [unlocked, broken, PROOF] }));
    expect(result.offered).toEqual([]);
    expect(result.withheld.map((w) => [w.skill, w.code])).toEqual([
      ["t/stakes", "unavailable"],
      ["t/frames", "unavailable"],
    ]);
  });
});

describe("ranking from the person's own decisions", () => {
  test("picked again after a round used it, or accepted, moves up; set aside moves down; ties keep the layers' order", () => {
    const first = choice([FRAMES]);
    const second = choice([FRAMES], [STAKES], "frames worked, no stakes");
    const story: HistoryStory = {
      id: "s1",
      records: [first, round("d1", 1, ["t/frames"]), second] as LedgerRecord[],
    };
    const histories = techniqueHistories([story]);
    expect(histories.get("t/frames")?.kept).toHaveLength(1);
    expect(histories.get("t/stakes")?.set_aside).toHaveLength(1);
    const result = suggestTechniques(input({ history: [story] }));
    expect(result.ordered_by).toBe("history");
    expect(result.offered.map((s) => [s.skill, s.score])).toEqual([
      ["t/frames", 1],
      ["t/stakes", -1],
    ]);
    expect(result.offered[0]?.why_here).toContain(
      "You picked it again 1 time after a round used it (count +1).",
    );
    const stakes = result.offered[1];
    expect(stakes?.why_here).toContain("You set it aside 1 time before using it (count -1).");
    expect(stakes?.conflicts).toEqual([
      expect.objectContaining({ kind: "set-aside", quote: "frames worked, no stakes" }),
    ]);
  });

  test("an accepted round counts for every technique it used; setting one aside after use is a drop", () => {
    const pick = choice([STAKES, FRAMES]);
    const accept = {
      type: "acceptance",
      id: "acc-1",
      stage: "copy",
      draft: "d1",
      round: 1,
      variant: "v1",
      verbatim: "this one",
      bound_sha256: "0",
      output: "x",
      source: RELAYED,
      recorded_at: "2026-12-02T00:00:00.000Z",
    };
    const drop = choice([FRAMES], [STAKES], "the stake felt cheap");
    const story: HistoryStory = {
      id: "s1",
      records: [pick, round("d1", 1, ["t/stakes", "t/frames"]), accept, drop] as LedgerRecord[],
    };
    const h = techniqueHistories([story]);
    expect(h.get("t/stakes")?.accepted).toHaveLength(1);
    expect(h.get("t/stakes")?.dropped).toHaveLength(1);
    expect(h.get("t/frames")?.accepted).toHaveLength(1);
    expect(h.get("t/frames")?.kept).toHaveLength(1);
    const result = suggestTechniques(input({ history: [story] }));
    expect(result.offered.map((s) => [s.skill, s.score])).toEqual([
      ["t/frames", 2],
      ["t/stakes", 0],
    ]);
  });

  test("what the person said in feel after a round that used it is shown, never scored", () => {
    const reaction = {
      type: "reaction",
      id: "re-1",
      stage: "copy",
      draft: "d1",
      round: 1,
      words: "這個標題太嚇人了",
      direction: { from: "none" },
      source: RELAYED,
      recorded_at: "2026-12-02T00:00:00.000Z",
    };
    const story: HistoryStory = {
      id: "s1",
      records: [choice([STAKES]), round("d1", 1, ["t/stakes"]), reaction] as LedgerRecord[],
    };
    const result = suggestTechniques(input({ history: [story] }));
    const stakes = result.offered.find((s) => s.skill === "t/stakes");
    expect(stakes?.history.said.map((s) => s.words)).toEqual(["這個標題太嚇人了"]);
    expect(stakes?.score).toBe(0);
    // Nothing the person decided moved anything: the layers' order stands.
    expect(result.ordered_by).toBe("layers");
    expect(suggestionLines(result).join("\n")).toContain(
      'What you said after round 1 of s1, which used it: "這個標題太嚇人了"',
    );
  });

  test("a replay nobody confirmed is not the person's decision", () => {
    const replayed = {
      ...choice([], [STAKES]),
      source: {
        kind: "replay",
        channel: "file",
        said_at: "log",
        file_sha256: "0",
        recorded_by: "bungo-host",
      },
    };
    const h = techniqueHistories([{ id: "s1", records: [replayed] as unknown as LedgerRecord[] }]);
    expect(h.get("t/stakes")).toBeUndefined();
  });
});

describe("suggestionLines", () => {
  test("the recommendation comes first, says it is a suggestion only and why this order; then each technique; then what is withheld", () => {
    const lines = suggestionLines(
      suggestTechniques(
        input({
          catalog: [
            STAKES,
            FRAMES,
            {
              ...PROOF,
              meta: {
                ...(PROOF.meta as NonNullable<Technique["meta"]>),
                effects: ["click"],
                requires: "proof",
              },
            },
          ],
          hasMaterial: false,
          words: [{ where: "your goal (what they take away)", text: "upbeat" }],
        }),
      ),
    );
    expect(lines[0]).toBe("For the effect click, 1 technique principle fits: Three frames.");
    expect(lines[1]).toContain("in the order the rules layers list them");
    expect(lines[2]).toContain("These are suggestions only. Nothing is applied until you pick");
    const text = lines.join("\n");
    expect(text).toContain("1) Three frames   [t/frames]");
    expect(text).toContain("It does not fit when: only one frame is true");
    expect(text).toContain("Evidence: unconfirmed");
    expect(text).toContain("Source: an article");
    expect(text.indexOf("Withheld, not offered:")).toBeGreaterThan(text.indexOf("1) Three frames"));
    expect(text).toContain(
      "- Put the stake in the title   [t/stakes]: It needs this from the material",
    );
  });

  test("nothing to offer is said plainly", () => {
    expect(suggestionLines(suggestTechniques(input({ effects: ["share"] })))[0]).toBe(
      "No technique principle is offered for the effect share.",
    );
  });
});
