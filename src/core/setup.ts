/**
 * Project setup with an agent's help.
 *
 * The person leads; an agent only assists. An agent's setup work is a work
 * packet like any other: it writes proposals into a candidate dir and nothing
 * else. What ends up in the project is only what the person confirmed at a
 * terminal, written by the host.
 *
 * Setup tasks:
 *   samples         a writer proposes pairs of contrasting sample lines
 *   samples-review  a reviewer, in its own run, reviews exactly those pairs;
 *                   the person sees the pairs only after this review passes
 *   voice-check     a reviewer compares the voice with the principles and
 *                   route skills and reports contradictions; it never picks a side
 *   voice-log       a recommender proposes voice-log entries from words the
 *                   person already said; the person confirms each one
 *   standard        a researcher proposes a recommended scoring standard and
 *                   one or two alternatives, each with a one-line reason
 *   standard-review a reviewer, in its own run, reviews exactly those
 *                   candidates; the person sees them only after it passes
 *
 * Setup is a project-level step, not a story stage. Its roles come from the
 * same closed list as every other role.
 */
import { abolishedKeys, type ReviewTarget } from "./contracts.ts";
import { digestJson } from "./digest.ts";
import type { Axis, RoleId, RoleKind } from "./model.ts";
import type { HumanSource } from "./next.ts";

/** Scope name used in routing keys (`setup.<role>`), labels and run ids. */
export const SETUP_SCOPE = "setup";

export const SETUP_TASKS = [
  "samples",
  "samples-review",
  "voice-check",
  "voice-log",
  "standard",
  "standard-review",
] as const;
export type SetupTaskId = (typeof SETUP_TASKS)[number];

export interface SetupTaskDef {
  id: SetupTaskId;
  role: RoleId;
  kind: RoleKind;
  /** What the task is for, used in the prompt. Process only: no sample wording here. */
  task: string;
  /** For review tasks: the setup tasks whose held candidate they review. */
  reviews: SetupTaskId[];
  /** Files the task must write into its candidate dir, besides result.json. */
  required: string[];
  optional: string[];
  /** Shape of the main output file, shown in the prompt. */
  shape: string;
}

