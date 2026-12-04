/**
 * Project setup with an agent's help.
 *
 * The person leads; an agent only assists. An agent's setup work is a work
 * packet like any other: it writes proposals into a candidate dir and nothing
 * else. What ends up in the project is only what the person confirmed, at a
 * terminal or in words their agent relayed, written by the host.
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
 *   principles      a writer proposes edits to the principle skills from the
 *                   reactions in the voice log
 *   principles-review a reviewer, in its own run, reviews exactly those
 *                   edits; the person sees them only after it passes
 *
 * Setup is a project-level step, not a story stage. Its roles come from the
 * same closed list as every other role.
 */
import { abolishedKeys, type ReviewTarget } from "./contracts.ts";
import { digestJson } from "./digest.ts";
import { echoProblems, schemaProblems } from "./echo.ts";
import { type AccumulatingField, isAccumulating, type RhetoricAnchor } from "./feedback.ts";
import type { Axis, RoleId, RoleKind, StageId } from "./model.ts";
import { fromPerson, type PersonSource } from "./next.ts";
import type { ContentPick } from "./picks.ts";

/** Scope name used in routing keys (`setup.<role>`), labels and run ids. */
export const SETUP_SCOPE = "setup";

export const SETUP_TASKS = [
  "samples",
  "samples-review",
  "voice-check",
  "voice-log",
  "standard",
  "standard-review",
  "principles",
  "principles-review",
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
      '{"pairs":[{"id":"p1","says":"<what both lines say>","a":{"text":"...","trait":"<how this line sounds, a few plain words>"},"b":{"text":"...","trait":"..."}}]}',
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
    shape: '{"verdict":"pass|fail","findings":[{"target":"<pair id>","problem":"..."}],"cards":[]}',
  },
  {
    id: "voice-check",
    role: "reviewer",
    kind: "review",
    task:
      "Compare every sentence of the voice with the principles and route skills listed below. " +
      "You run in your own context and you wrote none of them. Report each contradiction: name the voice sentence and quote the " +
      "other sentence exactly as it is written, say what the conflict is, and give one recommended way to resolve it. " +
      "A contradiction is two sentences that cannot both be followed in the same piece; a difference in emphasis is not one. " +
      "Do not pick a side and do not edit anything: the person decides. Report an empty list when there is none.",
    reviews: [],
    required: ["voice-check.json"],
    optional: ["notes.md"],
    shape:
      '{"flags":[{"voice_sentence_id":"<id of the voice sentence, from the scope input>","other_skill":"<skill id>","other_sentence":"<exact quote from that skill, the whole sentence>","problem":"...","recommendation":"..."}]}',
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
      '{"entries":[{"source_ref":"<a ref from person-words.json>","direction":"<a few plain words>","note":"<why these words point that way>"}]}',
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
      '{"candidates":[{"id":"<short id>","recommended":true,"title":"...","reason":"<one line: why this suits the goal>","bars":[{"id":"<short id>","kind":"craft|performance|other","description":"<what is judged, and against what>","pass":"<when a reviewer counts it as passed>","evidence_source":"<only for data-backed bars: where the real data is fetched from>"}]},{"id":"<short id>","title":"...","reason":"...","bars":["..."]}]}',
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
      '{"verdict":"pass|fail","findings":[{"target":"<candidate id>","problem":"..."}],"cards":[]}',
  },
  {
    id: "principles",
    role: "writer",
    kind: "content",
    task:
      "Read the person's reactions in the voice log in your inputs. Each is what they said, in their own words, after reading a round of drafts. " +
      "Where several reactions point the same way, propose an edit to one of the principle skills listed below, so that the next piece starts closer to what this person wants. " +
      "The input may also list single points the person confirmed from those reactions, each with its kind: a rationale (why they decided something) or a rhetoric preference (with the condition it is tied to). " +
      "When two points of the same kind, from two different reactions, say the same thing in whatever words, that point has come back: propose adding it to the principles, name both in `because` and set `recurs` to their kind. " +
      "Judge by what they mean, not by shared wording, and keep a rhetoric preference together with its condition. Two points that only sound alike have not come back. " +
      "An edit adds a passage, replaces one or removes one. Quote the passage you replace or remove exactly as it is written, on one line. " +
      "Name the voice-log entries each edit rests on, and propose nothing their words do not support. Propose an empty list when nothing is supported yet. " +
      "A principle says what good copy is like for this project: it is not a formula, a template or a fixed copy or hook type. " +
      "The person confirms each edit; nothing changes until they do.",
    reviews: [],
    required: ["principles-proposal.json"],
    optional: ["notes.md"],
    shape:
      '{"edits":[{"id":"e1","skill":"<id of a principle skill listed above>","change":"add|replace|remove","find":"<replace and remove only: the passage as it is written, exactly>","text":"<add and replace only: the new passage>","because":["<voice-log entry ids>"],"recurs":"<only for a point that came back: rationale|rhetoric>","note":"<why these reactions point this way>"}]}',
  },
  {
    id: "principles-review",
    role: "reviewer",
    kind: "review",
    task:
      "Review the proposed principle edits in your inputs as a reader who has not seen how they were written. " +
      "You run in your own context and you are never their author. For each edit check that the voice-log entries it names really say what it claims, " +
      "that it goes no further than the person's words, that it does not contradict another principle or the voice, " +
      "that two points an edit says have come back really say the same thing and are not just worded alike, " +
      "that a passage it replaces or removes is quoted exactly, and that it is a principle and not a formula, a template or a fixed copy or hook type. " +
      "Pass only when the person could safely confirm any of the edits. Report findings; do not edit them.",
    reviews: ["principles"],
    required: ["review.json"],
    optional: ["notes.md"],
    shape: '{"verdict":"pass|fail","findings":[{"target":"<edit id>","problem":"..."}],"cards":[]}',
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
  problems.push(...schemaProblems(raw, "bungo-voice-samples/v1"));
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
  /**
   * "choice": the person picked a sample line. "feedback": something they
   * said elsewhere, proposed as an entry by an agent and confirmed by them.
   * "reaction": what they said after reading a round of drafts, filed as it is.
   * "rationale", "rhetoric": one point of a reaction, confirmed by the person
   * field by field: why they decided something, or a rhetorical preference
   * with the condition it is tied to.
   */
  kind: "choice" | "feedback" | "reaction" | AccumulatingField;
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
    /** For feedback and reactions: the record the words come from. */
    ref?: string;
    /** For reactions: the story and the round the words are about. */
    story?: string;
    round?: number;
    /** For words said before any round: the stage the story was at, in place of a round (D-28). */
    stage?: StageId;
    /** For a point of a reaction: the reaction it was taken from. */
    reaction?: string;
    /** True when the words were first replayed from elsewhere and confirmed at a terminal later. */
    replayed?: boolean;
  };
  /** For a rhetoric preference: the condition it is tied to. */
  anchor?: RhetoricAnchor;
  /** The proposing agent's note. Never the person's words. */
  agent_note?: string;
  /** Relayed: the item the person picked, as they were shown it, matched by its text (D-14). */
  picked?: ContentPick;
  /** What the person typed, or said and had relayed, to confirm the entry. */
  confirmation: string;
  source: PersonSource;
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
    if (!fromPerson(entry.source)) continue;
    // Reactions to drafts, and the points taken from them, add up to a
    // principles update instead (see reactionsSinceUpdate, pointsSinceUpdate).
    if (entry.kind === "reaction" || isAccumulating(entry.kind)) continue;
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
  problems.push(...schemaProblems(raw, "bungo-voice-log-proposal/v1"));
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

