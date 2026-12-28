import { describe, expect, test } from "vite-plus/test";
import {
  composeRules,
  type LayerRules,
  parseLayer,
  setupRoute,
  setupRouteChoice,
} from "../../src/core/compose.ts";
import { BungoError } from "../../src/core/errors.ts";
import { ROLES, STAGE_MODEL } from "../../src/core/model.ts";
import type { HumanSource } from "../../src/core/next.ts";
import { buildSetupPacket, renderPrompt } from "../../src/core/packet.ts";
import {
  contradictionId,
  flagsFromCheck,
  flagStatuses,
  independentReview,
  mergeFlags,
  openContradictions,
  parseChoice,
  parseLogAnswer,
  SETUP_MODEL,
  setupModelProblems,
  setupTaskDef,
  skillsToCheck,
  validateSamples,
  validateVoiceCheck,
  validateVoiceLogProposal,
  type VoiceCheckRecord,
  voiceCheckCurrent,
  type VoiceLogEntry,
  voiceUpdateProposals,
} from "../../src/core/setup.ts";

const HUMAN: HumanSource = { kind: "human", channel: "tty", recorded_by: "bungo-host" };

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof BungoError) return error.code;
    throw error;
  }
  return "no error";
}

function shared(rest: Partial<LayerRules> = {}): LayerRules {
  return { schema: "bungo-layer/v1", layer: "shared", id: "shared", ...rest };
}

describe("model choice belongs to the project", () => {
  test("with no routing in any layer, no role of any stage has a route", () => {
    for (const stage of STAGE_MODEL) {
      for (const role of stage.roles)
        expect(composeRules([shared()], stage.id, role.id).route).toBeUndefined();
    }
    for (const role of ROLES) expect(setupRoute(shared(), role)).toBeUndefined();
  });

  test("the setup reviewer: setup.reviewer, then reviewer, then copy.reviewer; the setup writer: its own, then the reviewer's (D-109)", () => {
    const r = (model: string) => ({ kind: "claude", model, effort: "high" });
    const only = (routing: Record<string, ReturnType<typeof r>>) => shared({ routing });
    expect(setupRouteChoice(only({ "copy.reviewer": r("c") }), "reviewer")).toEqual({
      route: r("c"),
      key: "copy.reviewer",
    });
    expect(
      setupRouteChoice(only({ "copy.reviewer": r("c"), reviewer: r("b") }), "reviewer")?.key,
    ).toBe("reviewer");
    expect(
      setupRouteChoice(
        only({ "copy.reviewer": r("c"), reviewer: r("b"), "setup.reviewer": r("s") }),
        "reviewer",
      )?.key,
    ).toBe("setup.reviewer");
    // A placeholder is skipped as before; outline.reviewer is never a fallback.
    expect(
      setupRouteChoice(
        only({
          "setup.reviewer": { kind: "", model: "", effort: "" },
          "copy.reviewer": r("c"),
        }),
        "reviewer",
      )?.key,
    ).toBe("copy.reviewer");
    expect(setupRoute(only({ "outline.reviewer": r("o") }), "reviewer")).toBeUndefined();
    // The writer: setup.writer, writer, then what the setup reviewer would use; never copy.writer.
    const every = {
      "setup.writer": r("sw"),
      writer: r("w"),
      "setup.reviewer": r("s"),
      reviewer: r("b"),
      "copy.reviewer": r("c"),
      "copy.writer": r("cw"),
    };
    const keys: string[] = [];
    for (const left: Partial<typeof every> = { ...every }; ;) {
      const key = setupRouteChoice(shared({ routing: left }), "writer")?.key;
      if (key === undefined) break;
      keys.push(key);
      delete left[key as keyof typeof every];
    }
    expect(keys).toEqual(["setup.writer", "writer", "setup.reviewer", "reviewer", "copy.reviewer"]);
    expect(setupRoute(only({ "copy.writer": r("w") }), "writer")).toBeUndefined();
    expect(setupRoute(only({ "copy.researcher": r("x") }), "researcher")).toBeUndefined();
  });

  test("a route with a blank kind, model or effort is a config error, never filled in", () => {
    for (const spec of [
      { kind: "claude", model: "", effort: "high" },
      { kind: "claude", model: "m", effort: " " },
      { kind: "", model: "m", effort: "high" },
      { kind: "claude", effort: "high" },
    ]) {
      expect(code(() => parseLayer({ ...shared(), routing: { writer: spec } }, "x"))).toBe(
        "invalid_layer",
      );
    }
  });

  test("setup work is routed by the shared layer: setup.<role> first, then <role>", () => {
    const layer = shared({
      routing: {
        reviewer: { kind: "claude", model: "a", effort: "high" },
        "setup.reviewer": { kind: "codex", model: "b", effort: "medium" },
        writer: { kind: "claude", model: "a", effort: "high" },
      },
    });
    expect(setupRoute(layer, "reviewer")).toEqual({ kind: "codex", model: "b", effort: "medium" });
    expect(setupRoute(layer, "writer")).toEqual({ kind: "claude", model: "a", effort: "high" });
    expect(setupRoute(layer, "recommender")).toBeUndefined();
    expect(setupRoute(layer, "researcher")).toBeUndefined();
    expect(code(() => parseLayer(layer, "x"))).toBe("no error");
    // The roles that propose and review a scoring standard are routed the same way.
    expect(
      code(() =>
        parseLayer(
          shared({ routing: { "setup.researcher": { kind: "c", model: "m", effort: "e" } } }),
          "x",
        ),
      ),
    ).toBe("no error");
    expect(
      code(() =>
        parseLayer(
          shared({ routing: { "setup.trend-checker": { kind: "c", model: "m", effort: "e" } } }),
          "x",
        ),
      ),
    ).toBe("unknown_role");
  });
});

