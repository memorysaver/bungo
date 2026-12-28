import { describe, expect, test } from "vite-plus/test";
import { aboutText, earlierWords } from "../../src/core/earlier.ts";
import type { LedgerRecord } from "../../src/core/next.ts";

const at = "2026-01-01T00:00:00.000Z";
const RELAY = { kind: "relayed", relayed_from: "chat", verbatim: "x", recorded_by: "agent" };
const round = (n: number) => ({
  type: "draft",
  id: `draft-${n}`,
  round: n,
  variants: ["v1", "v2"],
});
const reaction = (id: string, draft: string, words: string, more: object = {}) => ({
  type: "reaction",
  id,
  draft,
  words,
  direction: { from: "none" },
  source: RELAY,
  recorded_at: at,
  ...more,
});
const story = (...records: object[]) => ({ records: records as unknown as LedgerRecord[] });

describe("what the person said earlier about the piece (D-105)", () => {
  test("every reaction and acceptance, oldest first, without the one a step answers", () => {
    const words = earlierWords(
      story(
        round(1),
        reaction("reaction-1", "draft-1", "keep the opening", {
          direction: { from: "person", words: "shorter" },
        }),
        round(2),
        {
          type: "acceptance",
          id: "acceptance-1",
          draft: "draft-2",
          variant: "v1",
          verbatim: "",
          source: RELAY,
          recorded_at: at,
        },
        reaction("reaction-2", "draft-2", "the end is too neat"),
      ),
      "reaction-2",
    );
    expect(words.map((w) => [w.record, aboutText(w)])).toEqual([
      ["reaction-1", "Round 1: how it read (v1, v2)"],
      ["acceptance-1", "Round 2: they took v1 as the piece and passed over v2"],
    ]);
    expect(words[0]).toMatchObject({ words: "keep the opening", direction: { words: "shorter" } });
    expect(words[1]?.words).toBe("");
  });

  test("a replay nobody confirmed says where it comes from, and words of nobody are left out", () => {
    const words = earlierWords(
      story(
        round(1),
        reaction("reaction-1", "draft-1", "from an old chat", {
          source: { kind: "replay", said_at: "2025-12-01", said_in: "chat" },
        }),
        reaction("reaction-2", "gone", "about a round that is not on the ledger"),
      ),
      null,
    );
    expect(words).toHaveLength(1);
    expect(words[0]?.replayed_from).toBe("2025-12-01");
  });

  test("words about a rewrite name it, its style and its episode", () => {
    const words = earlierWords(
      story(
        round(1),
        { type: "rewrite", id: "rewrite-1", style: "storyboard", series: { id: "s", episode: 2 } },
        reaction("reaction-1", "draft-1", "slower", { rewrite: "rewrite-1" }),
      ),
      null,
    );
    expect(aboutText(words[0]!)).toBe(
      "Rewrite rewrite-1, in the style storyboard, episode 2: how it read",
    );
  });
});