/** Read a person's answer to a proposed entry. Anything but yes or "direction: ..." skips it. */
export function parseLogAnswer(
  answer: string,
  proposed: string,
): { record: true; direction: string } | { record: false } {
  const typed = answer.trim();
  if (typed.toLowerCase() === "yes" || typed.toLowerCase() === "y")
    return { record: true, direction: proposed };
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
  /** Typed at a terminal, or relayed word for word by the agent the person talks to. */
  source: PersonSource;
  recorded_at: string;
  /**
   * Only on a revision (`setup decide --supersede`): the id of the decision
   * it replaces, which stays in the file as it was written (D-25).
   */
  supersedes?: string;
}

export interface VoiceCheckDecisionFile {
  schema: "bungo-voice-check-decisions/v1";
  decisions: VoiceCheckDecision[];
}

/** One sentence of a skill, as the host split it, with an id that changes only with its wording. */
export interface ScopedSentence {
  id: string;
  text: string;
}

const SENTENCE_END = /(?:[.!?]+["'”’)\]]*(?=\s|$)|[。！？]+[”’）」』]*)/g;
const LINE_MARKER = /^(?:\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s?))+/;

/**
 * Split markdown into sentences the same way every time: frontmatter and
 * code blocks are left out, list items and headings stand on their own, and
 * wrapped lines are read as one. Every piece is a run of the text as it is
 * written, so it can be found again word for word.
 */
export function splitSentences(text: string): string[] {
  const body = text
    .replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
    .replace(/```[\s\S]*?```/g, "\n\n");
  const units: string[] = [];
  let open = false;
  for (const raw of body.split(/\r?\n/)) {
    if (raw.trim() === "") {
      open = false;
      continue;
    }
    const marked = LINE_MARKER.test(raw);
    const line = raw.replace(LINE_MARKER, "").trim();
    if (line === "") {
      open = false;
      continue;
    }
    if (open && !marked) units[units.length - 1] = `${units[units.length - 1]} ${line}`;
    else units.push(line);
    open = true;
  }
  const out: string[] = [];
  for (const unit of units) {
    let from = 0;
    const pieces: string[] = [];
    for (const match of unit.matchAll(SENTENCE_END)) {
      const end = match.index + match[0].length;
      pieces.push(unit.slice(from, end));
      from = end;
    }
    pieces.push(unit.slice(from));
    for (const piece of pieces) {
      const sentence = squash(piece);
      if (/[\p{L}\p{N}]/u.test(sentence)) out.push(sentence);
    }
  }
  return out;
}

/** The sentences of a skill's files, each once, with stable ids. */
export function scopedSentences(texts: readonly string[]): ScopedSentence[] {
  const seen = new Map<string, ScopedSentence>();
  for (const text of texts) {
    for (const sentence of splitSentences(text)) {
      const id = `s-${digestJson(sentence).slice(0, 8)}`;
      if (!seen.has(id)) seen.set(id, { id, text: sentence });
    }
  }
  return [...seen.values()];
}

/** What a voice check is asked to compare, laid out by the host. */
export interface VoiceCheckScope {
  schema: "bungo-voice-check-scope/v1";
  voice: { skill: string; tree_sha256: string };
  /** Every sentence of the voice, with the id a flag names it by. */
  sentences: ScopedSentence[];
  /** The skills each sentence is compared with. */
  skills: { id: string; tree_sha256: string }[];
  /** Pairs already on record, so the same pair is reported with the same quotes. */
  known: {
    voice_sentence: string;
    other_skill: string;
    other_sentence: string;
    /** "decided": a person decided this pair; it is not reported again. */
    state: "decided" | "undecided";
  }[];
}

export function voiceCheckScope(
  voice: SkillText,
  skills: readonly { id: string; tree_sha256: string }[],
  known: readonly FlagStatus[],
): VoiceCheckScope {
  return {
    schema: "bungo-voice-check-scope/v1",
    voice: { skill: voice.id, tree_sha256: voice.tree_sha256 },
    sentences: scopedSentences(voice.texts),
    skills: skills.map((s) => ({ id: s.id, tree_sha256: s.tree_sha256 })),
    known: known
      .filter((f) => f.live)
      .map((f) => ({
        voice_sentence: f.voice_sentence,
        other_skill: f.other_skill,
        other_sentence: f.other_sentence,
        state: f.decided ? ("decided" as const) : ("undecided" as const),
      })),
  };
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
  expected: {
    voice: SkillText;
    others: readonly SkillText[];
    /** The voice sentences of the scope the check was given, when it was given one. */
    sentences?: readonly ScopedSentence[];
  },
): string[] {
  if (!isRecord(raw)) return ["voice-check.json is not a JSON object"];
  const problems: string[] = [];
  problems.push(...schemaProblems(raw, "bungo-voice-check/v1"));
  // The host knows which voice, at which tree, it handed out: `voice` may be
  // left out. One that names another voice or another tree of it is refused.
  const voice = raw["voice"];
  if (voice !== undefined && voice !== null && !isRecord(voice))
    problems.push("voice must be an object when it is given (it may be left out)");
  else if (isRecord(voice)) {
    problems.push(
      ...echoProblems("voice.skill", voice["skill"], expected.voice.id, "id", "another voice"),
      ...echoProblems(
        "voice.tree_sha256",
        voice["tree_sha256"],
        expected.voice.tree_sha256,
        "digest",
        "another version of the voice",
      ),
    );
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
    const sentenceId = flag["voice_sentence_id"];
    if (sentenceId !== undefined) {
      if (!(expected.sentences ?? []).some((s) => s.id === sentenceId))
        problems.push(`${at}.voice_sentence_id is not one of the sentence ids in the scope`);
    } else if (
      !nonEmpty(flag["voice_sentence"]) ||
      !quoted(expected.voice.texts, flag["voice_sentence"])
    )
      problems.push(
        `${at}.voice_sentence does not appear in the voice, word for word; name the sentence by voice_sentence_id from the scope instead`,
      );
    if (!nonEmpty(flag["other_sentence"]) || !quoted(other.texts, flag["other_sentence"]))
      problems.push(`${at}.other_sentence does not appear in "${other.id}", word for word`);
    if (!nonEmpty(flag["problem"])) problems.push(`${at} needs the problem`);
    if (!nonEmpty(flag["recommendation"]))
      problems.push(`${at} needs a recommendation for the person`);
  }
  return problems;
}

/** The whole sentence a quote sits in, as the host splits the text; the quote itself when it spans more. */
function wholeSentence(texts: readonly string[], quote: string): string {
  const needle = squash(quote);
  for (const sentence of scopedSentences(texts)) {
    if (sentence.text.includes(needle)) return sentence.text;
  }
  return needle;
}

/**
 * Flags of a validated check, with their identities, one per pair of
 * sentences. Both sentences are taken in the host's own split of the text,
 * not in the span the reviewer happened to quote, so the same pair has the
 * same identity from one run to the next.
 */
export function flagsFromCheck(
  raw: unknown,
  voiceSkill: string,
  texts?: { voice: readonly string[]; others: Readonly<Record<string, readonly string[]>> },
): VoiceCheckFlag[] {
  const flags = isRecord(raw) && Array.isArray(raw["flags"]) ? raw["flags"] : [];
  const scope = texts ? scopedSentences(texts.voice) : [];
  const out = new Map<string, VoiceCheckFlag>();
  for (const flag of flags) {
    if (!isRecord(flag)) continue;
    const byId = scope.find((s) => s.id === flag["voice_sentence_id"])?.text;
    const voiceSentence =
      byId ??
      (texts
        ? wholeSentence(texts.voice, String(flag["voice_sentence"]))
        : squash(String(flag["voice_sentence"])));
    const otherSkill = String(flag["other_skill"]);
    const otherSentence = texts
      ? wholeSentence(texts.others[otherSkill] ?? [], String(flag["other_sentence"]))
      : squash(String(flag["other_sentence"]));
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
  const decided = new Set(decisions.filter((d) => fromPerson(d.source)).map((d) => d.flag_id));
  return record.flags.map((flag) => ({
    ...flag,
    live:
      quoted(texts.voice, flag.voice_sentence) &&
      quoted(texts.others[flag.other_skill] ?? [], flag.other_sentence),
    decided: decided.has(flag.id),
  }));
}

/**
 * A decision's id: the digest of the record as it was written. Decisions are
 * appended and never edited, so the id does not change.
 */
export function decisionId(decision: VoiceCheckDecision): string {
  return digestJson(decision);
}

export interface DecisionState {
  id: string;
  flag_id: string;
  verbatim: string;
  source: PersonSource;
  recorded_at: string;
  /** "current": what the person decides now; "superseded": a later decision of theirs replaced it. */
  state: "current" | "superseded";
  supersedes?: string;
  superseded_by?: string;
}

/**
 * Where each of the person's decisions stands. For each flag the latest one
 * is current and every earlier one is superseded, so a flag has at most one
 * current decision whatever the file holds; `supersedes` records which one a
 * revision replaced. Records not from a person count for nothing.
 */
export function decisionStates(decisions: readonly VoiceCheckDecision[]): DecisionState[] {
  const own = decisions.filter((d) => fromPerson(d.source));
  const ids = own.map(decisionId);
  return own.map((d, i) => {
    const later = own.findIndex((e, j) => j > i && e.flag_id === d.flag_id);
    return {
      id: ids[i] as string,
      flag_id: d.flag_id,
      verbatim: d.verbatim,
      source: d.source,
      recorded_at: d.recorded_at,
      state: later === -1 ? ("current" as const) : ("superseded" as const),
      ...(d.supersedes !== undefined ? { supersedes: d.supersedes } : {}),
      ...(later === -1 ? {} : { superseded_by: ids[later] as string }),
    };
  });
}

/** The person's current decision for a flag, or undefined when they have not decided it. */
export function currentDecision(
  decisions: readonly VoiceCheckDecision[],
  flagId: string,
): VoiceCheckDecision | undefined {
  return decisions.findLast((d) => d.flag_id === flagId && fromPerson(d.source));
}

export function openContradictions(statuses: readonly FlagStatus[]): FlagStatus[] {
  return statuses.filter((s) => s.live && !s.decided);
}

function overlaps(a: string, b: string): boolean {
  const x = squash(a);
  const y = squash(b);
  return x.includes(y) || y.includes(x);
}

/**
 * True when two flags are about the same pair of sentences, even when one
 * run quoted a shorter span of a sentence than the other.
 */
export function samePair(
  a: Pick<VoiceCheckFlag, "voice_sentence" | "other_skill" | "other_sentence">,
  b: Pick<VoiceCheckFlag, "voice_sentence" | "other_skill" | "other_sentence">,
): boolean {
  return (
    a.other_skill === b.other_skill &&
    overlaps(a.voice_sentence, b.voice_sentence) &&
    overlaps(a.other_sentence, b.other_sentence)
  );
}

/**
 * Flags to record after a new check. A later check cannot make an earlier
 * flag disappear: flags that are still live are kept until a person decides
 * them or the wording changes. A new check that raises a pair already on
 * record raises nothing new: the earlier flag stays, with its identity and
 * with the person's decision when there is one.
 */
export function mergeFlags(
  previous: readonly FlagStatus[],
  fresh: readonly VoiceCheckFlag[],
): VoiceCheckFlag[] {
  const kept = previous
    .filter((f) => f.live)
    .map(({ live: _live, decided: _decided, ...flag }) => flag);
  const out = [...kept];
  for (const flag of fresh) {
    if (out.some((known) => known.id === flag.id || samePair(known, flag))) continue;
    out.push(flag);
  }
  return out;
}

/**
 * The skills a voice is compared with: everything locked on the principles
 * and route axes. A persona says how an agent talks to the person, not how
 * the copy reads, so it cannot contradict the voice and is not compared.
 */
export function skillsToCheck(
  locked: Readonly<Record<string, { axis: Axis; tree_sha256: string }>>,
  voiceSkill: string,
): { id: string; tree_sha256: string }[] {
  return Object.entries(locked)
    .filter(
      ([id, info]) => id !== voiceSkill && (info.axis === "principles" || info.axis === "route"),
    )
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

// ---------------------------------------------------------------------------
// Principle edits proposed from the voice log
// ---------------------------------------------------------------------------

export const PRINCIPLE_CHANGES = ["add", "replace", "remove"] as const;

export interface PrincipleEdit {
  id: string;
  /** A locked skill on the principles axis. */
  skill: string;
  change: (typeof PRINCIPLE_CHANGES)[number];
  /** replace and remove: the passage as it is written. */
  find?: string;
  /** add and replace: the new passage. */
  text?: string;
  /** Ids of the voice-log entries the edit rests on. */
  because: string[];
  /** Set when the edit says a point of this kind came back: two entries, two reactions, one meaning. */
  recurs?: AccumulatingField;
  note: string;
}

function occurrences(texts: readonly string[], needle: string): number {
  let count = 0;
  for (const text of texts) {
    let at = text.indexOf(needle);
    while (at !== -1) {
      count += 1;
      at = text.indexOf(needle, at + needle.length);
    }
  }
  return count;
}

/**
 * A proposal may only edit the principle skills it was given, and only rest
 * on voice-log entries the host handed out: it cannot bring words of its own.
 */
export function validatePrinciplesProposal(
  raw: unknown,
  expected: {
    skills: readonly SkillText[];
    entryIds: readonly string[];
    /** The single points among the entries, with their kind and the reaction each was taken from. */
    points?: readonly { id: string; kind: string; reaction: string }[];
  },
): string[] {
  if (!isRecord(raw)) return ["principles-proposal.json is not a JSON object"];
  const problems: string[] = [];
  problems.push(...schemaProblems(raw, "bungo-principles-proposal/v1"));
  const edits = raw["edits"];
  if (!Array.isArray(edits))
    problems.push("edits must be a list (empty when nothing is supported)");
  const seen = new Set<string>();
  for (const [i, edit] of (Array.isArray(edits) ? edits : []).entries()) {
    const at = `edits[${i}]`;
    if (!isRecord(edit)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    if (!nonEmpty(edit["id"])) problems.push(`${at} needs an id`);
    else if (seen.has(edit["id"])) problems.push(`${at}: id "${edit["id"]}" is used twice`);
    else seen.add(edit["id"]);
    const skill = expected.skills.find((s) => s.id === edit["skill"]);
    if (!skill) {
      problems.push(`${at}.skill is not one of the principle skills this task was given`);
      continue;
    }
    const change = edit["change"];
    if (!(PRINCIPLE_CHANGES as readonly unknown[]).includes(change)) {
      problems.push(`${at}.change must be one of ${PRINCIPLE_CHANGES.join(", ")}`);
      continue;
    }
    if (change !== "add") {
      const find = edit["find"];
      if (!nonEmpty(find)) problems.push(`${at} needs find: the passage as it is written`);
      else if (occurrences(skill.texts, find) !== 1)
        problems.push(
          `${at}.find must appear exactly once in "${skill.id}", word for word; it appears ${occurrences(skill.texts, find)} time(s)`,
        );
    }
    if (change !== "remove" && !nonEmpty(edit["text"])) problems.push(`${at} needs text`);
    const because = edit["because"];
    if (
      !Array.isArray(because) ||
      because.length === 0 ||
      !because.every((id) => typeof id === "string" && expected.entryIds.includes(id))
    )
      problems.push(`${at}.because must name voice-log entries from the input, at least one`);
    const recurs = edit["recurs"];
    if (recurs !== undefined && recurs !== null) {
      if (typeof recurs !== "string" || !isAccumulating(recurs))
        problems.push(`${at}.recurs must be rationale or rhetoric, or left out`);
      else {
        // A point has come back only when the same kind was said in two
        // different reactions. Two points taken from one reaction are one saying.
        const named = (expected.points ?? []).filter(
          (p) => p.kind === recurs && Array.isArray(because) && because.includes(p.id),
        );
        if (new Set(named.map((p) => p.reaction)).size < 2)
          problems.push(
            `${at}.recurs says a ${recurs} came back, so because must name ${recurs} entries from at least two different reactions`,
          );
      }
    }
    if (!nonEmpty(edit["note"])) problems.push(`${at} needs a note`);
  }
  for (const where of abolishedKeys(raw))
    problems.push(`${where}: fixed copy and hook types are abolished`);
  return problems;
}

/** The edits of a validated proposal. */
export function editsOf(raw: unknown): PrincipleEdit[] {
  const list = isRecord(raw) && Array.isArray(raw["edits"]) ? raw["edits"] : [];
  return list.filter(isRecord).map((e) => ({
    id: String(e["id"]),
    skill: String(e["skill"]),
    change: e["change"] as PrincipleEdit["change"],
    ...(typeof e["find"] === "string" ? { find: e["find"] } : {}),
    ...(typeof e["text"] === "string" ? { text: e["text"] } : {}),
    because: (e["because"] as string[]).slice(),
    ...(typeof e["recurs"] === "string" && isAccumulating(e["recurs"])
      ? { recurs: e["recurs"] }
      : {}),
    note: String(e["note"]),
  }));
}

/**
 * Apply one edit to the text of a file. Null when the passage it names is
 * not there exactly once, so nothing is changed on a guess.
 */
export function applyPrincipleEdit(text: string, edit: PrincipleEdit): string | null {
  if (edit.change === "add") return `${text.trimEnd()}\n\n${(edit.text ?? "").trim()}\n`;
  const find = edit.find ?? "";
  if (find === "" || occurrences([text], find) !== 1) return null;
  const at = text.indexOf(find);
  const next = edit.change === "replace" ? (edit.text ?? "").trim() : "";
  return `${text.slice(0, at)}${next}${text.slice(at + find.length)}`;
}

/** One confirmed round of principle edits, as the host recorded it. */
export interface PrinciplesUpdate {
  id: string;
  run_id: string;
  review_run_id: string;
  edits: (PrincipleEdit & {
    /** What the person typed for this edit, or the reply relayed for all of them. */
    answer: string;
    confirmed: boolean;
    /** True when the host wrote the edit into the skill file itself. */
    applied: boolean;
    /** The file the host changed, relative to the project root. */
    file?: string;
    /** Relayed and confirmed: the edit as the person was shown it, matched by its text (D-14). */
    picked?: ContentPick;
  })[];
  /**
   * The voice-log entries the proposal was made from. They are answered by
   * this update. A reaction recorded after the proposal was started was not
   * part of it and counts towards the next one.
   */
  entries: string[];
  /** Typed at a terminal, or relayed word for word by the agent the person talks to. */
  source: PersonSource;
  recorded_at: string;
}

export interface PrinciplesUpdateFile {
  schema: "bungo-principles-updates/v1";
  updates: PrinciplesUpdate[];
}

/** Reactions in the voice log that no confirmed principles update was made from yet. */
export function reactionsSinceUpdate(
  entries: readonly VoiceLogEntry[],
  updates: readonly PrinciplesUpdate[],
): VoiceLogEntry[] {
  const answered = new Set(updates.flatMap((update) => update.entries ?? []));
  return entries.filter(
    (e) => e.kind === "reaction" && fromPerson(e.source) && !answered.has(e.id),
  );
}

/**
 * Single points of reactions (a rationale, a rhetoric preference) that a
 * person confirmed and no principles update was made from yet.
 */
export function pointsSinceUpdate(
  entries: readonly VoiceLogEntry[],
  updates: readonly PrinciplesUpdate[],
): VoiceLogEntry[] {
  const answered = new Set(updates.flatMap((update) => update.entries ?? []));
  return entries.filter(
    (e) => isAccumulating(e.kind) && fromPerson(e.source) && !answered.has(e.id),
  );
}