describe("setup tasks", () => {
  test("every task uses a role from the closed list, and sample lines are reviewed by another role", () => {
    expect(setupModelProblems(SETUP_MODEL)).toEqual([]);
    for (const task of SETUP_MODEL) expect(ROLES).toContain(task.role);
    expect(setupTaskDef("samples").role).not.toBe(setupTaskDef("samples-review").role);
    expect(setupTaskDef("voice-check").role).not.toBe("writer");
  });

  test("a setup model whose proposals are unreviewed, or reviewed by their own role, is rejected", () => {
    const samples = setupTaskDef("samples");
    const review = setupTaskDef("samples-review");
    expect(setupModelProblems([samples]).join()).toContain("no reviewing task");
    expect(setupModelProblems([samples, { ...review, role: "writer" }]).join()).toContain(
      "same role",
    );
  });

  test("task texts hold no sample wording and no fixed copy vocabulary", () => {
    const text = JSON.stringify(SETUP_MODEL);
    expect(text).not.toContain("hook_type");
    expect(text).not.toMatch(/question[- ]title|always a question/i);
  });

  test("a setup packet belongs to no story, writes only in its candidate dir and says it is a proposal", () => {
    const task = setupTaskDef("samples");
    const { packet } = buildSetupPacket({
      runId: "r1",
      round: 1,
      attempt: 1,
      nonce: "n",
      task,
      route: { kind: "claude", model: "m", effort: "high" },
      hardRules: [{ id: "h1", text: "A hard rule." }],
      skills: [],
      goal: {
        id: "setup-default-goal",
        answers: { audience: "Solo builders", desired_action: "Subscribe", takeaway: "One idea" },
        recorded_at: "2026-01-01T00:00:00.000Z",
      },
      inputs: [],
      reviewTargets: [],
      candidateDir: "attempts/r1-a1/candidate",
    });
    expect(packet).toMatchObject({
      story: null,
      stage: "setup",
      setup_task: "samples",
      role: "writer",
      permissions: { ledger_write: false, approval_write: false, publish: false },
      gates: [{ id: "independent-review", source: "core" }],
    });
    const prompt = renderPrompt(packet, task.shape);
    expect(prompt).toContain("project setup, task `samples`");
    expect(prompt).toContain("a proposal, never their words or their choice");
    expect(prompt).toContain("Solo builders");
    expect(prompt).toContain("(h1) A hard rule.");
    expect(prompt).toContain('{"pairs":[{"id":"p1"');
    expect(prompt).not.toContain("bungo-voice-samples/v1");
  });
});

