/**
 * The scoring standard: what a draft is judged against, and how a review that
 * scores against it is read.
 *
 * A standard belongs to the project, like routing. This module holds no
 * standard of its own: no default bars, no benchmark names, no thresholds.
 * The host reads the project's standard from its rules dir and passes it in;
 * a review that needs one and has none does not run.
 *
 * A standard is a list of bars. A bar says how good the copy has to be and
 * how a reviewer decides that. It never says how to build the copy: there are
 * no formulas, no templates and no fixed copy or hook types here.
 *
 * A data-backed bar (one that names an evidence source) is judged from real
 * fetched data only. The host does not take a reviewer's word for it: such a
 * bar passes only with evidence that points at a source the research run
 * recorded.
 */
import { abolishedKeys } from "./contracts.ts";
import { schemaProblems } from "./echo.ts";
import { digestJson } from "./digest.ts";
import { configError } from "./errors.ts";
import type { ContractId } from "./model.ts";
import type { PersonSource } from "./next.ts";
import type { ContentPick } from "./picks.ts";

export const STANDARD_SCHEMA = "bungo-scoring-standard/v1";

export const BAR_KINDS = ["craft", "performance", "other"] as const;
export type BarKind = (typeof BAR_KINDS)[number];

export interface Bar {
  id: string;
  /**
   * craft        judged against a named level of writing craft
   * performance  judged from real data about how comparable pieces did
   * other        anything else the project wants judged
   */
  kind: BarKind;
  /** What is judged, and against what. */
  description: string;
  /** When a reviewer counts the bar as passed. */
  pass: string;
  /**
   * Where the real data comes from. A bar that has one is data-backed and can
   * pass only with evidence; a performance bar always has one.
   */
  evidence_source?: string;
}

/** The part of a standard that agents are told and that work is bound to. */
export interface StandardView {
  schema: typeof STANDARD_SCHEMA;
  title: string;
  /** One line: why this standard suits the goal. */
  reason?: string;
  bars: Bar[];
}

export interface StandardTweak {
  bar: string;
  change: "dropped" | "pass_rewritten";
  /** What the person typed; relayed, their pass criterion, or for a dropped bar their reply. */
  verbatim: string;
}

/**
 * A standard chosen by a relay: the standard and each of its bars named by
 * its text, matched against the proposal the person was shown (D-14).
 */
export interface StandardPick extends ContentPick {
  bars: { bar: string; text: string; change: "kept" | "dropped" | "pass_rewritten" }[];
}

/** The project's standard as it is stored. Everything after `bars` is the record of how it was chosen. */
export interface ScoringStandard extends StandardView {
  origin?: {
    /** The setup run whose proposal the person chose from. */
    run_id: string;
    candidate: string;
    recommended: boolean;
    /** The independent review that passed the proposal before it was shown. */
    review_run_id: string;
    goal_ref: string;
  };
  tweaks?: StandardTweak[];
  /** Relayed: the standard and its bars as the person was shown them, named by their text. */
  picked?: StandardPick;
  /** What the person typed to choose it, or said and had relayed. */
  confirmation?: string;
  /** Typed at a terminal, or relayed word for word by the agent the person talks to. */
  source?: PersonSource;
  recorded_at?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

const BAR_ID = /^[a-z0-9][a-z0-9-]*$/;

export function isDataBacked(bar: Pick<Bar, "evidence_source">): boolean {
  return bar.evidence_source !== undefined;
}

function barsProblems(raw: unknown, at: string): string[] {
  if (!Array.isArray(raw) || raw.length === 0) return [`${at} must be a non-empty list of bars`];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const [i, bar] of raw.entries()) {
    const where = `${at}[${i}]`;
    if (!isRecord(bar)) {
      problems.push(`${where} is not an object`);
      continue;
    }
    const id = bar["id"];
    if (typeof id !== "string" || !BAR_ID.test(id))
      problems.push(`${where} needs an id of lowercase letters, digits and "-"`);
    else if (seen.has(id)) problems.push(`${where}: bar id "${id}" is used twice`);
    else seen.add(id);
    const kind = bar["kind"];
    if (typeof kind !== "string" || !(BAR_KINDS as readonly string[]).includes(kind))
      problems.push(`${where}.kind must be one of ${BAR_KINDS.join(", ")}`);
    if (!nonEmpty(bar["description"]))
      problems.push(`${where} needs a description: what is judged, and against what`);
    if (!nonEmpty(bar["pass"]))
      problems.push(`${where} needs pass: when a reviewer counts the bar as passed`);
    const source = bar["evidence_source"];
    if (source !== undefined && !nonEmpty(source))
      problems.push(`${where}.evidence_source, when given, says where the real data comes from`);
    if (kind === "performance" && !nonEmpty(source))
      problems.push(
        `${where}: a performance bar is judged from real data, so it needs evidence_source`,
      );
  }
  return problems;
}