export const SETUP_MODEL: readonly SetupTaskDef[] = [
  {
    id: "samples",
    role: "writer",
    kind: "content",
    task:
      "Help the person find the tone they like by showing contrasts, so they do not have to describe it from nothing. " +
      "Write pairs of sample lines. Both lines of a pair say the same thing to the audience in the project's default goal, " +
      "in two clearly different ways of speaking. Name how each line sounds in a few plain words. " +
      "Write only how it sounds: no pass or fail conditions, no layout, no ordering, no model names. " +
      "The person chooses; nothing you write is recorded as their choice.",
    reviews: [],
    required: ["samples.json"],
    optional: ["notes.md"],
    shape:
      '{"schema":"bungo-voice-samples/v1","pairs":[{"id":"p1","says":"<what both lines say>","a":{"text":"...","trait":"<how this line sounds, a few plain words>"},"b":{"text":"...","trait":"..."}}]}',
  },
  {
    id: "samples-review",
    role: "reviewer",
    kind: "review",
    task:
      "Review the sample pairs in your inputs as a reader who has not seen how they were written. " +
      "You run in your own context and you are never their author. Check that both lines of each pair say the same thing, " +
      "that they differ only in how they speak, that each trait describes its line honestly, that neither line is written " +
      "to look worse on purpose, and that nothing reads like a rule. Report findings; do not edit the pairs.",
    reviews: ["samples"],
    required: ["review.json"],
    optional: ["notes.md"],
    shape:
      '{"schema":"bungo-review/v1","verdict":"pass|fail","reviewed":[{"role":"...","attempt_id":"...","tree_sha256":"..."}],"findings":[{"target":"<pair id>","problem":"..."}],"cards":[]}',
  },
  {
    id: "voice-check",
    role: "reviewer",
    kind: "review",
    task:
      "Compare every sentence of the voice with the principles and route skills listed below. " +
      "You run in your own context and you wrote none of them. Report each contradiction: quote the voice sentence and the " +
      "other sentence exactly as they are written, say what the conflict is, and give one recommended way to resolve it. " +
      "Do not pick a side and do not edit anything: the person decides. Report an empty list when there is none.",
    reviews: [],
    required: ["voice-check.json"],
    optional: ["notes.md"],
    shape:
      '{"schema":"bungo-voice-check/v1","voice":{"skill":"<voice skill id>","tree_sha256":"<its tree sha256>"},"flags":[{"voice_sentence":"<exact quote from the voice>","other_skill":"<skill id>","other_sentence":"<exact quote from that skill>","problem":"...","recommendation":"..."}]}',
  },
  {
    id: "voice-log",
    role: "recommender",
    kind: "synthesis",
    task:
      "Read the person's recorded words in your inputs. For each thing they said that shows how they want the project to sound, " +
      "propose one voice-log entry: name the direction in a few plain words and point to the record it comes from. " +
      "Use the same wording for the same direction, and reuse an existing direction when one fits, so repeated feedback can be counted. " +
      "Propose nothing the person did not say. The person confirms each entry; nothing is recorded until they do.",
    reviews: [],
    required: ["voice-log.json"],
    optional: ["notes.md"],
    shape:
      '{"schema":"bungo-voice-log-proposal/v1","entries":[{"source_ref":"<a ref from person-words.json>","direction":"<a few plain words>","note":"<why these words point that way>"}]}',
  },
  {
    id: "standard",
    role: "researcher",
    kind: "content",
    task:
      "Propose what this project's copy should be scored against. The person is not expected to know the names of awards or benchmarks: finding them is your work. " +
      "From the goal below, propose one recommended scoring standard and one or two alternatives. Each is a short list of bars. " +
      "A craft bar names a level of writing craft by pointing at a recognised body of judged work that this kind of copy is held to. " +
      "A performance bar is judged from real data that can be fetched about how comparable pieces did, and says where that data comes from. " +
      "Give every bar a pass criterion a reviewer can decide, and give each standard one line that says why it suits this goal. " +
      "Name only benchmarks and data sources that exist and that you checked. Do not invent one, and do not state a number you did not fetch. " +
      "A standard says how good the copy has to be, never how to build it: no formulas, no templates, no fixed copy or hook types. " +
      "The person chooses; nothing you write is recorded as their choice.",
    reviews: [],
    required: ["standard-proposal.json"],
    optional: ["notes.md"],
    shape:
      '{"schema":"bungo-standard-proposal/v1","candidates":[{"id":"<short id>","recommended":true,"title":"...","reason":"<one line: why this suits the goal>","bars":[{"id":"<short id>","kind":"craft|performance|other","description":"<what is judged, and against what>","pass":"<when a reviewer counts it as passed>","evidence_source":"<only for data-backed bars: where the real data is fetched from>"}]},{"id":"<short id>","title":"...","reason":"...","bars":["..."]}]}',
  },
  {
    id: "standard-review",
    role: "reviewer",
    kind: "review",
    task:
      "Review the proposed scoring standards in your inputs as a reader who has not seen how they were written. " +
      "You run in your own context and you are never their author. For each candidate check that it suits the goal below, " +
      "that a reviewer could decide every bar from its pass criterion, that each benchmark or data source it names exists and is described honestly, " +
      "that a data-backed bar names a source real data can be fetched from, that its one-line reason is true of it, " +
      "and that nothing in it is a formula, a template or a fixed copy or hook type. " +
      "Pass only when the person could safely choose any of the candidates. Report findings; do not edit them.",
    reviews: ["standard"],
    required: ["review.json"],
    optional: ["notes.md"],
    shape:
      '{"schema":"bungo-review/v1","verdict":"pass|fail","reviewed":[{"role":"...","attempt_id":"...","tree_sha256":"..."}],"findings":[{"target":"<candidate id>","problem":"..."}],"cards":[]}',
  },
];

export function isSetupTask(value: string): value is SetupTaskId {
  return (SETUP_TASKS as readonly string[]).includes(value);
}

export function setupTaskDef(
  id: SetupTaskId,
  model: readonly SetupTaskDef[] = SETUP_MODEL,
): SetupTaskDef {
  return model.find((t) => t.id === id) as SetupTaskDef;
}

/** Roles that do setup work. Routing keys `setup.<role>` are valid for these only. */
export function setupRoles(model: readonly SetupTaskDef[] = SETUP_MODEL): RoleId[] {
  return [...new Set(model.map((t) => t.role))];
}