describe("contrasting sample lines", () => {
  const pair = {
    id: "p1",
    says: "The video is out",
    a: { text: "New video. Go watch.", trait: "short and blunt" },
    b: { text: "We have just published a new video for you.", trait: "polite and full" },
  };
  const doc = (pairs: unknown[]): unknown => ({ schema: "bungo-voice-samples/v1", pairs });

  test("pairs need two different lines with two different traits", () => {
    expect(validateSamples(doc([pair]))).toEqual([]);
    expect(validateSamples(doc([])).join()).toContain("non-empty");
    expect(validateSamples(doc([pair, pair])).join()).toContain("used twice");
    expect(validateSamples(doc([{ ...pair, b: pair.a }])).join()).toContain("same text");
    expect(
      validateSamples(doc([{ ...pair, b: { text: "Other", trait: "Short  and BLUNT" } }])).join(),
    ).toContain("no contrast");
    expect(validateSamples(doc([{ ...pair, a: { text: "x" } }])).join()).toContain(
      "needs text and trait",
    );
    expect(validateSamples(doc([{ ...pair, hook_type: "question" }])).join()).toContain(
      "abolished",
    );
  });

  test("only a review from another run and another role, of exactly these bytes, counts", () => {
    const samples = {
      run_id: "s1",
      role: "writer" as const,
      attempt_id: "s1.r1.a1",
      tree_sha256: "T",
    };
    const target = { role: "writer", attempt_id: "s1.r1.a1", tree_sha256: "T" };
    const review = {
      run_id: "v1",
      role: "reviewer" as const,
      targets: [target],
      verdict: "pass" as const,
    };
    expect(independentReview(samples, [])).toBeNull();
    expect(independentReview(samples, [review])?.verdict).toBe("pass");
    expect(independentReview(samples, [{ ...review, run_id: "s1" }])).toBeNull();
    expect(independentReview(samples, [{ ...review, role: "writer" }])).toBeNull();
    expect(
      independentReview(samples, [{ ...review, targets: [{ ...target, tree_sha256: "OTHER" }] }]),
    ).toBeNull();
    expect(
      independentReview(samples, [{ ...review, targets: [{ ...target, attempt_id: "s0.r1.a1" }] }]),
    ).toBeNull();
    expect(
      independentReview(samples, [review, { ...review, run_id: "v2", verdict: "fail" }])?.verdict,
    ).toBe("fail");
  });

  test("a person's answer is a, b or neither; anything else is unclear", () => {
    expect(parseChoice("a")).toBe("a");
    expect(parseChoice("B, it sounds like me")).toBe("b");
    expect(parseChoice("neither")).toBe("skip");
    expect(parseChoice("")).toBe("skip");
    expect(parseChoice("both are fine")).toBeNull();
  });
});