function abolished(raw: unknown): string[] {
  return abolishedKeys(raw).map((w) => `${w}: fixed copy and hook types are abolished`);
}

/** Problems with a stored standard. Empty when it can be used. */
export function standardProblems(raw: unknown): string[] {
  if (!isRecord(raw)) return ["the standard is not a JSON object"];
  const problems: string[] = [];
  if (raw["schema"] !== STANDARD_SCHEMA) problems.push(`schema must be "${STANDARD_SCHEMA}"`);
  if (!nonEmpty(raw["title"])) problems.push("title is required");
  if (raw["reason"] !== undefined && typeof raw["reason"] !== "string")
    problems.push("reason, when given, is one line of text");
  problems.push(...barsProblems(raw["bars"], "bars"), ...abolished(raw));
  return problems;
}

/** Parse the project's standard. Throws a config error on anything odd; nothing is filled in. */
export function parseStandard(raw: unknown, where: string): ScoringStandard {
  const problems = standardProblems(raw);
  if (problems.length > 0) {
    throw configError(
      "invalid_standard",
      `${where} is not a usable scoring standard: ${problems.join("; ")}.`,
      problems,
    );
  }
  return raw as ScoringStandard;
}

function viewBar(bar: Bar): Bar {
  return {
    id: bar.id,
    kind: bar.kind,
    description: bar.description,
    pass: bar.pass,
    ...(bar.evidence_source !== undefined ? { evidence_source: bar.evidence_source } : {}),
  };
}

export function standardView(standard: StandardView): StandardView {
  return {
    schema: STANDARD_SCHEMA,
    title: standard.title,
    ...(standard.reason !== undefined ? { reason: standard.reason } : {}),
    bars: standard.bars.map(viewBar),
  };
}

/** Work scored against a standard is bound to this digest; changing a bar makes that work stale. */
export function standardDigest(standard: StandardView): string {
  return digestJson(standardView(standard));
}

// ---------------------------------------------------------------------------
// Proposing a standard: a recommended one and one or two alternatives
// ---------------------------------------------------------------------------

export const PROPOSAL_SCHEMA = "bungo-standard-proposal/v1";

export interface StandardCandidate {
  id: string;
  recommended?: boolean;
  title: string;
  /** One line: why this standard suits the goal. */
  reason: string;
  bars: Bar[];
}

export interface StandardProposal {
  schema: typeof PROPOSAL_SCHEMA;
  candidates: StandardCandidate[];
}

/** A reason is one line a person can read at a glance. */
export const MAX_REASON_LENGTH = 240;

/**
 * A proposal is one recommended standard and one or two alternatives, each
 * with a one-line reason. It is a candidate like any other: nothing in it is
 * the project's standard until a person chooses.
 */
