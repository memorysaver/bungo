/**
 * D-14: a relayed pick names an item by its text. The match is exact once
 * whitespace is normalized, and nothing else: no case folding, no part of a
 * text, nothing fuzzy.
 */
import { describe, expect, test } from "vite-plus/test";
import {
  contentPick,
  matchEditText,
  matchItemText,
  normalizeItemText,
} from "../../src/core/picks.ts";

describe("normalizeItemText", () => {
  test("trims and reads every run of whitespace as one space, line breaks and wide spaces included", () => {
    expect(normalizeItemText("  a\n\t b 　c\r\n")).toBe("a b c");
    expect(normalizeItemText("慢慢來，\n  別急 🙂")).toBe("慢慢來， 別急 🙂");
    expect(normalizeItemText(" \n ")).toBe("");
  });
});

describe("matchItemText", () => {
  const items = [
    "New video. Go watch.",
    "慢慢來，\n  別急",
    null,
    "Try it.\nThis week.",
    "Try it. This  week.",
  ];

  test("one item whose text reads the same apart from spacing is a match", () => {
    expect(matchItemText(items, "New video.  Go watch.")).toEqual({ kind: "match", index: 0 });
    expect(matchItemText(items, "慢慢來， 別急")).toEqual({ kind: "match", index: 1 });
  });

  test("another case, a part, a number or nothing is no match; an item without text is never matched", () => {
    for (const supplied of ["new video. go watch.", "New video.", "1", "", "  "])
      expect(matchItemText(items, supplied), supplied).toEqual({ kind: "none" });
    expect(matchItemText([null], "null")).toEqual({ kind: "none" });
  });

  test("two items with the same text are ambiguous", () => {
    expect(matchItemText(items, "Try it. This week.")).toEqual({
      kind: "ambiguous",
      indexes: [3, 4],
    });
  });
});

describe("matchEditText", () => {
  test("the item's text, then =, then the person's words, which are returned as given", () => {
    expect(matchEditText(["plain yes"], "plain  yes=直接說 yes\n不繞圈")).toEqual({
      kind: "match",
      index: 0,
      words: "直接說 yes\n不繞圈",
    });
  });

  test("an = inside the item's text or inside their words is found by the item's text", () => {
    expect(matchEditText(["a=b", "c"], "a=b=x = y")).toEqual({
      kind: "match",
      index: 0,
      words: "x = y",
    });
    expect(matchEditText(["c"], "c=x=y")).toEqual({ kind: "match", index: 0, words: "x=y" });
  });

  test("no =, or no words after it, is no words; a left side that is no item's text is no match", () => {
    expect(matchEditText(["c"], "c")).toEqual({ kind: "no_words" });
    expect(matchEditText(["c"], "c=  ")).toEqual({ kind: "no_words" });
    expect(matchEditText(["c"], "d=x")).toEqual({ kind: "none" });
  });

  test("two dividers that each name an item, or one that names two, are ambiguous", () => {
    expect(matchEditText(["a", "a=b"], "a=b=c")).toEqual({ kind: "ambiguous", indexes: [0, 1] });
    expect(matchEditText(["a", " a "], "a=x")).toEqual({ kind: "ambiguous", indexes: [0, 1] });
  });
});

test("contentPick records the text as given, and that it was matched by content", () => {
  expect(contentPick("慢慢來，\n  別急")).toEqual({
    text: "慢慢來，\n  別急",
    matched_by: "content",
  });
});