describe("voice log", () => {
  let n = 0;
  const entry = (direction: string, at: string, source: unknown = HUMAN): VoiceLogEntry => ({
    id: `vl-${n++}`,
    kind: "feedback",
    direction,
    words: "w",
    origin: { run_id: "r", ref: "story/s/a" },
    confirmation: "yes",
    source: source as HumanSource,
    recorded_at: at,
  });

  test("a proposal may only point at words the host handed out", () => {
    const ok = {
      schema: "bungo-voice-log-proposal/v1",
      entries: [{ source_ref: "story/s/a1", direction: "shorter lines", note: "asked to shorten" }],
    };
    expect(validateVoiceLogProposal(ok, ["story/s/a1"])).toEqual([]);
    expect(validateVoiceLogProposal({ ...ok, entries: [] }, [])).toEqual([]);
    expect(validateVoiceLogProposal(ok, ["story/s/other"]).join()).toContain(
      "must be one of the refs",
    );
    expect(
      validateVoiceLogProposal({ ...ok, entries: [...ok.entries, ...ok.entries] }, [
        "story/s/a1",
      ]).join(),
    ).toContain("repeats");
    expect(
      validateVoiceLogProposal(
        { ...ok, entries: [{ source_ref: "story/s/a1", direction: " ", note: "n" }] },
        ["story/s/a1"],
      ).join(),
    ).toContain("needs a direction");
  });

  test("a voice update is proposed only from three entries pointing the same way", () => {
    const two = [entry("Shorter lines", "2026-01-02"), entry("shorter  lines", "2026-01-03")];
    expect(voiceUpdateProposals(two, null)).toEqual([]);
    const mixed = [...two, entry("warmer", "2026-01-04"), entry("more direct", "2026-01-05")];
    expect(voiceUpdateProposals(mixed, null)).toEqual([]);
    const three = [...mixed, entry("SHORTER LINES", "2026-01-06")];
    expect(voiceUpdateProposals(three, null)).toMatchObject([
      { direction: "Shorter lines", count: 3 },
    ]);
  });

  test("entries from before the voice was last confirmed do not count, nor do entries without a human source", () => {
    const entries = [
      entry("shorter lines", "2026-01-02"),
      entry("shorter lines", "2026-01-03"),
      entry("shorter lines", "2026-01-06"),
    ];
    expect(voiceUpdateProposals(entries, "2026-01-01")).toHaveLength(1);
    expect(voiceUpdateProposals(entries, "2026-01-02")).toEqual([]);
    expect(voiceUpdateProposals(entries, "2026-01-06")).toEqual([]);
    expect(
      voiceUpdateProposals(
        [...entries.slice(0, 2), entry("shorter lines", "2026-01-07", { kind: "agent" })],
        null,
      ),
    ).toEqual([]);
  });

  test("only yes, or a direction in the person's words, records an entry", () => {
    expect(parseLogAnswer("yes", "shorter lines")).toEqual({
      record: true,
      direction: "shorter lines",
    });
    expect(parseLogAnswer(" YES ", "x")).toEqual({ record: true, direction: "x" });
    expect(parseLogAnswer("direction: plainer words", "x")).toEqual({
      record: true,
      direction: "plainer words",
    });
    expect(parseLogAnswer("no", "x")).toEqual({ record: false });
    expect(parseLogAnswer("", "x")).toEqual({ record: false });
    expect(parseLogAnswer("sure, I guess", "x")).toEqual({ record: false });
  });
});