export function validateStandardProposal(raw: unknown): string[] {
  if (!isRecord(raw)) return ["standard-proposal.json is not a JSON object"];
  const problems: string[] = [];
  problems.push(...schemaProblems(raw, PROPOSAL_SCHEMA));
  const candidates = raw["candidates"];
  if (!Array.isArray(candidates) || candidates.length < 2 || candidates.length > 3) {
    problems.push("candidates must hold one recommended standard and one or two alternatives");
  }
  const list = Array.isArray(candidates) ? candidates : [];
  const ids = new Set<string>();
  const shapes = new Set<string>();
  let recommended = 0;
  for (const [i, candidate] of list.entries()) {
    const at = `candidates[${i}]`;
    if (!isRecord(candidate)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const id = candidate["id"];
    if (typeof id !== "string" || !BAR_ID.test(id))
      problems.push(`${at} needs an id of lowercase letters, digits and "-"`);
    else if (ids.has(id)) problems.push(`${at}: id "${id}" is used twice`);
    else ids.add(id);
    if (candidate["recommended"] === true) recommended += 1;
    else if (candidate["recommended"] !== undefined && candidate["recommended"] !== false)
      problems.push(`${at}.recommended is true or false`);
    if (!nonEmpty(candidate["title"])) problems.push(`${at} needs a title`);
    const reason = candidate["reason"];
    if (!nonEmpty(reason)) problems.push(`${at} needs a one-line reason`);
    else if (/[\r\n]/.test(reason.trim()) || reason.trim().length > MAX_REASON_LENGTH)
      problems.push(`${at}.reason must be one line of at most ${MAX_REASON_LENGTH} characters`);
    const bars = barsProblems(candidate["bars"], `${at}.bars`);
    problems.push(...bars);
    if (bars.length === 0) {
      const shape = digestJson((candidate["bars"] as Bar[]).map(viewBar));
      if (shapes.has(shape)) problems.push(`${at} has the same bars as an earlier candidate`);
      shapes.add(shape);
    }
  }
  if (list.length > 0 && recommended !== 1)
    problems.push("exactly one candidate is marked recommended: true");
  problems.push(...abolished(raw));
  return problems;
}

/** Candidates in the order a person is shown them: the recommended one first. */
export function orderCandidates(candidates: readonly StandardCandidate[]): StandardCandidate[] {
  return [
    ...candidates.filter((c) => c.recommended === true),
    ...candidates.filter((c) => c.recommended !== true),
  ];
}

/**
 * Read a person's choice among the shown candidates: its number or its id,
 * optionally followed by more words. "none" chooses nothing. Null when the
 * answer is neither.
 */
export function parseStandardChoice(
  answer: string,
  shown: readonly StandardCandidate[],
): StandardCandidate | "none" | null {
  const word = (answer.trim().split(/\s+/)[0] ?? "").toLowerCase().replace(/[.,:;)]+$/, "");
  if (word === "none") return "none";
  if (/^\d+$/.test(word)) return shown[Number(word) - 1] ?? null;
  return shown.find((c) => c.id === word) ?? null;
}

/** Read a person's answer about one bar: Enter keeps it, "drop" leaves it out, anything else is their own pass criterion. */
export function parseBarAnswer(
  answer: string,
): { change: "keep" } | { change: "dropped" } | { change: "pass_rewritten"; pass: string } {
  const typed = answer.trim();
  if (typed === "") return { change: "keep" };
  if (typed.toLowerCase() === "drop") return { change: "dropped" };
  return { change: "pass_rewritten", pass: typed };
}

// ---------------------------------------------------------------------------
// Scoring a draft against the standard
// ---------------------------------------------------------------------------

export interface EvidenceItem {
  /** The source, exactly as the research run recorded it. */
  ref: string;
  /** What the fetched data shows. */
  shows: string;
}

export interface BarScore {
  bar: string;
  verdict: "pass" | "fail";
  notes: string;
  evidence?: EvidenceItem[];
}

/** Shape of a scored review's main output file, shown in the prompt. */
export const SCORED_REVIEW_HINT =
  '{"verdict":"pass|fail","reviewed":[{"role":"<only to give one of the roles you review a verdict of its own>","verdict":"pass|fail"}],"scores":[{"bar":"<bar id>","verdict":"pass|fail","notes":"<why, in terms of this draft>","evidence":[{"ref":"<a source ref exactly as the research records it>","shows":"<what that fetched data shows>"}]}],"findings":[{"target":"...","problem":"..."}],"cards":[{"target":"...","rewrite":"...","serves_goal":"<which confirmed goal the rewrite serves>"}]}';

/**
 * Shape problems of the scores in a review. Whether a bar really passes is a
 * separate question, answered by `judgeScores`.
 */
