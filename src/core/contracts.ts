/**
 * What a worker hands back, and how the host decides whether to believe it.
 * Everything a worker writes is untrusted input. Nothing here reads files;
 * the host passes in what it found.
 */
import { posix } from "node:path";
import { type FileDigest, treeDigest } from "./digest.ts";
import { checkEcho, type EchoKind, echoProblems, schemaProblems } from "./echo.ts";
import { type ContractId, RESULT_FILE } from "./model.ts";

/**
 * One attempt of one packet, as the host dispatched it. The host binds what
 * the worker hands in to this itself; a worker is never asked to repeat it.
 */
export interface AttemptIdentity {
  run_id: string;
  round: number;
  attempt: number;
  nonce: string;
  package_sha256: string;
}

export function attemptId(identity: { run_id: string; round: number; attempt: number }): string {
  return `${identity.run_id}.r${identity.round}.a${identity.attempt}`;
}

export interface CandidateEntry {
  /** Path relative to the candidate dir, forward slashes. */
  path: string;
  type: "file" | "dir" | "symlink" | "other";
  size: number;
  /** Hard link count for files. */
  nlink: number;
  sha256?: string;
}

export interface CandidateRules {
  required: readonly string[];
  optional: readonly string[];
  maxFileBytes: number;
  maxFiles: number;
}

export const DEFAULT_CANDIDATE_LIMITS = { maxFileBytes: 5 * 1024 * 1024, maxFiles: 64 };

/**
 * The longest id an agent may give an item it hands in (a claim, a variant, a
 * direction, a gap): lowercase letters, digits and "-", starting with a letter
 * or a digit. Every validator and every prompt that names the limit uses this.
 */
export const MAX_ITEM_ID = 24;
export const ITEM_ID = new RegExp(`^[a-z0-9][a-z0-9-]{0,${MAX_ITEM_ID - 1}}$`);

/**
 * A text over its limit, said so that the next attempt can act on it: the
 * field, how long it is, and the limit. Lengths are counted as the host
 * counts them (JavaScript string length), so the number is the one checked.
 */