describe("contradictions between the voice and other skills", () => {
  const voice = {
    id: "v/voice",
    tree_sha256: "V1",
    texts: ["# Voice\n\nShort sentences. Plain\nwords.\n"],
  };
  const floor = {
    id: "p/floor",
    tree_sha256: "P1",
    texts: ["Explain every claim at full length.\n"],
  };
  const flag = {
    voice_sentence: "Short sentences.",
    other_skill: "p/floor",
    other_sentence: "Explain every claim at full length.",
    problem: "Short lines cannot explain every claim in full.",
    recommendation: "Let the principle win for factual claims.",
  };
  const check = (flags: unknown[], rest: Record<string, unknown> = {}): unknown => ({
    schema: "bungo-voice-check/v1",
    voice: { skill: "v/voice", tree_sha256: "V1" },
    flags,
    ...rest,
  });
  const expected = { voice, others: [floor] };

  test("a check counts only for the voice it was given, and a flag only when both quotes are really there", () => {
    expect(validateVoiceCheck(check([]), expected)).toEqual([]);
    expect(validateVoiceCheck(check([flag]), expected)).toEqual([]);
    expect(
      validateVoiceCheck(check([{ ...flag, voice_sentence: "Plain words." }]), expected),
    ).toEqual([]);
    // The voice may be left out, or named with a slip in its digest; another version of it is refused.
    expect(validateVoiceCheck(check([], { voice: undefined }), expected)).toEqual([]);
    expect(
      validateVoiceCheck(check([], { voice: { skill: "v/voice", tree_sha256: "V0" } }), expected),
    ).toEqual([]);
    expect(
      validateVoiceCheck(
        check([], { voice: { skill: "v/voice", tree_sha256: "a".repeat(64) } }),
        expected,
      ).join(),
    ).toContain("another version of the voice");
    expect(
      validateVoiceCheck(
        check([], { voice: { skill: "v/other", tree_sha256: voice.tree_sha256 } }),
        expected,
      ).join(),
    ).toContain("another voice");
    expect(
      validateVoiceCheck(check([{ ...flag, voice_sentence: "Always shout." }]), expected).join(),
    ).toContain("does not appear in the voice");
    expect(
      validateVoiceCheck(check([{ ...flag, other_sentence: "Never explain." }]), expected).join(),
    ).toContain('does not appear in "p/floor"');
    expect(
      validateVoiceCheck(check([{ ...flag, other_skill: "p/unknown" }]), expected).join(),
    ).toContain("not one of the skills");
    expect(validateVoiceCheck(check([{ ...flag, recommendation: "" }]), expected).join()).toContain(
      "needs a recommendation",
    );
  });

  const record = (flags = flagsFromCheck(check([flag]), "v/voice")): VoiceCheckRecord => ({
    schema: "bungo-voice-check-record/v1",
    voice: { skill: "v/voice", tree_sha256: "V1" },
    checked: [{ id: "p/floor", tree_sha256: "P1" }],
    run_id: "r",
    attempt_id: "r.r1.a1",
    recorded_at: "2026-01-01",
    flags,
  });
  const texts = { voice: voice.texts, others: { "p/floor": floor.texts } };
  const decision = (flagId: string, source: unknown = HUMAN) => ({
    flag_id: flagId,
    voice_skill: "v/voice",
    voice_sentence: flag.voice_sentence,
    other_skill: flag.other_skill,
    other_sentence: flag.other_sentence,
    verbatim: "Both stay.",
    source: source as HumanSource,
    recorded_at: "2026-01-02",
  });

  test("a flag is identified by its two sentences, whatever the spacing, and reported once", () => {
    const flags = flagsFromCheck(
      check([flag, { ...flag, voice_sentence: "Short   sentences." }]),
      "v/voice",
    );
    expect(flags).toHaveLength(1);
    expect(flags[0]?.id).toBe(
      contradictionId("v/voice", "Short sentences.", "p/floor", flag.other_sentence),
    );
    expect(flags[0]?.id).not.toBe(
      contradictionId("v/voice", "Shorter sentences.", "p/floor", flag.other_sentence),
    );
  });

  test("an undecided flag is open; a person's decision closes it and it stays closed", () => {
    const id = record().flags[0]?.id as string;
    expect(openContradictions(flagStatuses(record(), [], texts))).toHaveLength(1);
    expect(openContradictions(flagStatuses(record(), [decision(id)], texts))).toEqual([]);
    expect(
      openContradictions(flagStatuses(record(), [decision(id, { kind: "agent" })], texts)),
    ).toHaveLength(1);
    expect(flagStatuses(null, [], texts)).toEqual([]);
  });

  test("rewording either sentence ends the flag without a decision", () => {
    const reworded = { ...texts, voice: ["Shorter sentences where they fit."] };
    expect(flagStatuses(record(), [], reworded)[0]).toMatchObject({ live: false, decided: false });
    expect(openContradictions(flagStatuses(record(), [], reworded))).toEqual([]);
    expect(
      openContradictions(
        flagStatuses(record(), [], { ...texts, others: { "p/floor": ["Explain claims."] } }),
      ),
    ).toEqual([]);
  });

  test("a later check cannot make a live flag disappear", () => {
    const previous = flagStatuses(record(), [], texts);
    expect(mergeFlags(previous, [])).toHaveLength(1);
    expect(mergeFlags(previous, record().flags)).toHaveLength(1);
    const gone = flagStatuses(record(), [], { ...texts, voice: ["Other."] });
    expect(mergeFlags(gone, [])).toEqual([]);
  });

  test("a check is current only for the voice and the principles and route skills as locked now", () => {
    const locked = {
      "v/voice": { axis: "style" as const, tree_sha256: "V1" },
      "p/floor": { axis: "principles" as const, tree_sha256: "P1" },
      "v/look": { axis: "style" as const, tree_sha256: "L1" },
    };
    expect(skillsToCheck(locked, "v/voice")).toEqual([{ id: "p/floor", tree_sha256: "P1" }]);
    expect(voiceCheckCurrent(record(), locked, "v/voice")).toBe(true);
    expect(voiceCheckCurrent(null, locked, "v/voice")).toBe(false);
    expect(
      voiceCheckCurrent(
        record(),
        { ...locked, "v/voice": { axis: "style", tree_sha256: "V2" } },
        "v/voice",
      ),
    ).toBe(false);
    expect(
      voiceCheckCurrent(
        record(),
        { ...locked, "r/new": { axis: "route", tree_sha256: "R1" } },
        "v/voice",
      ),
    ).toBe(false);
  });
});