export function validateScores(raw: unknown, standard: StandardView): string[] {
  if (!isRecord(raw)) return [];
  const scores = raw["scores"];
  if (!Array.isArray(scores))
    return ["scores must be a list with one entry per bar of the scoring standard"];
  const problems: string[] = [];
  const known = new Set(standard.bars.map((b) => b.id));
  const seen = new Set<string>();
  for (const [i, score] of scores.entries()) {
    const at = `scores[${i}]`;
    if (!isRecord(score)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const bar = score["bar"];
    if (typeof bar !== "string" || !known.has(bar)) {
      problems.push(`${at}.bar is not a bar of the scoring standard`);
      continue;
    }
    if (seen.has(bar)) problems.push(`${at}: bar "${bar}" is scored twice`);
    seen.add(bar);
    if (score["verdict"] !== "pass" && score["verdict"] !== "fail")
      problems.push(`${at}.verdict must be pass or fail`);
    if (!nonEmpty(score["notes"])) problems.push(`${at} needs notes that say why`);
    const evidence = score["evidence"];
    if (evidence !== undefined) {
      if (!Array.isArray(evidence)) problems.push(`${at}.evidence must be a list`);
      else if (!evidence.every((e) => isRecord(e) && nonEmpty(e["ref"]) && nonEmpty(e["shows"])))
        problems.push(`${at}.evidence: each item needs ref (its source) and shows`);
    }
    if (raw["verdict"] === "pass" && score["verdict"] === "fail")
      problems.push(`${at}: the review says pass but bar "${bar}" failed`);
  }
  for (const bar of standard.bars) {
    if (!seen.has(bar.id)) problems.push(`bar "${bar.id}" of the scoring standard is not scored`);
  }
  return problems;
}

/** Source refs a research output records. Evidence may point at these and at nothing else. */
export function evidenceRefs(researchDocs: readonly unknown[]): string[] {
  const refs = new Set<string>();
  const take = (item: unknown): void => {
    if (isRecord(item) && nonEmpty(item["ref"])) refs.add(item["ref"].trim());
  };
  for (const doc of researchDocs) {
    if (!isRecord(doc)) continue;
    for (const finding of Array.isArray(doc["findings"]) ? doc["findings"] : []) {
      if (!isRecord(finding)) continue;
      for (const source of Array.isArray(finding["sources"]) ? finding["sources"] : [])
        take(source);
    }
    for (const example of Array.isArray(doc["examples"]) ? doc["examples"] : []) take(example);
  }
  return [...refs];
}

export interface BarResult {
  bar: string;
  kind: BarKind;
  /** What counts. */
  verdict: "pass" | "fail";
  /** What the reviewer said. It differs from `verdict` only when the host did not accept a pass. */
  reviewer_verdict: "pass" | "fail";
  notes: string;
  /** Evidence the host accepted: it points at a source the research recorded. */
  evidence: EvidenceItem[];
  /** True for a data-backed bar that has no accepted evidence. */
  lacks_evidence: boolean;
  /** Why the host did not accept the reviewer's pass. */
  host_note?: string;
}

export interface Judgement {
  verdict: "pass" | "fail";
  bars: BarResult[];
}

/**
 * Read a validated scored review. A data-backed bar passes only when the
 * reviewer passed it and cited evidence that points at a source the research
 * recorded; without that it fails, whatever the reviewer wrote. The review
 * passes only when the reviewer passed it and every bar passes.
 */
export function judgeScores(
  raw: unknown,
  standard: StandardView,
  allowedRefs: readonly string[],
): Judgement {
  const doc = isRecord(raw) ? raw : {};
  const scores = Array.isArray(doc["scores"]) ? doc["scores"] : [];
  const allowed = new Set(allowedRefs.map((r) => r.trim()));
  const bars: BarResult[] = standard.bars.map((bar) => {
    const score = scores.find((s) => isRecord(s) && s["bar"] === bar.id) as
      | Record<string, unknown>
      | undefined;
    const reviewer: "pass" | "fail" = score?.["verdict"] === "pass" ? "pass" : "fail";
    const cited = (Array.isArray(score?.["evidence"]) ? score["evidence"] : []).filter(
      (e): e is EvidenceItem => isRecord(e) && nonEmpty(e["ref"]) && nonEmpty(e["shows"]),
    );
    const accepted = cited
      .filter((e) => allowed.has(e.ref.trim()))
      .map((e) => ({ ref: e.ref.trim(), shows: e.shows }));
    const lacks = isDataBacked(bar) && accepted.length === 0;
    const result: BarResult = {
      bar: bar.id,
      kind: bar.kind,
      verdict: reviewer === "pass" && !lacks ? "pass" : "fail",
      reviewer_verdict: reviewer,
      notes: typeof score?.["notes"] === "string" ? score["notes"] : "",
      evidence: isDataBacked(bar) ? accepted : [],
      lacks_evidence: lacks,
    };
    if (!score) result.host_note = "The reviewer did not score this bar.";
    else if (lacks && reviewer === "pass") {
      result.host_note =
        cited.length === 0
          ? "No evidence was given. A data-backed bar cannot pass without real fetched data and its source."
          : "The evidence cited does not point at a source the research recorded, so it does not count. A data-backed bar cannot pass without real fetched data and its source.";
    }
    return result;
  });
  const verdict = doc["verdict"] === "pass" && bars.every((b) => b.verdict === "pass");
  return { verdict: verdict ? "pass" : "fail", bars };
}

/**
 * Who has to redo their work after a scored review.
 *
 * Start from what the reviewer said about each target (its own verdict in
 * `reviewed`, else the review's verdict). Then the scores decide two things
 * the reviewer cannot overrule: a draft fails when any bar fails, and the
 * research fails when a data-backed bar has no evidence, because that data
 * has to be fetched before the bar can be judged at all.
 */
export function scoredTargetVerdicts(
  stated: Readonly<Record<string, "pass" | "fail">>,
  judgement: Judgement,
  targets: readonly { role: string; contract: ContractId }[],
): Record<string, "pass" | "fail"> {
  const anyFailed = judgement.bars.some((b) => b.verdict === "fail");
  const lacksEvidence = judgement.bars.some((b) => b.lacks_evidence);
  const out: Record<string, "pass" | "fail"> = {};
  for (const target of targets) {
    let verdict = stated[target.role] ?? judgement.verdict;
    if (target.contract === "draft" && anyFailed) verdict = "fail";
    if (target.contract === "research" && lacksEvidence) verdict = "fail";
    out[target.role] = verdict;
  }
  if (judgement.verdict === "fail" && Object.values(out).every((v) => v === "pass")) {
    for (const target of targets) out[target.role] = "fail";
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sending a failed draft back with the notes
// ---------------------------------------------------------------------------

export interface RevisionNotes {
  schema: "bungo-revision-notes/v1";
  /** The ledger record of the review that did not pass. */
  review: string;
  reviewer_role: string;
  /** The attempt the notes are about. */
  previous_attempt: string;
  /** How many review rounds have failed so far, and the project's cap. */
  failed_rounds: number;
  max_rounds: number | null;
  failed_bars: {
    bar: string;
    kind: BarKind;
    description: string;
    pass: string;
    notes: string;
    host_note?: string;
  }[];
  passed_bars: string[];
  findings: unknown[];
  cards: unknown[];
}

/** The notes a rewrite packet carries: every failed bar with the reviewer's words, plus findings and cards. */
export function buildRevisionNotes(input: {
  review: string;
  reviewerRole: string;
  previousAttempt: string;
  failedRounds: number;
  maxRounds: number | null;
  scores: readonly BarResult[];
  standard: StandardView | null;
  doc: unknown;
}): RevisionNotes {
  const doc = isRecord(input.doc) ? input.doc : {};
  const bar = (id: string): Bar | undefined => input.standard?.bars.find((b) => b.id === id);
  return {
    schema: "bungo-revision-notes/v1",
    review: input.review,
    reviewer_role: input.reviewerRole,
    previous_attempt: input.previousAttempt,
    failed_rounds: input.failedRounds,
    max_rounds: input.maxRounds,
    failed_bars: input.scores
      .filter((s) => s.verdict === "fail")
      .map((s) => ({
        bar: s.bar,
        kind: s.kind,
        description: bar(s.bar)?.description ?? "",
        pass: bar(s.bar)?.pass ?? "",
        notes: s.notes,
        ...(s.host_note !== undefined ? { host_note: s.host_note } : {}),
      })),
    passed_bars: input.scores.filter((s) => s.verdict === "pass").map((s) => s.bar),
    findings: Array.isArray(doc["findings"]) ? doc["findings"] : [],
    cards: Array.isArray(doc["cards"]) ? doc["cards"] : [],
  };
}
