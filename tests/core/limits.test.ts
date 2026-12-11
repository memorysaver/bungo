import { describe, expect, test } from "vite-plus/test";
import * as brief from "../../src/core/brief.ts";
import * as contracts from "../../src/core/contracts.ts";
import * as draft from "../../src/core/draft.ts";
import { type DraftStepId, draftStep } from "../../src/core/draft.ts";
import { rewriteStep } from "../../src/core/rewrite.ts";
import { seriesStep } from "../../src/core/series.ts";
import * as feedback from "../../src/core/feedback.ts";
import type { BriefEntry } from "../../src/core/feedback.ts";
import * as fill from "../../src/core/fill.ts";
import * as reframe from "../../src/core/reframe.ts";
import { LIMITS, type LimitPart, type LimitStep } from "../../src/core/limits.ts";
import { modulesOff } from "../../src/core/model.ts";
import {
  buildDraftPacket,
  buildFeelPacket,
  buildReframePacket,
  draftBounds,
  type PacketDraft,
  renderPrompt,
} from "../../src/core/packet.ts";

/**
 * Every number a validator holds handed-in work to, as its module exports it:
 * a MAX_ or MIN_ constant, or an object of numbers only (bounds like
 * BRIEF_BOUNDS, VARIANTS, DIRECTIONS). Read from the modules, so a new
 * constant is covered the day it is added.
 */
function numbersOf(value: unknown): number[] | null {
  if (typeof value === "number") return [value];
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const out: number[] = [];
  for (const inner of Object.values(value)) {
    const got = numbersOf(inner);
    if (got === null) return null;
    out.push(...got);
  }
  return out.length > 0 ? out : null;
}

const VALIDATOR_MODULES: Record<string, Record<string, unknown>> = {
  brief,
  draft,
  fill,
  feedback,
  contracts,
  reframe,
};

function validatorConstants(): { module: string; name: string; values: number[] }[] {
  const found: { module: string; name: string; values: number[] }[] = [];
  for (const [module, exports] of Object.entries(VALIDATOR_MODULES)) {
    for (const [name, value] of Object.entries(exports)) {
      if (!/^[A-Z][A-Z0-9_]*$/.test(name)) continue;
      const values = numbersOf(value);
      if (values === null) continue;
      if (typeof value === "number" && !/^(MAX|MIN)_/.test(name)) continue;
      found.push({ module, name, values });
    }
  }
  return found;
}

const GOAL = {
  id: "goal-1",
  answers: { audience: "readers", desired_action: "read it", takeaway: "one thing" },
  recorded_at: "2026-01-01T00:00:00.000Z",
};
const ENTRY: BriefEntry = {
  id: "e1",
  field: "rhetoric",
  text: "only what the sources say",
  quote: null,
  anchor: { description: "the sources", requires_source_quote: true },
};