/** Structural rules of the setup model. Proposals a person will be shown need a review by another role. */
export function setupModelProblems(model: readonly SetupTaskDef[]): string[] {
  const problems: string[] = [];
  for (const task of model) {
    if (task.kind === "content") {
      const reviewers = model.filter((t) => t.kind === "review" && t.reviews.includes(task.id));
      if (reviewers.length === 0) problems.push(`${task.id}: content task has no reviewing task`);
      for (const reviewer of reviewers) {
        if (reviewer.role === task.role)
          problems.push(`${task.id}: "${reviewer.id}" reviews it with the same role`);
      }
    }
    if (task.reviews.includes(task.id)) problems.push(`${task.id}: a task cannot review itself`);
  }
  return problems;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** Whitespace-insensitive form of a sentence, used to compare and to find quotes. */
export function squash(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------
// Contrasting sample lines
// ---------------------------------------------------------------------------

export interface SampleLine {
  text: string;
  /** How the line sounds, in a few plain words. Becomes the direction when the person picks it. */
  trait: string;
}

export interface SamplePair {
  id: string;
  /** What both lines say. */
  says: string;
  a: SampleLine;
  b: SampleLine;
}

export interface SamplesDoc {
  schema: "bungo-voice-samples/v1";
  pairs: SamplePair[];
}

export const MAX_SAMPLE_PAIRS = 12;

export function validateSamples(raw: unknown): string[] {
  if (!isRecord(raw)) return ["samples.json is not a JSON object"];
  const problems: string[] = [];
  if (raw["schema"] !== "bungo-voice-samples/v1")
    problems.push('schema must be "bungo-voice-samples/v1"');
  const pairs = raw["pairs"];
  if (!Array.isArray(pairs) || pairs.length === 0) {
    problems.push("pairs must be a non-empty list");
  } else if (pairs.length > MAX_SAMPLE_PAIRS) {
    problems.push(`at most ${MAX_SAMPLE_PAIRS} pairs; a person has to read them all`);
  }
  const seen = new Set<string>();
  for (const [i, pair] of (Array.isArray(pairs) ? pairs : []).entries()) {
    const at = `pairs[${i}]`;
    if (!isRecord(pair)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    if (!nonEmpty(pair["id"])) problems.push(`${at} needs an id`);
    else if (seen.has(pair["id"])) problems.push(`${at}: id "${pair["id"]}" is used twice`);
    else seen.add(pair["id"]);
    if (!nonEmpty(pair["says"])) problems.push(`${at} needs says: what both lines say`);
    const lines: SampleLine[] = [];
    for (const side of ["a", "b"] as const) {
      const line = pair[side];
      if (!isRecord(line) || !nonEmpty(line["text"]) || !nonEmpty(line["trait"]))
        problems.push(`${at}.${side} needs text and trait`);
      else lines.push({ text: line["text"], trait: line["trait"] });
    }
    const [a, b] = lines;
    if (a && b) {
      if (squash(a.text) === squash(b.text)) problems.push(`${at}: both lines are the same text`);
      if (directionKey(a.trait) === directionKey(b.trait))
        problems.push(`${at}: both lines carry the same trait, so the pair shows no contrast`);
    }
  }
  for (const where of abolishedKeys(raw))
    problems.push(`${where}: fixed copy and hook types are abolished`);
  return problems;
}

/** One run that reviewed other runs, as far as independence is concerned. */
export interface ReviewOfRun {
  run_id: string;
  role: RoleId;
  targets: readonly ReviewTarget[];
  verdict: "pass" | "fail";
}

/**
 * The latest independent review of exactly this candidate, or null.
 * A review counts only when it comes from a different run and a different
 * role than the author, and names the candidate's attempt and bytes.
 */
export function independentReview<R extends ReviewOfRun>(
  candidate: { run_id: string; role: RoleId; attempt_id: string; tree_sha256: string },
  reviews: readonly R[],
): R | null {
  const counted = reviews.filter(
    (r) =>
      r.run_id !== candidate.run_id &&
      r.role !== candidate.role &&
      r.targets.some(
        (t) => t.attempt_id === candidate.attempt_id && t.tree_sha256 === candidate.tree_sha256,
      ),
  );
  return counted[counted.length - 1] ?? null;
}

/** Read a person's answer to "a, b or neither". Null when it is none of them. */
export function parseChoice(answer: string): "a" | "b" | "skip" | null {
  const word = (answer.trim().split(/\s+/)[0] ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (answer.trim() === "" || word === "neither" || word === "skip") return "skip";
  if (word === "a" || word === "b") return word;
  return null;
}

// ---------------------------------------------------------------------------
// Voice log
// ---------------------------------------------------------------------------

export interface VoiceLogEntry {
  id: string;
  /** "choice": the person picked a sample line. "feedback": something they said elsewhere. */
  kind: "choice" | "feedback";
  /** Which way the entry points, in a few plain words, as the person confirmed it. */
  direction: string;
  /** The line the person picked, or the words they said, unedited. */
  words: string;
  origin: {
    /** The setup run whose proposal this entry came from. */
    run_id: string;
    /** For choices: the pair, the side picked, and the review run that passed the pairs. */
    pair?: string;
    chosen?: "a" | "b";
    review_run_id?: string;
    /** For feedback: the record the words come from. */
    ref?: string;
  };
  /** The proposing agent's note. Never the person's words. */
  agent_note?: string;
  /** What the person typed to confirm the entry. */
  confirmation: string;
  source: HumanSource;
  recorded_at: string;
}

export interface VoiceLogFile {
  schema: "bungo-voice-log/v1";
  entries: VoiceLogEntry[];
}

/** A voice update is proposed only when this many entries point the same way. */
export const VOICE_UPDATE_THRESHOLD = 3;

/** Two directions are the same when they read the same apart from case and spacing. */
export function directionKey(direction: string): string {
  return squash(direction).toLowerCase();
}

export interface VoiceUpdateProposal {
  direction: string;
  count: number;
  entries: string[];
}

/**
 * Directions that enough confirmed entries point to since the voice was last
 * confirmed. Below the threshold nothing is proposed. Confirming the voice
 * again, changed or not, answers the proposal and starts the count over.
 */
export function voiceUpdateProposals(
  entries: readonly VoiceLogEntry[],
  since: string | null,
  threshold: number = VOICE_UPDATE_THRESHOLD,
): VoiceUpdateProposal[] {
  const groups = new Map<string, VoiceUpdateProposal>();
  for (const entry of entries) {
    if (entry.source?.kind !== "human") continue;
    if (since !== null && entry.recorded_at <= since) continue;
    const key = directionKey(entry.direction);
    const group = groups.get(key) ?? { direction: entry.direction, count: 0, entries: [] };
    group.count += 1;
    group.entries.push(entry.id);
    groups.set(key, group);
  }
  return [...groups.values()].filter((g) => g.count >= threshold);
}

export interface VoiceLogProposal {
  source_ref: string;
  direction: string;
  note: string;
}

export const MAX_DIRECTION_LENGTH = 80;

/** A proposal may only point at words the host handed out; it cannot bring its own. */
export function validateVoiceLogProposal(raw: unknown, allowedRefs: readonly string[]): string[] {
  if (!isRecord(raw)) return ["voice-log.json is not a JSON object"];
  const problems: string[] = [];
  if (raw["schema"] !== "bungo-voice-log-proposal/v1")
    problems.push('schema must be "bungo-voice-log-proposal/v1"');
  const entries = raw["entries"];
  if (!Array.isArray(entries)) problems.push("entries must be a list (empty when there is none)");
  const seen = new Set<string>();
  for (const [i, entry] of (Array.isArray(entries) ? entries : []).entries()) {
    const at = `entries[${i}]`;
    if (!isRecord(entry)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const ref = entry["source_ref"];
    if (!nonEmpty(ref) || !allowedRefs.includes(ref)) {
      problems.push(`${at}.source_ref must be one of the refs in person-words.json`);
      continue;
    }
    if (!nonEmpty(entry["direction"])) problems.push(`${at} needs a direction`);
    else if (entry["direction"].length > MAX_DIRECTION_LENGTH)
      problems.push(`${at}.direction is longer than ${MAX_DIRECTION_LENGTH} characters`);
    else {
      const key = `${ref}\n${directionKey(entry["direction"])}`;
      if (seen.has(key)) problems.push(`${at} repeats an earlier entry`);
      seen.add(key);
    }
    if (!nonEmpty(entry["note"])) problems.push(`${at} needs a note`);
  }
  return problems;
}

/** Read a person's answer to a proposed entry. Anything but "yes" or "direction: ..." skips it. */
export function parseLogAnswer(
  answer: string,
  proposed: string,
): { record: true; direction: string } | { record: false } {
  const typed = answer.trim();
  if (typed.toLowerCase() === "yes") return { record: true, direction: proposed };
  const own = /^direction:\s*(\S.*)$/i.exec(typed);
  if (own?.[1] !== undefined) return { record: true, direction: own[1].trim() };
  return { record: false };
}

// ---------------------------------------------------------------------------
// Contradictions between the voice and principles or route skills
// ---------------------------------------------------------------------------

export interface SkillText {
  id: string;
  tree_sha256: string;
  /** Text of the skill's markdown files, as the host read them. */
  texts: string[];
}

export interface VoiceCheckFlag {
  /** Identity of the pair of sentences. It changes when either wording changes. */
  id: string;
  voice_sentence: string;
  other_skill: string;
  other_sentence: string;
  problem: string;
  /** The reviewer's suggestion. The person decides. */
  recommendation: string;
}

export interface VoiceCheckRecord {
  schema: "bungo-voice-check-record/v1";
  voice: { skill: string; tree_sha256: string };
  /** The principles and route skills the voice was compared with. */
  checked: { id: string; tree_sha256: string }[];
  run_id: string;
  attempt_id: string;
  recorded_at: string;
  flags: VoiceCheckFlag[];
}

export interface VoiceCheckDecision {
  flag_id: string;
  voice_skill: string;
  voice_sentence: string;
  other_skill: string;
  other_sentence: string;
  /** The person's decision, in their own words. */
  verbatim: string;
  source: HumanSource;
  recorded_at: string;
}

export interface VoiceCheckDecisionFile {
  schema: "bungo-voice-check-decisions/v1";
  decisions: VoiceCheckDecision[];
}

export function contradictionId(
  voiceSkill: string,
  voiceSentence: string,
  otherSkill: string,
  otherSentence: string,
): string {
  return digestJson({
    voice: voiceSkill,
    voice_sentence: squash(voiceSentence),
    other: otherSkill,
    other_sentence: squash(otherSentence),
  });
}

function quoted(texts: readonly string[], sentence: string): boolean {
  const needle = squash(sentence);
  return needle !== "" && texts.some((text) => squash(text).includes(needle));
}

/**
 * A check counts only for the skills it was given, and a flag only when both
 * sentences it quotes are really there.
 */
export function validateVoiceCheck(
  raw: unknown,
  expected: { voice: SkillText; others: readonly SkillText[] },
): string[] {
  if (!isRecord(raw)) return ["voice-check.json is not a JSON object"];
  const problems: string[] = [];
  if (raw["schema"] !== "bungo-voice-check/v1")
    problems.push('schema must be "bungo-voice-check/v1"');
  const voice = raw["voice"];
  if (
    !isRecord(voice) ||
    voice["skill"] !== expected.voice.id ||
    voice["tree_sha256"] !== expected.voice.tree_sha256
  ) {
    problems.push("voice must name the voice skill and tree digest this check was given");
  }
  const flags = raw["flags"];
  if (!Array.isArray(flags)) problems.push("flags must be a list (empty when there is none)");
  for (const [i, flag] of (Array.isArray(flags) ? flags : []).entries()) {
    const at = `flags[${i}]`;
    if (!isRecord(flag)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const other = expected.others.find((s) => s.id === flag["other_skill"]);
    if (!other) {
      problems.push(`${at}.other_skill is not one of the skills this check was given`);
      continue;
    }
    if (!nonEmpty(flag["voice_sentence"]) || !quoted(expected.voice.texts, flag["voice_sentence"]))
      problems.push(`${at}.voice_sentence does not appear in the voice, word for word`);
    if (!nonEmpty(flag["other_sentence"]) || !quoted(other.texts, flag["other_sentence"]))
      problems.push(`${at}.other_sentence does not appear in "${other.id}", word for word`);
    if (!nonEmpty(flag["problem"])) problems.push(`${at} needs the problem`);
    if (!nonEmpty(flag["recommendation"]))
      problems.push(`${at} needs a recommendation for the person`);
  }
  return problems;
}

/** Flags of a validated check, with their identities, one per pair of sentences. */
export function flagsFromCheck(raw: unknown, voiceSkill: string): VoiceCheckFlag[] {
  const flags = isRecord(raw) && Array.isArray(raw["flags"]) ? raw["flags"] : [];
  const out = new Map<string, VoiceCheckFlag>();
  for (const flag of flags) {
    if (!isRecord(flag)) continue;
    const voiceSentence = squash(String(flag["voice_sentence"]));
    const otherSkill = String(flag["other_skill"]);
    const otherSentence = squash(String(flag["other_sentence"]));
    const id = contradictionId(voiceSkill, voiceSentence, otherSkill, otherSentence);
    if (out.has(id)) continue;
    out.set(id, {
      id,
      voice_sentence: voiceSentence,
      other_skill: otherSkill,
      other_sentence: otherSentence,
      problem: String(flag["problem"]),
      recommendation: String(flag["recommendation"]),
    });
  }
  return [...out.values()];
}

export interface FlagStatus extends VoiceCheckFlag {
  /** Both sentences are still in the files, word for word. */
  live: boolean;
  /** A person decided this pair. */
  decided: boolean;
}

/**
 * Where each recorded flag stands now. A flag stops being live when either
 * sentence is reworded or removed; it is decided when a person said so. Only
 * a live, undecided flag blocks.
 */
export function flagStatuses(
  record: VoiceCheckRecord | null,
  decisions: readonly VoiceCheckDecision[],
  texts: { voice: readonly string[]; others: Readonly<Record<string, readonly string[]>> },
): FlagStatus[] {
  if (!record) return [];
  const decided = new Set(
    decisions.filter((d) => d.source?.kind === "human").map((d) => d.flag_id),
  );
  return record.flags.map((flag) => ({
    ...flag,
    live:
      quoted(texts.voice, flag.voice_sentence) &&
      quoted(texts.others[flag.other_skill] ?? [], flag.other_sentence),
    decided: decided.has(flag.id),
  }));
}

export function openContradictions(statuses: readonly FlagStatus[]): FlagStatus[] {
  return statuses.filter((s) => s.live && !s.decided);
}

/**
 * Flags to record after a new check. A later check cannot make an earlier
 * flag disappear: flags that are still live are kept until a person decides
 * them or the wording changes.
 */
export function mergeFlags(
  previous: readonly FlagStatus[],
  fresh: readonly VoiceCheckFlag[],
): VoiceCheckFlag[] {
  const ids = new Set(fresh.map((f) => f.id));
  const kept = previous
    .filter((f) => f.live && !ids.has(f.id))
    .map(({ live: _live, decided: _decided, ...flag }) => flag);
  return [...kept, ...fresh];
}

/** The skills a voice is compared with: everything locked on the principles and route axes. */
export function skillsToCheck(
  locked: Readonly<Record<string, { axis: Axis; tree_sha256: string }>>,
  voiceSkill: string,
): { id: string; tree_sha256: string }[] {
  return Object.entries(locked)
    .filter(([id, info]) => id !== voiceSkill && info.axis !== "style")
    .map(([id, info]) => ({ id, tree_sha256: info.tree_sha256 }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * Where the voice check stands for the skills as they are locked now.
 *   current     a recorded check covers exactly these skills
 *   not_needed  nothing is locked on the principles or route axes, so there is nothing to compare
 *   never_run   no check of this voice is on record
 *   stale       a check is on record, but the voice or a skill it was compared with changed since
 */
export type VoiceCheckState = "current" | "not_needed" | "never_run" | "stale";

export function voiceCheckState(
  record: VoiceCheckRecord | null,
  locked: Readonly<Record<string, { axis: Axis; tree_sha256: string }>>,
  voiceSkill: string,
): VoiceCheckState {
  if (skillsToCheck(locked, voiceSkill).length === 0) return "not_needed";
  if (voiceCheckCurrent(record, locked, voiceSkill)) return "current";
  return record && record.voice.skill === voiceSkill ? "stale" : "never_run";
}

/** True when the recorded check covers the voice and the other skills exactly as they are locked now. */
export function voiceCheckCurrent(
  record: VoiceCheckRecord | null,
  locked: Readonly<Record<string, { axis: Axis; tree_sha256: string }>>,
  voiceSkill: string,
): boolean {
  if (!record || record.voice.skill !== voiceSkill) return false;
  if (locked[voiceSkill]?.tree_sha256 !== record.voice.tree_sha256) return false;
  const now = skillsToCheck(locked, voiceSkill);
  return (
    now.length === record.checked.length &&
    now.every((s, i) => {
      const was = record.checked[i];
      return was !== undefined && was.id === s.id && was.tree_sha256 === s.tree_sha256;
    })
  );
}