export function tooLong(at: string, length: number, max: number, why?: string): string {
  return `${at} is ${length} characters long; the limit is ${max}${why !== undefined ? ` (${why})` : ""}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function unsafePath(path: string): string | null {
  if (path === "" || path.includes("\0")) return "empty or contains NUL";
  if (path.includes("\\")) return "contains a backslash";
  if (path.startsWith("/") || /^[a-zA-Z]:/.test(path)) return "is absolute";
  const normal = posix.normalize(path);
  if (normal === ".." || normal.startsWith("../")) return "escapes the candidate dir";
  if (normal !== path) return "is not in normal form";
  return null;
}

/**
 * Check the listing of a candidate dir before anything in it is read as
 * content: no links, no special files, no path tricks, no unexpected files.
 */
export function verifyCandidate(
  entries: readonly CandidateEntry[],
  rules: CandidateRules,
): string[] {
  const problems: string[] = [];
  const allowed = new Set([RESULT_FILE, ...rules.required, ...rules.optional]);
  const files = entries.filter((e) => e.type !== "dir");
  if (files.length > rules.maxFiles)
    problems.push(`too many files (${files.length} > ${rules.maxFiles})`);
  for (const entry of entries) {
    const bad = unsafePath(entry.path);
    if (bad) {
      problems.push(`path "${entry.path}" ${bad}`);
      continue;
    }
    if (entry.type === "symlink") problems.push(`"${entry.path}" is a symlink`);
    else if (entry.type === "other") problems.push(`"${entry.path}" is not a regular file`);
    else if (entry.type === "dir") problems.push(`unexpected directory "${entry.path}"`);
    else {
      if (entry.nlink > 1) problems.push(`"${entry.path}" has more than one hard link`);
      if (entry.size > rules.maxFileBytes)
        problems.push(`"${entry.path}" is larger than ${rules.maxFileBytes} bytes`);
      if (!allowed.has(entry.path)) problems.push(`unexpected file "${entry.path}"`);
    }
  }
  const present = new Set(files.filter((e) => e.type === "file").map((e) => e.path));
  for (const path of [RESULT_FILE, ...rules.required]) {
    if (!present.has(path)) problems.push(`missing required file "${path}"`);
  }
  return problems;
}

/** Digest of the candidate, over the files the host hashed itself. result.json is not part of it. */
export function candidateDigest(entries: readonly CandidateEntry[]): string {
  const files: FileDigest[] = entries
    .filter((e) => e.type === "file" && e.path !== RESULT_FILE && e.sha256 !== undefined)
    .map((e) => ({ path: e.path, size: e.size, sha256: e.sha256 as string }));
  return treeDigest(files);
}

/**
 * What a worker writes last. Only `outcome` (and `blockers` when it is
 * blocked) is the worker's own; everything else is optional, because the
 * host binds the file to the attempt it dispatched (see `echo.ts`).
 */
export interface WorkerResult {
  outcome: "done" | "blocked" | "error";
  blockers?: string[];
  artifacts?: { path: string }[];
  /** Left from older prompts: advisory, never needed. */
  schema?: "bungo-worker-result/v1";
  run_id?: string;
  round?: number;
  attempt?: number;
  nonce?: string;
  package_sha256?: string;
}

/**
 * Read a worker's result.json. The host has already bound the candidate dir
 * to this attempt, so identity fields are not needed. When a result still
 * repeats them, one that names another run, round, attempt or package is
 * refused, and a digest or nonce copied with a slip is ignored with a note.
 */
export function checkResult(
  raw: unknown,
  expected: AttemptIdentity,
  present: readonly string[],
): { problems: string[]; notes: string[] } {
  if (!isRecord(raw)) return { problems: ["result.json is not a JSON object"], notes: [] };
  const problems: string[] = [...schemaProblems(raw, "bungo-worker-result/v1")];
  const notes: string[] = [];
  const echoes: [keyof AttemptIdentity, EchoKind, string][] = [
    ["run_id", "id", "another run"],
    ["round", "id", "another round"],
    ["attempt", "id", "another attempt"],
    ["nonce", "digest", "another attempt"],
    ["package_sha256", "digest", "another package"],
  ];
  for (const [key, kind, other] of echoes) {
    const check = checkEcho(key, raw[key], expected[key], kind, other);
    if (check.problem !== null) problems.push(check.problem);
    if (check.note !== null) notes.push(check.note);
  }
  if (raw["outcome"] !== "done" && raw["outcome"] !== "blocked" && raw["outcome"] !== "error") {
    problems.push("outcome must be done, blocked or error");
  }
  const artifacts = raw["artifacts"];
  if (artifacts !== undefined && artifacts !== null && !Array.isArray(artifacts))
    problems.push("artifacts must be a list when it is given (it may be left out)");
  else {
    for (const item of Array.isArray(artifacts) ? artifacts : []) {
      const path = isRecord(item) ? item["path"] : undefined;
      if (typeof path !== "string") problems.push("each artifact needs a path");
      else if (unsafePath(path)) problems.push(`artifact path "${path}" ${unsafePath(path)}`);
      else if (!present.includes(path))
        problems.push(`artifact "${path}" is not in the candidate dir`);
    }
  }
  return { problems, notes };
}

/** The problems of `checkResult` alone. */
export function validateResult(
  raw: unknown,
  expected: AttemptIdentity,
  present: readonly string[],
): string[] {
  return checkResult(raw, expected, present).problems;
}

/** Field names from the abolished fixed copy/hook type vocabularies. */
const ABOLISHED_KEYS = ["hook_type", "hook_types", "copy_type", "title_template", "hook_template"];

/** Find abolished fixed-type fields anywhere in a value. */
export function abolishedKeys(value: unknown, at = "$"): string[] {
  if (Array.isArray(value)) return value.flatMap((item, i) => abolishedKeys(item, `${at}[${i}]`));
  if (!isRecord(value)) return [];
  const out: string[] = [];
  for (const [key, inner] of Object.entries(value)) {
    if (ABOLISHED_KEYS.includes(key)) out.push(`${at}.${key}`);
    out.push(...abolishedKeys(inner, `${at}.${key}`));
  }
  return out;
}

/**
 * `goal_ref` may be left out: the host knows the goal it gave. One that names
 * another goal says the file was written for another piece.
 */
export function goalRefProblems(raw: Record<string, unknown>, goalId: string | null): string[] {
  if (goalId === null) return [];
  return echoProblems("goal_ref", raw["goal_ref"], goalId, "id", "another goal");
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

export interface ReviewTarget {
  role: string;
  attempt_id: string;
  tree_sha256: string;
}

export interface ReviewDoc {
  schema: "bungo-review/v1";
  verdict: "pass" | "fail";
  /** Each entry may carry its own verdict; without one the review's verdict applies to it. */
  reviewed: (ReviewTarget & { verdict?: "pass" | "fail" })[];
  findings: { target: string; problem: string }[];
  /** Rewrites offered by the reviewer. `serves_goal` is free text that says which confirmed goal it serves. */
  cards: { target: string; rewrite: string; serves_goal: string }[];
}

/**
 * What a review entry repeats about the work it reviewed. The host handed the
 * reviewer exactly these targets and binds the review to them itself, so an
 * entry needs no attempt id or tree digest; one that names another attempt or
 * another tree is refused, and a slip in copying the digest is ignored.
 */
export function reviewedEchoProblems(
  entry: Record<string, unknown>,
  target: ReviewTarget,
): string[] {
  return [
    ...echoProblems(
      `the review of "${target.role}": attempt_id`,
      entry["attempt_id"],
      target.attempt_id,
      "id",
      "a different attempt than the one it was given",
    ),
    ...echoProblems(
      `the review of "${target.role}": tree_sha256`,
      entry["tree_sha256"],
      target.tree_sha256,
      "digest",
      "a different candidate than the one it was given",
    ),
  ];
}

/**
 * A review counts only for the exact bytes the host gave it: the host binds
 * it to its targets. `reviewed` is optional; an entry names a target by role
 * only to give it a verdict of its own.
 */
export function validateReview(raw: unknown, targets: readonly ReviewTarget[]): string[] {
  if (!isRecord(raw)) return ["review.json is not a JSON object"];
  const problems: string[] = [...schemaProblems(raw, "bungo-review/v1")];
  if (raw["verdict"] !== "pass" && raw["verdict"] !== "fail")
    problems.push("verdict must be pass or fail");
  if (raw["reviewed"] !== undefined && raw["reviewed"] !== null && !Array.isArray(raw["reviewed"]))
    problems.push("reviewed must be a list when it is given (it may be left out)");
  const reviewed = Array.isArray(raw["reviewed"]) ? raw["reviewed"] : [];
  const own: unknown[] = [];
  for (const target of targets) {
    const hit = reviewed.find((r) => isRecord(r) && r["role"] === target.role);
    if (!isRecord(hit)) own.push(undefined);
    else {
      problems.push(...reviewedEchoProblems(hit, target));
      const verdict = hit["verdict"];
      if (verdict !== undefined && verdict !== "pass" && verdict !== "fail")
        problems.push(`the verdict on "${target.role}" must be pass or fail`);
      else if (verdict === "fail" && raw["verdict"] === "pass")
        problems.push(`the review says pass but fails "${target.role}"`);
      own.push(verdict);
    }
  }
  if (
    raw["verdict"] === "fail" &&
    own.length === targets.length &&
    own.length > 0 &&
    own.every((v) => v === "pass")
  )
    problems.push("the review says fail but passes everything it reviewed");
  const findings = raw["findings"];
  if (!Array.isArray(findings)) problems.push("findings must be a list");
  else if (raw["verdict"] === "fail" && findings.length === 0)
    problems.push("a failing review needs at least one finding");
  const cards = raw["cards"];
  if (cards !== undefined && !Array.isArray(cards)) problems.push("cards must be a list");
  for (const [i, card] of (Array.isArray(cards) ? cards : []).entries()) {
    if (!isRecord(card) || !nonEmpty(card["rewrite"])) problems.push(`cards[${i}] needs a rewrite`);
    else if (!nonEmpty(card["serves_goal"])) {
      problems.push(`cards[${i}] needs serves_goal: say which confirmed goal the rewrite serves`);
    }
  }
  for (const where of abolishedKeys(raw))
    problems.push(`${where}: fixed copy and hook types are abolished`);
  return problems;
}

/**
 * What a validated review says about each thing it reviewed: the entry's own
 * verdict when it gives one, else the review's verdict.
 */
export function statedTargetVerdicts(
  raw: unknown,
  targets: readonly ReviewTarget[],
): Record<string, "pass" | "fail"> {
  const doc = isRecord(raw) ? raw : {};
  const overall: "pass" | "fail" = doc["verdict"] === "pass" ? "pass" : "fail";
  const reviewed = Array.isArray(doc["reviewed"]) ? doc["reviewed"] : [];
  const out: Record<string, "pass" | "fail"> = {};
  for (const target of targets) {
    const hit = reviewed.find((r) => isRecord(r) && r["role"] === target.role);
    const own = isRecord(hit) ? hit["verdict"] : undefined;
    out[target.role] = own === "pass" || own === "fail" ? own : overall;
  }
  return out;
}

/**
 * A recommendation answers a "how should this be written" question so the
 * person does not have to: one default with its reason and sources, plus one
 * or two alternatives.
 */
export function validateRecommendations(raw: unknown, goalId: string | null): string[] {
  if (!isRecord(raw)) return ["recommendations.json is not a JSON object"];
  const problems: string[] = [];
  problems.push(...schemaProblems(raw, "bungo-recommendations/v1"));
  problems.push(...goalRefProblems(raw, goalId));
  const items = raw["items"];
  if (!Array.isArray(items) || items.length === 0) problems.push("items must be a non-empty list");
  for (const [i, item] of (Array.isArray(items) ? items : []).entries()) {
    const at = `items[${i}]`;
    if (!isRecord(item)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    if (!nonEmpty(item["question"])) problems.push(`${at} needs the question it answers`);
    if (!nonEmpty(item["serves_goal"])) problems.push(`${at} needs serves_goal`);
    const def = item["default"];
    if (!isRecord(def) || !nonEmpty(def["text"]) || !nonEmpty(def["rationale"])) {
      problems.push(`${at}.default needs text and rationale`);
    }
    const sources = item["sources"];
    const hasSources =
      Array.isArray(sources) &&
      sources.length > 0 &&
      sources.every((s) => isRecord(s) && nonEmpty(s["ref"]));
    if (!hasSources && !nonEmpty(item["no_data_reason"])) {
      problems.push(`${at} needs sources, or no_data_reason saying plainly that there is no data`);
    }
    const alternatives = item["alternatives"];
    if (!Array.isArray(alternatives) || alternatives.length < 1 || alternatives.length > 2) {
      problems.push(`${at} needs one or two alternatives`);
    } else if (
      !alternatives.every((a) => isRecord(a) && nonEmpty(a["text"]) && nonEmpty(a["rationale"]))
    ) {
      problems.push(`${at}.alternatives each need text and rationale`);
    }
  }
  for (const where of abolishedKeys(raw))
    problems.push(`${where}: fixed copy and hook types are abolished`);
  return problems;
}

function validateResearch(raw: unknown): string[] {
  if (!isRecord(raw)) return ["research.json is not a JSON object"];
  const problems: string[] = [];
  problems.push(...schemaProblems(raw, "bungo-research/v1"));
  const findings = raw["findings"];
  if (!Array.isArray(findings)) problems.push("findings must be a list");
  for (const [i, finding] of (Array.isArray(findings) ? findings : []).entries()) {
    if (!isRecord(finding) || !nonEmpty(finding["claim"]))
      problems.push(`findings[${i}] needs a claim`);
    else if (!Array.isArray(finding["sources"]))
      problems.push(`findings[${i}] needs a sources list (empty when there is none)`);
  }
  return [
    ...problems,
    ...abolishedKeys(raw).map((w) => `${w}: fixed copy and hook types are abolished`),
  ];
}

function validateDraft(raw: unknown, goalId: string | null): string[] {
  if (!isRecord(raw)) return ["draft.json is not a JSON object"];
  const problems: string[] = [];
  problems.push(...schemaProblems(raw, "bungo-draft/v1"));
  problems.push(...goalRefProblems(raw, goalId));
  if (!Array.isArray(raw["pieces"]) || raw["pieces"].length === 0)
    problems.push("pieces must be a non-empty list");
  return [
    ...problems,
    ...abolishedKeys(raw).map((w) => `${w}: fixed copy and hook types are abolished`),
  ];
}

export interface ContractContext {
  /** Id of the confirmed goal this stage works from, when the stage has one. */
  goalId: string | null;
  /** For review contracts: exactly what the reviewer was given. */
  reviewTargets: readonly ReviewTarget[];
}

/** Validate the main output file of a role against its contract. */
export function validateContract(
  contract: ContractId,
  raw: unknown,
  context: ContractContext,
): string[] {
  switch (contract) {
    case "research":
      return validateResearch(raw);
    case "draft":
      return validateDraft(raw, context.goalId);
    case "review":
      return validateReview(raw, context.reviewTargets);
    case "recommendations":
      return validateRecommendations(raw, context.goalId);
    case "generic":
      return isRecord(raw)
        ? abolishedKeys(raw).map((w) => `${w}: fixed copy and hook types are abolished`)
        : ["output is not a JSON object"];
  }
}

export interface TerminalObservation {
  /** hc's lifecycle state for the terminal's program, e.g. "live". */
  state: string;
  /** Status the agent reported about itself, or null when it reports none. */
  status: string | null;
}

/**
 * Decide what to do at collect time. The result file for this exact attempt
 * is the completion signal, so agents that report no status still complete.
 * A terminal saying "done" is never enough on its own.
 */
export function judgeCompletion(
  resultPresent: boolean,
  terminal: TerminalObservation | null,
): "collect" | "running" | "ended_without_result" {
  if (resultPresent) {
    return terminal !== null && terminal.state === "live" && terminal.status === "working"
      ? "running"
      : "collect";
  }
  if (terminal !== null && terminal.state !== "live") return "ended_without_result";
  return "running";
}