/** The prompt one step would be given, asked for the parts listed. */
function promptFor(step: LimitStep, parts: readonly LimitPart[] = []): string {
  if (step === "feel") {
    const { packet } = buildFeelPacket({
      runId: "r",
      round: 1,
      attempt: 1,
      nonce: "n",
      story: "s",
      expectedRevision: 1,
      route: { kind: "claude", model: "m", effort: "e" },
      skills: [],
      topic: "t",
      genre: null,
      feel: {
        reaction: "x",
        round: 1,
        input: "words",
        words: "it reads flat",
        previous: "previous",
      },
      inputs: [],
      candidateDir: "c",
    });
    return renderPrompt(packet, "{}");
  }
  if (step === "reframe") {
    const parts = [{ part: "words", text: "make it grab people" }];
    const { packet } = buildReframePacket({
      runId: "r",
      round: 1,
      attempt: 1,
      nonce: "n",
      story: "s",
      expectedRevision: 1,
      route: { kind: "claude", model: "m", effort: "e" },
      skills: [],
      topic: "t",
      genre: null,
      reframe: {
        from: "feel",
        source: { kind: "feel", reaction: "x", round: 1 },
        input: "words",
        parts,
        bank: "terms",
      },
      inputs: [],
      candidateDir: "c",
    });
    return renderPrompt(packet, reframe.REFRAME_SHAPE);
  }
  const id: DraftStepId = step;
  const def = draftStep(id) ?? rewriteStep(id) ?? seriesStep(id);
  if (!def) throw new Error(`no step def for ${id}`);
  const shaped: PacketDraft = {
    round: 1,
    step: id,
    rounds: { used: 1, max: 2 },
    ...draftBounds(),
    modules: modulesOff(),
    material: [],
    ...(parts.includes("reader")
      ? {
          brief: {
            input: "brief",
            reader: { who: "w", knows: ["k"], takeaways: ["t"], basis: "b" },
            claims: [],
          },
        }
      : {}),
    ...(parts.includes("feedback") || parts.includes("rhetoric")
      ? { feedback: { input: "feedback", status: "confirmed" as const, entries: [ENTRY] } }
      : {}),
    ...(parts.includes("reframe")
      ? {
          reframe: {
            input: "reframe",
            terms: [
              {
                id: "r1",
                term_zh: "懸念",
                term_en: "suspense",
                category: "structure",
                picture: false,
                meaning: "m",
                quote: "grab",
                from: "feel" as const,
                origin: "bank" as const,
                bank_id: "structure/suspense",
                record: "reframe-1",
                term: "k1",
              },
            ],
          },
        }
      : {}),
    ...(id === "fill" ? { fill: { input: "gaps", gaps: [], today: "2026-01-01" } } : {}),
  };
  const { packet } = buildDraftPacket({
    runId: "r",
    round: 1,
    attempt: 1,
    nonce: "n",
    story: "s",
    step: def,
    expectedRevision: 1,
    route: { kind: "claude", model: "m", effort: "e" },
    hardRules: [],
    skills: [],
    goal: GOAL,
    topic: "t",
    genre: null,
    draft: shaped,
    inputs: [],
    reviewTargets: [],
    candidateDir: "c",
  });
  return renderPrompt(packet, def.shape);
}

describe("every hard limit the host checks is stated in the prompt, with its number", () => {
  test("every limit constant a validator exports is in the table, with the same numbers", () => {
    const constants = validatorConstants();
    // The scan finds what it should: if it found nothing, the test would prove nothing.
    expect(constants.map((c) => c.name)).toContain("MAX_CARD_LINE");
    expect(constants.map((c) => c.name)).toContain("BRIEF_BOUNDS");
    for (const constant of constants) {
      const limit = LIMITS.find((l) => l.name === constant.name);
      expect(limit, `${constant.module}.${constant.name} is not in LIMITS`).toBeDefined();
      expect(limit?.values, `${constant.name}: the table's numbers are not the constant's`).toEqual(
        constant.values,
      );
    }
  });

  test("the prompt of every step that is held to a limit states it, from the constant", () => {
    for (const limit of LIMITS) {
      for (const step of limit.steps) {
        const prompt = promptFor(step, limit.part !== undefined ? [limit.part] : []);
        expect(prompt, `${limit.name} is not in the ${step} prompt`).toContain(`- ${limit.text}`);
        for (const value of limit.values)
          expect(limit.text, `${limit.name}: ${value} is not in its line`).toContain(String(value));
      }
    }
  });

  test("a part a review is not asked for brings no limits of its own", () => {
    const plain = promptFor("review");
    for (const limit of LIMITS.filter((l) => l.part !== undefined && l.steps.includes("review")))
      expect(plain).not.toContain(limit.text);
  });

  test("the brief prompt states the card limit that rejected three real attempts in a row", () => {
    const prompt = promptFor("brief");
    expect(prompt).toContain("## Limits the host checks");
    expect(prompt).toContain(`at most ${brief.MAX_CARD_LINE} characters each`);
    expect(prompt).toContain("`basis` is two or three short sentences, not a paragraph.");
  });
});

describe("a rejection says the limit and the measured length", () => {
  test("an over-long reader.basis is reported with its length and the limit", () => {
    const basis = "x".repeat(brief.MAX_CARD_LINE + 143);
    const problems = brief.validateBrief(
      {
        schema: "bungo-brief/v1",
        goal_ref: "goal-1",
        reader: { who: "w", knows: ["k"], takeaways: ["t"], basis },
        claims: [],
      },
      { goalId: "goal-1", materialNames: [] },
    );
    expect(problems).toEqual([
      `reader.basis is ${basis.length} characters long; the limit is ${brief.MAX_CARD_LINE} (the brief is short)`,
    ]);
  });
});
