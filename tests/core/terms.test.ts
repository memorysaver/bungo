import { describe, expect, test } from "vite-plus/test";
import {
  bankTerm,
  TERM_BANK,
  TERM_CATEGORIES,
  termCategory,
  termText,
} from "../../src/core/terms.ts";

describe("the term bank: a vocabulary for naming a feeling, shipped in the CLI", () => {
  test("five categories, Traditional Chinese first with the English name alongside", () => {
    expect(TERM_CATEGORIES.map((c) => c.zh)).toEqual([
      "結構與節奏",
      "修辭手法",
      "視角與距離",
      "文字上的畫面感",
      "畫面美學",
    ]);
    for (const category of TERM_CATEGORIES) {
      expect(category.en).toMatch(/[a-z]/);
      expect(
        TERM_BANK.some((t) => t.category === category.id),
        category.id,
      ).toBe(true);
    }
    // Two categories are about a picture; the packet tells the writer what copy controls of them.
    expect(TERM_CATEGORIES.filter((c) => c.picture).map((c) => c.id)).toEqual([
      "text-on-image",
      "visual",
    ]);
  });

  test("every term has a stable unique id, both names, a plain meaning and hints", () => {
    const ids = TERM_BANK.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    const zh = TERM_BANK.map((t) => t.zh);
    expect(new Set(zh).size).toBe(zh.length);
    const en = TERM_BANK.map((t) => t.en.toLowerCase());
    expect(new Set(en).size).toBe(en.length);
    for (const term of TERM_BANK) {
      expect(term.id).toBe(`${term.category}/${term.id.split("/")[1]}`);
      expect(term.id).toMatch(/^[a-z-]+\/[a-z-]+$/);
      expect(term.zh).toMatch(/\p{Script=Han}/u);
      expect(term.en).toMatch(/^[A-Za-z][A-Za-z -]*$/);
      expect(term.meaning.trim()).not.toBe("");
      expect(term.meaning_en.trim()).not.toBe("");
      expect(term.hints.length).toBeGreaterThan(0);
      expect(termCategory(term.category)).toBeDefined();
      expect(bankTerm(term.id)).toBe(term);
      expect(termText(term)).toBe(`${term.zh} (${term.en})`);
    }
  });

  test("about five terms in each of the first four categories, ten to fourteen in the visual one", () => {
    const count = (id: string): number => TERM_BANK.filter((t) => t.category === id).length;
    for (const id of ["structure", "rhetoric", "stance", "text-on-image"])
      expect(count(id), id).toBeGreaterThanOrEqual(5);
    expect(count("visual")).toBeGreaterThanOrEqual(10);
    expect(count("visual")).toBeLessThanOrEqual(14);
  });

  test("the visual category has the owner's examples: 色調, 構圖, 景深, 光影, 動態", () => {
    const visual = TERM_BANK.filter((t) => t.category === "visual").map((t) => t.zh);
    for (const zh of ["色調", "構圖", "景深", "光影", "動態"]) expect(visual).toContain(zh);
  });

  test("names as their fields use them", () => {
    const named = (id: string) => {
      const term = bankTerm(id);
      return term ? termText(term) : undefined;
    };
    expect(named("structure/leaving-unsaid")).toBe("留白 (leaving things unsaid)");
    expect(named("rhetoric/metaphor")).toBe("比喻 (figurative comparison)");
    expect(named("rhetoric/hypophora")).toBe("提問 (hypophora)");
    expect(named("text-on-image/typographic-hierarchy")).toBe("文字層級 (typographic hierarchy)");
    expect(named("visual/visual-hierarchy")).toBe("視覺層次 (visual hierarchy)");
    expect(named("visual/lighting")).toBe("光影 (light and shadow)");
    expect(named("visual/film-language")).toBe("鏡頭語言 (shot language)");
    // A definition, not a rule about how to write (rule 19).
    expect(bankTerm("text-on-image/line-breaks")?.meaning_en).not.toMatch(
      /\bnot where\b|\bshould\b/,
    );
  });

  test("it names no genre, no hook type and no model", () => {
    const text = JSON.stringify({ TERM_CATEGORIES, TERM_BANK });
    expect(text).not.toMatch(/hook_type|claude|codex|gpt|opus|sonnet/i);
  });
});
