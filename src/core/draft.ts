/**
 * The draft loop: one command writes a round of variants, one independent
 * review pass gives short notes, and the person answers with how it reads.
 *
 *   draft   a brief is made first (who reads the piece, and what the material
 *           explains or only names); with the `fill` module on, an agent
 *           fetches the original sources for what is only named and the
 *           material check is made again; a writer writes two or three
 *           variants in one packet; a reviewer, in its own run, reads them
 *           and returns notes and a few directions
 *   feel    the person says how it reads, in their own words, and may pick a
 *           direction; the next round is written from that
 *   accept  the person accepts a variant; nothing is final before that
 *
 * The review is not a gate in front of the person: they always see the
 * drafts. What stays fixed is that every draft is reviewed by someone who did
 * not write it, and that only a person's acceptance makes a draft final.
 *
 * Optional modules add steps around the writer. They are off unless the
 * project's rules layers switch them on.
 */
import {
  BRIEF_FILE,
  BRIEF_SHAPE,
  type CheckedClaim,
  type ReaderCard,
  type ReaderValueItem,
  REVIEW_READER_SHAPE,
  validateReaderValue,
} from "./brief.ts";
import {
  abolishedKeys,
  goalRefProblems,
  ITEM_ID,
  MAX_ITEM_ID,
  type ReviewTarget,
  reviewedEchoProblems,
  tooLong,
} from "./contracts.ts";
import { schemaProblems } from "./echo.ts";
import {
  type ReframeBriefTerm,
  REVIEW_REFRAME_SHAPE,
  type ReviewReframeItem,
  validateReviewReframe,
} from "./reframe.ts";
import {
  FILL_FILE,
  FILL_SHAPE,
  RECHECK_FILE,
  RECHECK_SHAPE,
  type RoundFill,
  snapshotNames,
} from "./fill.ts";
import { sha256 } from "./digest.ts";
import {
  type AnchorLine,
  anchoredEntries,
  type BriefEntry,
  disowned,
  MIN_RHETORIC_LINE,
  quotedInMaterial,
  quoteLength,
  REVIEW_FEEDBACK_SHAPE,
  REVIEW_RHETORIC_SHAPE,
  type ReviewFeedbackItem,
  type ReviewRhetoricLine,
  validateReviewFeedback,
} from "./feedback.ts";
import type { ModuleId, ModuleSwitches, RoleId, RoleKind, StageId } from "./model.ts";
import { fromPerson, type PersonSource, type Story, type WordsSource } from "./next.ts";

export const DRAFT_STEP_IDS = [
  "brief",
  "fill",
  "recheck",
  "research",
  "outline",
  "write",
  "fact-check",
  "review",
  "rewrite",
  "cinematography",
  "align",
  "series",
  "series-review",
] as const;
export type DraftStepId = (typeof DRAFT_STEP_IDS)[number];

/** How many variants a writer hands in for one round. */
export const VARIANTS = { min: 2, max: 3 } as const;
/** How many directions a reviewer offers for the next round. */
export const DIRECTIONS = { min: 3, max: 4 } as const;
/** Notes are short: the person reads them next to the drafts. */
export const MAX_NOTE_LENGTH = 900;
export const MAX_LABEL_LENGTH = 80;

export interface DraftStepDef {
  id: DraftStepId;
  /** The module that switches the step; null for the steps every round has. */
  module: ModuleId | null;
  /** Skills and the agent route are composed for this stage and role. */
  stage: StageId;
  role: RoleId;
  kind: RoleKind;
  /** What the step is for, used in the prompt. Process only: no copy templates here. */
  task: string;
  required: string[];
  optional: string[];
  /** Shape of the main output file, shown in the prompt. */
  shape: string;
  /** Whether the step may look things up. */
  network: boolean;
}

export const DRAFT_REVIEW_SHAPE =
  '{"principles":{"fit":"yes|partly|no","notes":"<short: are the principles the right ones for this genre, and well combined here>"},' +
  '"goal":{"fit":"yes|partly|no","notes":"<short: is the content right for the goal>"},' +
  '"variants":[{"id":"<variant id>","notes":"<short: how this one reads>"}],' +
  '"directions":[{"id":"d1","label":"<a few words>","change":"<what a rewrite in this direction would change in these drafts, and how it would read>",' +
  '"in_every_variant":[{"variant":"<variant id>","line":"<the words of that variant that show it, copied exactly>"}]}]}';

/** The same shape with one note per bar, for a project that has a scoring standard. */
export const DRAFT_REVIEW_SHAPE_WITH_BARS = `${DRAFT_REVIEW_SHAPE.slice(0, -1)},"bars":[{"bar":"<bar id>","notes":"<short: how the drafts stand against this bar>"}]}`;

/**
 * The shape a reviewer is shown for this round: the notes every review has,
 * what each paragraph gives the reader, one note per bar when the project has
 * a standard, and, from the second round on, what it says about each entry of
 * the person's feedback.
 */
export function draftReviewShape(has: {
  bars: boolean;
  feedback: readonly BriefEntry[];
  reader?: boolean;
  baseDraft?: boolean;
  /** The terms the person confirmed for how the piece should feel (D-27). */
  reframe?: readonly ReframeBriefTerm[];
}): string {
  const parts = [(has.bars ? DRAFT_REVIEW_SHAPE_WITH_BARS : DRAFT_REVIEW_SHAPE).slice(0, -1)];
  if (has.reader === true) parts.push(REVIEW_READER_SHAPE);
  if (has.baseDraft === true) parts.push(REVIEW_BASE_DRAFT_SHAPE);
  if (has.feedback.length > 0) parts.push(REVIEW_FEEDBACK_SHAPE);
  if (anchoredEntries(has.feedback).length > 0) parts.push(REVIEW_RHETORIC_SHAPE);
  if ((has.reframe ?? []).length > 0) parts.push(REVIEW_REFRAME_SHAPE);
  return `${parts.join(",")}}`;
}

/**
 * What a reviewer says, per variant, about how it treated the base draft,
 * when the round has one (D-24).
 */
export const REVIEW_BASE_DRAFT_SHAPE =
  '"base_draft":[{"variant":"<variant id>","notes":"<short: passages of the base draft this variant dropped or rewrote without listing them, listed changes that nothing the person said or the goal asked for, or that it kept what was not asked to change>"}]';

/** How a variant changed a passage of the base draft. */
export const BASE_CHANGES = ["removed", "rewritten"] as const;
export type BaseChange = (typeof BASE_CHANGES)[number];

/** One passage of the base draft a variant removed or substantially rewrote, and why. */
export interface BaseDraftChange {
  /** The passage, as it is written in the base draft. */
  passage: string;
  change: BaseChange;
  /** What in the goal, the person's words, the direction or a gap of the brief asks for it. */
  why: string;
}

/**
 * The writer's output shape when the round has a base draft: each variant
 * also lists what it removed or substantially rewrote of it, and why.
 */
export const WRITE_SHAPE_WITH_BASE =
  '{"variants":[{"id":"v1","approach":"<one line: what this variant tries, in terms of the goal>","text":"<the complete copy>",' +
  '"changes_from_base":[{"passage":"<a passage of the base draft, copied exactly as it is written there>","change":"removed|rewritten","why":"<what in the goal, in what the person said, in the direction or in a gap of the brief asks for this change>"}]},' +
  '{"id":"v2","approach":"...","text":"...","changes_from_base":[]}],"open_questions":["<writing questions you could not settle>"]}';

export const DRAFT_STEPS: readonly DraftStepDef[] = [
  {
    // Not a module: every round has it, and it is never a gate. It runs as
    // the reviewer's role (its skills, its route), in a run of its own, and
    // writes no copy.
    id: "brief",
    module: null,
    stage: "copy",
    role: "reviewer",
    kind: "review",
    task:
      "Before anything is written, read the goal and the attached material the way the piece's reader will meet it, and hand in two things. Write no copy. " +
      "(1) A reader card: who reads this piece, what they already know, and what they should walk away with, as concrete takeaways. " +
      "Start from what the person said in the goal. Add from the material only what the goal leaves open, and say in `basis`, in two or three short sentences, which part is the person's and which is yours. " +
      "(2) A material check: every fact, stance, claim or term about the subject that the copy is likely to state, and whose it is in the material. " +
      "The goal is not one of them. The goal says what the piece should do for its reader (what they understand, feel or remember); it goes into the reader card and is never a claim, never needs a source and is never a gap. " +
      "Do not list the goal, a restatement of it or an inference from it, and never put the goal in `who`. " +
      "For each, find the passage of the material that says concretely how it works or gives an example, and quote it exactly; " +
      "when the material only names it, mark it a gap, say what is missing and what someone would have to go and get. " +
      "The person's own stance is not a gap either: a view, an opinion or a reflection they state in their own words, in material of the kind `direction` that they gave or of the kind `verbatim`, is theirs to hold and needs no source. " +
      "List it with status `stance`, the file and their words quoted exactly. Only what is said about how something works, a number, an event or what someone else said needs a source, also when the person says it. " +
      "Do not fill a gap yourself and do not look anything up: a gap is shown to the person as a gap, and fetching a source is another step's work. " +
      "Apply the principle skills below for what a reader card holds and for when something counts as explained. " +
      "Keep it short: the person reads it before the drafts.",
    required: [BRIEF_FILE],
    optional: ["notes.md"],
    shape: BRIEF_SHAPE,
    network: false,
  },
  {
    // Only with the `fill` module on, and only when the brief found a gap.
    // The one step of a round that goes out to the sources. It writes no
    // copy, and what it hands in is checked passage by passage by the host.
    id: "fill",
    module: "fill",
    stage: "copy",
    role: "researcher",
    kind: "content",
    task:
      "The brief of this round found things the material names and does not explain. Go to the original sources and fetch what explains them. Write no copy. " +
      "For each gap below: find the original source (the page, the thread, the talk, the episode itself, not a summary of it), " +
      "save the text of the source as you retrieved it, and record the passages that say concretely how the thing works or give the example: " +
      "the exact words, the address of the source, where in the source they are, and the day you fetched it. " +
      "Never invent, complete, translate or tidy a passage, and take nothing from memory: a quote is what the source says, in the source's language. " +
      "A gap you cannot fill comes back as unfilled with the reason. That is a result, not a failure: an honest unfilled is worth more than a passage nobody can find.",
    required: [FILL_FILE],
    optional: ["notes.md", ...snapshotNames()],
    shape: FILL_SHAPE,
    network: true,
  },
  {
    // The gaps that got passages are checked again by the brief's role, in a
    // run of its own: whoever fetched a passage does not get to say that it
    // explains the claim.
    id: "recheck",
    module: "fill",
    stage: "copy",
    role: "reviewer",
    kind: "review",
    task:
      "An agent fetched passages from the original sources for gaps the brief of this round found. You did not fetch them. Write no copy. " +
      "For each gap below, read what was fetched for it and say whether the material now explains it: " +
      "when a passage says concretely how the thing works or gives the example, mark it explained and quote those words exactly, with the material input they are in; " +
      "when the passages still only name it, it is still a gap: say what is still missing. " +
      "Look nothing up yourself. Apply the principle skills below for when something counts as explained.",
    required: [RECHECK_FILE],
    optional: ["notes.md"],
    shape: RECHECK_SHAPE,
    network: false,
  },
  {
    id: "research",
    module: "research",
    stage: "copy",
    role: "researcher",
    kind: "content",
    task:
      "Research what this piece needs before it is written: the claims, sources, examples and counter-evidence a writer can rely on for the topic and the goal. " +
      "Read the attached material first and look up only what it does not hold. Say so plainly when there is no data.",
    required: ["research.json"],
    optional: ["notes.md"],
    shape:
      '{"findings":[{"claim":"...","sources":[{"ref":"<url, citation or material file>","note":"..."}]}],"examples":[{"text":"...","ref":"..."}]}',
    network: true,
  },
  {
    id: "outline",
    module: "outline",
    stage: "outline",
    role: "writer",
    kind: "content",
    task:
      "Write the angle and a descriptive outline for this piece, from the goal, the topic and the attached material. " +
      "When the material already holds an outline, start from it: keep what serves the goal and say what you changed. Do not start again from nothing.",
    required: ["outline.json"],
    optional: ["notes.md"],
    shape:
      '{"angle":"<the stance in one or two sentences>","beats":[{"id":"b1","says":"<what this part tells the audience>"}],"kept_from_material":"<what you kept from an attached outline, or null>"}',
    network: false,
  },
  {
    id: "write",
    module: null,
    stage: "copy",
    role: "writer",
    kind: "content",
    task:
      "Write the copy for this piece as two or three variants. The variants differ in approach, not in polish: each is a complete piece the person could accept as it is. " +
      "Work from the goal, the topic and the attached material. When the material already holds a script or an outline, write from it instead of starting from nothing. " +
      "Apply the principle skills below as they fit this genre, and say in one line per variant what it tries. " +
      "Every piece is decided from the goal; there are no fixed copy or hook types. Do not ask the person how to write it.",
    required: ["variants.json"],
    optional: ["notes.md"],
    shape:
      '{"variants":[{"id":"v1","approach":"<one line: what this variant tries, in terms of the goal>","text":"<the complete copy>"},{"id":"v2","approach":"...","text":"..."}],"open_questions":["<writing questions you could not settle>"]}',
    network: false,
  },
  {
    id: "fact-check",
    module: "fact_check",
    stage: "script",
    role: "fact-checker",
    kind: "review",
    task:
      "Check every factual sentence of every variant against the attached material and the research. You run in your own context and you wrote none of it. " +
      "For each claim say whether a source supports it and which one. Report; do not edit the variants. " +
      "The person's own stance or opinion, listed under \"The person's own stance\" when there is any, is not a factual claim: it needs no source and is never unsupported. A fact they state still needs one.",
    required: ["fact-check.json"],
    optional: ["notes.md"],
    shape: `{"claims":[{"variant":"<variant id>","sentence":"<the sentence, as written>","status":"supported|unsupported|unclear","source":"<the material file or research ref that supports it, or null>","note":"..."}]}`,
    network: true,
  },
  {
    id: "review",
    module: null,
    stage: "copy",
    role: "reviewer",
    kind: "review",
    task:
      "Read the variants as a reader who has not seen how they were written. You run in your own context and you are never their author. Judge three things only. " +
      "(a) Principles: are the aesthetic principles the right ones for this genre, and are they combined well in these drafts? " +
      "(b) Goal: is the content right for the goal the person set? " +
      "(c) Reader: paragraph by paragraph, what does the reader on the reader card gain, and does the copy use a term, a name or a stance it never explains? " +
      "The person's own stance, listed as theirs in the material check, is theirs to say: never reject it for having no source. " +
      "Give short notes, not a verdict: the person reads the drafts either way and decides by how they read. " +
      "Then offer three or four directions the next round could take. Each direction is about these drafts: say what would change and how it would read. " +
      "No general advice and no fixed list. Do not edit the drafts. " +
      "The variants were asked to differ, so what all of them do alike is worth a look: the same kind of opening or ending, the same order, the same turn of phrase. " +
      "Where nothing asks for it (not the goal, the person's words, the material, or a skill you are given), it is the writer's habit and nobody's choice. " +
      "When you find one that changes how the piece reads, make one of the directions about it: say what every variant does, and what doing it another way would be, and list in `in_every_variant` the words of each variant that show it. " +
      "At most one direction, and only that one, has `in_every_variant`. Leave it out when you find none; do not look for one to fill the place.",
    required: ["review.json"],
    optional: ["notes.md"],
    shape: DRAFT_REVIEW_SHAPE,
    network: false,
  },
];

export function draftStep(id: DraftStepId): DraftStepDef {
  return DRAFT_STEPS.find((s) => s.id === id) as DraftStepDef;
}

/** The steps of one round, in order, for the modules that are on. */
export function draftPlan(modules: Readonly<ModuleSwitches>): DraftStepDef[] {
  return DRAFT_STEPS.filter((s) => s.module === null || modules[s.module]);
}

/**
 * A draft round always has a writer and a reviewer that is not the writer,
 * and a brief that is made before the writer starts and is not the writer's.
 */
export function draftPlanProblems(plan: readonly DraftStepDef[]): string[] {
  const problems: string[] = [];
  const write = plan.find((s) => s.id === "write");
  const review = plan.find((s) => s.id === "review");
  const brief = plan.find((s) => s.id === "brief");
  if (!brief) problems.push("a round has no brief: no reader card and no check of the material");
  if (brief && write && brief.role === write.role)
    problems.push("the brief is made by the writer's role");
  if (brief && write && plan.indexOf(brief) > plan.indexOf(write))
    problems.push("the brief comes after the draft");
  const fill = plan.find((s) => s.id === "fill");
  const recheck = plan.find((s) => s.id === "recheck");
  if (fill && !recheck)
    problems.push("what the fill step fetched is not checked again before the draft");
  if (recheck && !fill) problems.push("a re-check without a fill step has nothing to check");
  if (fill && recheck && fill.role === recheck.role)
    problems.push("the re-check is made by the role that fetched the passages");
  if (fill && write && fill.role === write.role)
    problems.push("the passages are fetched by the writer's role");
  if (fill && brief && plan.indexOf(fill) < plan.indexOf(brief))
    problems.push("the fill step comes before the brief that finds the gaps");
  if (fill && recheck && plan.indexOf(recheck) < plan.indexOf(fill))
    problems.push("the re-check comes before the fill step");
  if (recheck && write && plan.indexOf(recheck) > plan.indexOf(write))
    problems.push("the re-check comes after the draft");
  if (!write) problems.push("a round has no writer");
  if (!review) problems.push("a round has no independent review");
  if (write && review && write.role === review.role)
    problems.push("the reviewer has the writer's role");
  if (write && review && plan.indexOf(review) < plan.indexOf(write))
    problems.push("the review comes before the draft");
  return problems;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function squash(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

const ABOLISHED = "fixed copy and hook types are abolished";

// ---------------------------------------------------------------------------
// What the writer hands in
// ---------------------------------------------------------------------------

export interface Variant {
  id: string;
  /** One line: what this variant tries. */
  approach: string;
  text: string;
  /** When the round has a base draft: what of it this variant removed or substantially rewrote. */
  changes_from_base?: BaseDraftChange[];
}

export interface VariantsDoc {
  schema: "bungo-variants/v1";
  goal_ref: string | null;
  variants: Variant[];
  open_questions?: string[];
}

export function validateVariants(
  raw: unknown,
  goalId: string | null,
  /** Set when the round has a base draft: every variant lists what it changed of it. */
  expected: { baseDraft?: boolean } = {},
): string[] {
  if (!isRecord(raw)) return ["variants.json is not a JSON object"];
  const problems: string[] = [];
  problems.push(...schemaProblems(raw, "bungo-variants/v1"));
  problems.push(...goalRefProblems(raw, goalId));
  const variants = raw["variants"];
  if (
    !Array.isArray(variants) ||
    variants.length < VARIANTS.min ||
    variants.length > VARIANTS.max
  ) {
    problems.push(
      `variants must be a list of ${VARIANTS.min} to ${VARIANTS.max}${Array.isArray(variants) ? `; it holds ${variants.length}` : ""}`,
    );
  }
  const ids = new Set<string>();
  const texts = new Set<string>();
  for (const [i, variant] of (Array.isArray(variants) ? variants : []).entries()) {
    const at = `variants[${i}]`;
    if (!isRecord(variant)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const id = variant["id"];
    if (typeof id !== "string" || !ITEM_ID.test(id))
      problems.push(
        `${at} needs a short id of lowercase letters, digits and "-", at most ${MAX_ITEM_ID} characters`,
      );
    else if (ids.has(id)) problems.push(`${at}: id "${id}" is used twice`);
    else ids.add(id);
    if (!nonEmpty(variant["approach"]))
      problems.push(`${at} needs approach: one line on what it tries`);
    if (!nonEmpty(variant["text"])) problems.push(`${at} needs text`);
    else if (texts.has(squash(variant["text"])))
      problems.push(`${at} has the same text as an earlier variant`);
    else texts.add(squash(variant["text"]));
    if (expected.baseDraft === true)
      problems.push(...baseChangeProblems(variant["changes_from_base"], at));
  }
  for (const where of abolishedKeys(raw)) problems.push(`${where}: ${ABOLISHED}`);
  return problems;
}

/**
 * The list a variant gives of what it removed or rewrote of the base draft:
 * its form only. Whether each passage is in the base draft is looked up
 * apart (`checkBaseChanges`) and told to the reviewer, never a refusal: a
 * retyped quote is not a reason to throw a round away. Whether the list is
 * complete, and whether each reason holds, is the reviewer's to judge.
 */
function baseChangeProblems(raw: unknown, at: string): string[] {
  if (!Array.isArray(raw))
    return [
      `${at} needs changes_from_base: a list of the passages of the base draft it removed or substantially rewrote, each with why (an empty list when it kept them all)`,
    ];
  const problems: string[] = [];
  for (const [i, entry] of raw.entries()) {
    const where = `${at}.changes_from_base[${i}]`;
    if (!isRecord(entry)) {
      problems.push(`${where} is not an object`);
      continue;
    }
    if (!nonEmpty(entry["passage"]))
      problems.push(`${where} needs passage: the passage of the base draft, as written there`);
    if (!(BASE_CHANGES as readonly unknown[]).includes(entry["change"]))
      problems.push(`${where}.change must be one of ${BASE_CHANGES.join(", ")}`);
    if (!nonEmpty(entry["why"]))
      problems.push(
        `${where} needs why: what in the goal, the person's words, the direction or a gap of the brief asks for it`,
      );
    else if (entry["why"].length > MAX_NOTE_LENGTH)
      problems.push(tooLong(`${where}.why`, entry["why"].length, MAX_NOTE_LENGTH, "keep it short"));
  }
  return problems;
}

/** One listed change of a variant, with whether the host found its passage in the base draft. */
export interface CheckedBaseChange extends BaseDraftChange {
  variant: string;
  found: boolean;
}

/**
 * Look every passage a variant says it removed or rewrote up in the host's
 * own copy of the base draft. A passage that is not there is not refused: the
 * reviewer is told, and judges what the variant did.
 */
export function checkBaseChanges(
  variants: readonly Variant[],
  baseText: string,
): CheckedBaseChange[] {
  return variants.flatMap((variant) =>
    (variant.changes_from_base ?? []).map((change) => ({
      variant: variant.id,
      ...change,
      found: quotedInMaterial(baseText, change.passage),
    })),
  );
}

/** The variants of a validated doc. */
export function variantsOf(raw: unknown): Variant[] {
  const list = isRecord(raw) && Array.isArray(raw["variants"]) ? raw["variants"] : [];
  return list.filter(isRecord).map((v) => {
    const changes = Array.isArray(v["changes_from_base"])
      ? v["changes_from_base"].filter(isRecord).map((c) => ({
          passage: String(c["passage"]),
          change: c["change"] === "removed" ? ("removed" as const) : ("rewritten" as const),
          why: String(c["why"]),
        }))
      : undefined;
    return {
      id: String(v["id"]),
      approach: String(v["approach"]),
      text: String(v["text"]),
      ...(changes ? { changes_from_base: changes } : {}),
    };
  });
}

/**
 * What the writer was not sure about, as it handed it in: read leniently,
 * since a question is a note to the person and no reason to refuse a round.
 */
export function openQuestionsOf(raw: unknown): string[] {
  const list = isRecord(raw) && Array.isArray(raw["open_questions"]) ? raw["open_questions"] : [];
  return list.filter(nonEmpty).map(squash);
}

// ---------------------------------------------------------------------------
// What the reviewer hands in
// ---------------------------------------------------------------------------

export const FITS = ["yes", "partly", "no"] as const;
export type Fit = (typeof FITS)[number];

export interface Direction {
  id: string;
  /** A few words the person can pick it by. */
  label: string;
  /** What a rewrite in this direction would change in these drafts. */
  change: string;
  /**
   * Set on the one direction that is about something every variant does and
   * nothing asked for (D-106): the words of each variant that show it, as
   * the reviewer copied them. The host looks them up (`habitOf`).
   */
  in_every_variant?: { variant: string; line: string }[];
}

/** The direction about what every variant does unasked, and whether the variants bear it out. */
export interface HabitCheck {
  /** Id of the direction. */
  direction: string;
  lines: { variant: string; line: string; found: boolean }[];
  /** Variants the reviewer showed no words of. */
  missing: string[];
  /** True when the host found the reviewer's words in every variant of the round. */
  holds: boolean;
}

/**
 * Look up the words a reviewer gave for what every variant does unasked
 * (D-106). A quote is checked, not believed, and one that is not there
 * throws nothing away: the direction stays a direction, and is only not said
 * to be in every variant. Whether nobody asked for it is the reviewer's
 * reading; the host cannot check that, and says whose it is.
 */
export function habitOf(
  directions: readonly Direction[],
  variants: readonly Variant[],
): HabitCheck | null {
  // With one variant there is nothing it is alike with.
  if (variants.length < 2) return null;
  const direction = directions.find((d) => (d.in_every_variant ?? []).length > 0);
  if (!direction) return null;
  const lines = (direction.in_every_variant ?? []).map(({ variant, line }) => ({
    variant,
    line,
    found:
      quoteLength(line) >= MIN_RHETORIC_LINE &&
      quotedInMaterial(variants.find((v) => v.id === variant)?.text ?? "", line),
  }));
  const missing = variants.filter((v) => !lines.some((l) => l.variant === v.id)).map((v) => v.id);
  return {
    direction: direction.id,
    lines,
    missing,
    holds:
      missing.length === 0 &&
      variants.every((v) => lines.some((l) => l.variant === v.id && l.found)),
  };
}

export interface DraftReviewDoc {
  schema: "bungo-draft-review/v1";
  reviewed: ReviewTarget[];
  /** (a) Are the principles the right ones for this genre, and well combined. */
  principles: { fit: Fit; notes: string };
  /** (b) Is the content right for its goal. */
  goal: { fit: Fit; notes: string };
  variants: { id: string; notes: string }[];
  directions: Direction[];
  /** One note per bar, when the project has a scoring standard. Notes, not scores. */
  bars?: { bar: string; notes: string }[];
  /** Per entry of the person's feedback and per variant: did the variant answer it. */
  feedback?: ReviewFeedbackItem[];
  /** Every rhetorical line, traced to a quote in the material or rejected, when an entry asks for that. */
  rhetoric?: ReviewRhetoricLine[];
  /** Per variant: what each paragraph gives the reader, and the terms it uses and never explains. */
  reader_value?: ReaderValueItem[];
  /** Per variant, when the round has a base draft: what it dropped or rewrote without a reason. */
  base_draft?: { variant: string; notes: string }[];
  /** Per confirmed term and per variant: did the variant answer it (D-27). */
  reframe?: ReviewReframeItem[];
}

/** The form of `in_every_variant`; left out, null or empty, a direction is an ordinary one. */
function habitProblems(raw: unknown, variantIds: readonly string[], at: string): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return [`${at}.in_every_variant must be a list, or left out`];
  return raw.flatMap((entry, i) => {
    const where = `${at}.in_every_variant[${i}]`;
    if (!isRecord(entry)) return [`${where} is not an object`];
    return [
      ...(variantIds.includes(String(entry["variant"]))
        ? []
        : [`${where}.variant is not one of the variants`]),
      ...(nonEmpty(entry["line"]) ? [] : [`${where} needs line: the words of that variant`]),
    ];
  });
}

function noteProblems(raw: unknown, at: string): string[] {
  if (!nonEmpty(raw)) return [`${at} needs a short note`];
  return raw.length > MAX_NOTE_LENGTH
    ? [tooLong(at, raw.length, MAX_NOTE_LENGTH, "notes are short")]
    : [];
}

/**
 * A draft review counts only for the exact bytes it names. It carries notes
 * on two questions and a few directions; it has no verdict to pass or fail.
 */
export function validateDraftReview(
  raw: unknown,
  expected: {
    targets: readonly ReviewTarget[];
    variantIds: readonly string[];
    /** Bar ids of the project's scoring standard; empty when it has none. */
    barIds: readonly string[];
    /** The entries of the person's feedback the round answers, and the variants as the host holds them. */
    feedback?: { entries: readonly BriefEntry[]; variants: readonly Variant[] };
    /** Set when the review was asked what each paragraph gives the reader: the variants as the host holds them. */
    reader?: { variants: readonly Variant[] };
    /** Set when the round has a base draft: one note per variant on how it treated it. */
    baseDraft?: boolean;
    /** The terms the person confirmed for how the piece should feel: one note per term and variant. */
    reframe?: readonly ReframeBriefTerm[];
  },
): string[] {
  if (!isRecord(raw)) return ["review.json is not a JSON object"];
  const problems: string[] = [];
  problems.push(...schemaProblems(raw, "bungo-draft-review/v1"));
  problems.push(...reviewedProblems(raw["reviewed"], expected.targets));
  for (const key of ["principles", "goal"] as const) {
    const part = raw[key];
    if (!isRecord(part)) {
      problems.push(`${key} needs fit and notes`);
      continue;
    }
    if (!(FITS as readonly unknown[]).includes(part["fit"]))
      problems.push(`${key}.fit must be one of ${FITS.join(", ")}`);
    problems.push(...noteProblems(part["notes"], `${key}.notes`));
  }
  const variants = Array.isArray(raw["variants"]) ? raw["variants"] : [];
  if (!Array.isArray(raw["variants"])) problems.push("variants must be a list");
  for (const id of expected.variantIds) {
    const hit = variants.find((v) => isRecord(v) && v["id"] === id);
    if (!isRecord(hit)) problems.push(`no notes on variant "${id}"`);
    else problems.push(...noteProblems(hit["notes"], `the notes on variant "${id}"`));
  }
  for (const variant of variants) {
    if (isRecord(variant) && !expected.variantIds.includes(String(variant["id"])))
      problems.push(`notes on "${String(variant["id"])}", which is not one of the variants`);
  }
  const directions = raw["directions"];
  if (
    !Array.isArray(directions) ||
    directions.length < DIRECTIONS.min ||
    directions.length > DIRECTIONS.max
  ) {
    problems.push(
      `directions must be a list of ${DIRECTIONS.min} to ${DIRECTIONS.max}${Array.isArray(directions) ? `; it holds ${directions.length}` : ""}`,
    );
  }
  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const [i, direction] of (Array.isArray(directions) ? directions : []).entries()) {
    const at = `directions[${i}]`;
    if (!isRecord(direction)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const id = direction["id"];
    if (typeof id !== "string" || !ITEM_ID.test(id))
      problems.push(
        `${at} needs a short id of lowercase letters, digits and "-", at most ${MAX_ITEM_ID} characters`,
      );
    else if (ids.has(id)) problems.push(`${at}: id "${id}" is used twice`);
    else ids.add(id);
    const label = direction["label"];
    if (!nonEmpty(label)) problems.push(`${at} needs a label of a few words`);
    else if (label.length > MAX_LABEL_LENGTH)
      problems.push(tooLong(`${at}.label`, label.length, MAX_LABEL_LENGTH));
    else if (labels.has(squash(label).toLowerCase()))
      problems.push(`${at} repeats the label of an earlier direction`);
    else labels.add(squash(label).toLowerCase());
    problems.push(...noteProblems(direction["change"], `${at}.change`));
    problems.push(...habitProblems(direction["in_every_variant"], expected.variantIds, at));
  }
  const habits = (Array.isArray(directions) ? directions : []).filter(
    (d) => isRecord(d) && Array.isArray(d["in_every_variant"]) && d["in_every_variant"].length > 0,
  );
  if (habits.length > 1)
    problems.push(`only one direction may have in_every_variant; ${habits.length} have it`);
  if (expected.barIds.length > 0) {
    const bars = Array.isArray(raw["bars"]) ? raw["bars"] : [];
    for (const id of expected.barIds) {
      const hit = bars.find((b) => isRecord(b) && b["bar"] === id);
      if (!isRecord(hit)) problems.push(`no note on bar "${id}" of the project's scoring standard`);
      else problems.push(...noteProblems(hit["notes"], `the note on bar "${id}"`));
    }
  }
  if (expected.reader) problems.push(...validateReaderValue(raw, expected.reader.variants));
  if (expected.baseDraft === true) {
    const notes = Array.isArray(raw["base_draft"]) ? raw["base_draft"] : [];
    if (!Array.isArray(raw["base_draft"]))
      problems.push(
        "base_draft must be a list: one note per variant on how it treated the base draft",
      );
    for (const id of expected.variantIds) {
      const hit = notes.find((n) => isRecord(n) && n["variant"] === id);
      if (!isRecord(hit)) problems.push(`no base_draft note on variant "${id}"`);
      else problems.push(...noteProblems(hit["notes"], `the base_draft note on variant "${id}"`));
    }
    for (const note of notes)
      if (isRecord(note) && !expected.variantIds.includes(String(note["variant"])))
        problems.push(
          `a base_draft note on "${String(note["variant"])}", which is not one of the variants`,
        );
  }
  if (expected.feedback) problems.push(...validateReviewFeedback(raw, expected.feedback));
  if (expected.reframe && expected.reframe.length > 0)
    problems.push(
      ...validateReviewReframe(raw, { terms: expected.reframe, variantIds: expected.variantIds }),
    );
  for (const where of abolishedKeys(raw)) problems.push(`${where}: ${ABOLISHED}`);
  return problems;
}

/**
 * The host binds a review to the targets it handed out, so `reviewed` may be
 * left out. An entry that is there and names another attempt or another tree
 * is refused; a slip in copying the digest is ignored.
 */
function reviewedProblems(raw: unknown, targets: readonly ReviewTarget[]): string[] {
  if (raw !== undefined && raw !== null && !Array.isArray(raw))
    return ["reviewed must be a list when it is given (it may be left out)"];
  const reviewed = Array.isArray(raw) ? raw : [];
  const problems: string[] = [];
  for (const target of targets) {
    const hit = reviewed.find((r) => isRecord(r) && r["role"] === target.role);
    if (isRecord(hit)) problems.push(...reviewedEchoProblems(hit, target));
  }
  return problems;
}

export const CLAIM_STATUSES = ["supported", "unsupported", "unclear"] as const;

export interface FactCheckDoc {
  schema: "bungo-fact-check/v1";
  reviewed: ReviewTarget[];
  claims: {
    variant: string;
    sentence: string;
    status: (typeof CLAIM_STATUSES)[number];
    source?: string | null;
    note?: string;
  }[];
}

export function validateFactCheck(
  raw: unknown,
  expected: { targets: readonly ReviewTarget[]; variantIds: readonly string[] },
): string[] {
  if (!isRecord(raw)) return ["fact-check.json is not a JSON object"];
  const problems: string[] = [];
  problems.push(...schemaProblems(raw, "bungo-fact-check/v1"));
  problems.push(...reviewedProblems(raw["reviewed"], expected.targets));
  const claims = raw["claims"];
  if (!Array.isArray(claims))
    problems.push("claims must be a list (empty when nothing is factual)");
  for (const [i, claim] of (Array.isArray(claims) ? claims : []).entries()) {
    const at = `claims[${i}]`;
    if (!isRecord(claim)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    if (!expected.variantIds.includes(String(claim["variant"])))
      problems.push(`${at}.variant is not one of the variants`);
    if (!nonEmpty(claim["sentence"])) problems.push(`${at} needs the sentence it is about`);
    if (!(CLAIM_STATUSES as readonly unknown[]).includes(claim["status"]))
      problems.push(`${at}.status must be one of ${CLAIM_STATUSES.join(", ")}`);
    else if (claim["status"] === "supported" && !nonEmpty(claim["source"]))
      problems.push(`${at} is marked supported and names no source`);
  }
  return problems;
}

export function validateOutline(raw: unknown): string[] {
  if (!isRecord(raw)) return ["outline.json is not a JSON object"];
  const problems: string[] = [];
  problems.push(...schemaProblems(raw, "bungo-outline/v1"));
  if (!nonEmpty(raw["angle"])) problems.push("angle is required");
  const beats = raw["beats"];
  if (!Array.isArray(beats) || beats.length === 0) problems.push("beats must be a non-empty list");
  for (const [i, beat] of (Array.isArray(beats) ? beats : []).entries()) {
    if (!isRecord(beat) || !nonEmpty(beat["says"])) problems.push(`beats[${i}] needs says`);
  }
  for (const where of abolishedKeys(raw)) problems.push(`${where}: ${ABOLISHED}`);
  return problems;
}

// ---------------------------------------------------------------------------
// The ledger records of the loop
// ---------------------------------------------------------------------------

/** One run of one step of a round, as the host verified and filed it. */
export interface DraftRunRef {
  step: DraftStepId;
  role: RoleId;
  run_id: string;
  attempt_id: string;
  tree_sha256: string;
  /** Where the host's copy of the candidate is, relative to the project root. */
  evidence: string;
}

/** A round the person can read: variants, and an independent review of exactly those bytes. */
export interface DraftRecord {
  type: "draft";
  id: string;
  stage: "copy";
  round: number;
  runs: DraftRunRef[];
  /** The goal the round was written for, and where it came from. */
  goal: { id: string; sha256: string; from: "story" | "project-default" };
  genre: string | null;
  modules: ModuleSwitches;
  /** Ids of the variants, in the writer's order. */
  variants: string[];
  /** The reaction this round answers; absent for the first round. */
  answers?: string;
  /** The feedback record whose entries the round was given; absent when the reaction has none. */
  feedback?: string;
  /**
   * The host's own check of the source quotes the reviewer cited for the
   * rhetorical lines, made against the material the round was written from.
   */
  rhetoric_check?: AnchorLine[];
  /**
   * The reader card the round was written for. An agent wrote it from the
   * goal and the material; it is not the person's words. Absent for rounds
   * written before there was a brief.
   */
  reader?: ReaderCard;
  /**
   * What the round's material explains and what it only names, after the
   * host looked every cited passage up in its own copy of the material.
   */
  material_check?: CheckedClaim[];
  /**
   * What the fill step came to, when the `fill` module was on and the brief
   * found a gap: every gap with the passages fetched for it or the reason
   * nothing was. `material_check` above is the check after it.
   */
  fill?: RoundFill;
  /**
   * The gaps of `material_check` the writer was told to leave out, because
   * nothing in the material explains them: `fill_off` when no source was
   * fetched because the fill module is off, `not_filled` when a fetch ran and
   * they stayed gaps. Absent when no gap was left out, and on rounds recorded
   * before it existed (`leftOut` reads those from `material_check`).
   */
  left_out?: LeftOut;
  /**
   * The technique principles the person picked that this round's writer and
   * reviewer were given: the choice record and the skill ids. Absent when no
   * pick was in force (docs/design/bungo-design.md D-20).
   */
  techniques?: { choice: string; skills: string[] };
  /**
   * The terms the person confirmed for how the piece should feel that this
   * round's writer and reviewer were given, as they were given them, and the
   * reframe records they came from. Absent when none was in force (D-27).
   */
  reframe?: { records: string[]; terms: ReframeBriefTerm[] };
  recorded_at: string;
}

/** Gaps a round's writer was told to leave out, and why nothing filled them. */
export interface LeftOut {
  gaps: string[];
  because: "fill_off" | "not_filled";
}

/**
 * What a round left out without a source: every gap of its material check.
 * Read from the record's own `left_out` when it has one; for an older round,
 * from its material check and its modules.
 */
export function leftOut(
  record: Pick<DraftRecord, "material_check" | "modules" | "fill" | "left_out">,
): LeftOut | null {
  if (record.left_out) return record.left_out.gaps.length > 0 ? record.left_out : null;
  const gaps = (record.material_check ?? []).filter((c) => c.status === "gap").map((c) => c.id);
  if (gaps.length === 0) return null;
  return { gaps, because: record.modules.fill && record.fill ? "not_filled" : "fill_off" };
}

/** How the person said a round reads, and where they want the next one to go. */
export interface ReactionRecord {
  type: "reaction";
  id: string;
  stage: "copy";
  /** The draft record the words are about. */
  draft: string;
  round: number;
  /**
   * The rewrite record the words are about, when they are about a rewrite
   * rather than a draft round (D-36). The draft loop ignores a reaction
   * with this set: it answers the rewrite, not a round.
   */
  rewrite?: string;
  /**
   * The series record the words are about, when they are about a bible
   * rather than a draft round (D-38). The draft loop ignores a reaction
   * with this set: it answers the bible, not a round.
   */
  series?: string;
  /** The person's own words, unedited. */
  words: string;
  direction: ChosenDirection;
  /**
   * Typed by the person at a terminal, or replayed from a record of what
   * they said elsewhere and labelled as that. A replay is never a
   * confirmation; see `ReplaySource`.
   */
  source: WordsSource;
  recorded_at: string;
}

export type ChosenDirection =
  | { from: "reviewer"; id: string; label: string; change: string }
  /** The person typed a direction of their own. */
  | { from: "person"; words: string }
  | { from: "none" };

/**
 * What a person accepted as the piece (D-58). A record without one accepted
 * a variant, as every record before 0.19.0 did.
 *   variant   a variant of a draft round (the record's draft and variant)
 *   own-text  text the person wrote or settled themself, named by its file:
 *             the host's copy, its digest and size, and the path it was
 *             given as. It is theirs, not a variant.
 *   rewrite   a rewrite's script, named by its id, with script_sha256, the
 *             canonical-JSON digest (digestJson) of the script as the host
 *             read it (neither the bytes of accepted/script.json nor of
 *             copy.md), and the tree digest of the evidence it was read from
 * Records before 0.19.0 carry no piece; new variant acceptances carry
 * { kind: "variant" }.
 */
export type AcceptedPiece =
  | { kind: "variant" }
  | { kind: "own-text"; sha256: string; bytes: number; from: string; copy: string }
  | { kind: "rewrite"; rewrite: string; script_sha256: string; tree_sha256: string };

/**
 * The word a rewrite's or a bible's base names in place of a variant when
 * the base copy is the person's own text, accepted as the piece (D-58).
 */
export const OWN_TEXT_VARIANT = "own-text";

/** The kind of what an acceptance accepted: a variant unless it says otherwise. */
export function acceptedKind(record: Pick<AcceptanceRecord, "piece">): AcceptedPiece["kind"] {
  return record.piece?.kind ?? "variant";
}

/** The person's decision that a piece is final: a variant, their own text or a rewrite. Not a publication. */
export interface AcceptanceRecord {
  type: "acceptance";
  id: string;
  /** copy for a variant or the person's own text; script for a rewrite. */
  stage: "copy" | "script";
  /** The draft round it is bound to; "" when the person's own text was accepted before any round. */
  draft: string;
  /** That round's number; 0 with no round. */
  round: number;
  /** The variant accepted; "" when the piece is not a variant. */
  variant: string;
  /** What was accepted; absent on a variant acceptance from before 0.19.0. */
  piece?: AcceptedPiece;
  /** What the person said about it, unedited. May be empty: the decision is the confirmation. */
  verbatim: string;
  /** Tree digest of the writer's candidate the variant is in. */
  bound_sha256: string;
  /** Where the host wrote the accepted text, relative to the project root. */
  output: string;
  source: PersonSource;
  recorded_at: string;
}

export interface DraftState {
  rounds: DraftRecord[];
  latest: DraftRecord | null;
  /** The person's latest reaction to the latest round, when it is still unanswered. */
  reaction: ReactionRecord | null;
  /** Set when the latest round is accepted and nothing was said after that. */
  acceptance: AcceptanceRecord | null;
  /**
   *   draft     a round can be written now
   *   feel      the latest round waits for the person
   *   cap       the project's round cap is reached; the person accepts or raises it
   *   accepted  the person accepted the latest round
   */
  next: "draft" | "feel" | "cap" | "accepted";
}

/**
 * Where a story stands in the draft loop. `maxRounds` is the project's cap
 * on rounds; null when it sets none (then no round is written at all, see
 * the host).
 */
export function draftState(story: Pick<Story, "records">, maxRounds: number | null): DraftState {
  const rounds = story.records.filter((r): r is DraftRecord => r.type === "draft");
  const latest = rounds[rounds.length - 1] ?? null;
  // Typed at a terminal or relayed word for word: both are the person's own.
  const human = (r: { source?: WordsSource }): boolean => fromPerson(r.source);
  if (!latest) {
    // The person's own text can be accepted before any round is written (D-58).
    const own = story.records.findLast(
      (r): r is AcceptanceRecord =>
        r.type === "acceptance" && r.stage === "copy" && r.draft === "" && human(r),
    );
    return own
      ? { rounds, latest, reaction: null, acceptance: own, next: "accepted" }
      : { rounds, latest, reaction: null, acceptance: null, next: "draft" };
  }
  const after = story.records.slice(story.records.indexOf(latest) + 1);
  // A replayed reaction moves the loop on like a typed one: the next round
  // may be written from it, marked as replayed. It confirms nothing.
  const said = (r: { source?: WordsSource }): boolean => human(r) || r.source?.kind === "replay";
  const reactions = after.filter(
    (r): r is ReactionRecord =>
      r.type === "reaction" &&
      r.rewrite === undefined &&
      r.series === undefined &&
      r.draft === latest.id &&
      said(r) &&
      !disowned(story, r.id),
  );
  // An accepted rewrite is a script; it does not settle the draft loop (D-58).
  const acceptances = after.filter(
    (r): r is AcceptanceRecord =>
      r.type === "acceptance" && r.stage !== "script" && r.draft === latest.id && human(r),
  );
  const reaction = reactions[reactions.length - 1] ?? null;
  const acceptance = acceptances[acceptances.length - 1] ?? null;
  // Whichever the person said last stands: a reaction after an acceptance reopens the piece.
  if (acceptance && (!reaction || after.indexOf(acceptance) > after.indexOf(reaction)))
    return { rounds, latest, reaction: null, acceptance, next: "accepted" };
  if (!reaction) return { rounds, latest, reaction: null, acceptance: null, next: "feel" };
  return {
    rounds,
    latest,
    reaction,
    acceptance: null,
    next: maxRounds !== null && rounds.length >= maxRounds ? "cap" : "draft",
  };
}

/**
 * Read the person's answer to the offered directions: a number or an id
 * picks one, nothing picks none, anything else is a direction of their own.
 */
export function parseDirection(answer: string, offered: readonly Direction[]): ChosenDirection {
  const typed = answer.trim();
  if (typed === "") return { from: "none" };
  const index = /^\d+$/.test(typed) ? Number(typed) - 1 : -1;
  const picked = offered[index] ?? offered.find((d) => d.id === typed.toLowerCase());
  if (picked)
    return { from: "reviewer", id: picked.id, label: picked.label, change: picked.change };
  return { from: "person", words: answer };
}

/** Read which variant the person means: its id or its number. Null when it is neither. */
export function parseVariant(answer: string, ids: readonly string[]): string | null {
  const typed = answer.trim().toLowerCase();
  if (typed === "") return null;
  if (ids.includes(typed)) return typed;
  const index = /^\d+$/.test(typed) ? Number(typed) - 1 : -1;
  return ids[index] ?? null;
}

/** A few plain words for where a reaction points, used as its voice-log direction. */
export function directionLabel(direction: ChosenDirection): string {
  if (direction.from === "reviewer") return direction.label;
  if (direction.from === "person") {
    const words = squash(direction.words);
    return words.length > MAX_LABEL_LENGTH ? `${words.slice(0, MAX_LABEL_LENGTH - 1)}…` : words;
  }
  return "no direction chosen";
}

/** What the next round's packet carries about the person's reaction. */
export interface RewriteBrief {
  schema: "bungo-reaction/v1";
  reaction: string;
  /** The round the person read. */
  round: number;
  /** The person's own words, unedited. */
  words: string;
  direction: ChosenDirection;
  /** For a replay: where the person said it, as stated by whoever ran the replay. */
  replayed_from?: string;
  note: string;
}

export function rewriteBrief(reaction: ReactionRecord): RewriteBrief {
  const replay = reaction.source.kind === "replay" ? reaction.source : null;
  return {
    schema: "bungo-reaction/v1",
    reaction: reaction.id,
    round: reaction.round,
    words: reaction.words,
    direction: reaction.direction,
    ...(replay ? { replayed_from: replay.said_at } : {}),
    note: replay
      ? "The words were replayed from a record of what the person said elsewhere. The person has not confirmed them. They still outrank the reviewer's notes."
      : "The words are the person's own, said after reading the previous round. They outrank the reviewer's notes.",
  };
}

// ---------------------------------------------------------------------------
// Compounding: reactions add up to a principles update
// ---------------------------------------------------------------------------

/**
 * Whether a principles update is due. `threshold` is the project's; when it
 * sets none bungo only reports the count and never says "due".
 */
export function principlesUpdate(
  reactions: number,
  threshold: number | undefined,
): { reactions: number; threshold: number | null; due: boolean } {
  return {
    reactions,
    threshold: threshold ?? null,
    due: threshold !== undefined && reactions >= threshold,
  };
}

// ---------------------------------------------------------------------------
// Names hc accepts
// ---------------------------------------------------------------------------

/** hc terminal names: a lowercase letter, then up to 31 of a-z 0-9 _ -. */
export const TERMINAL_NAME = /^[a-z][a-z0-9_-]{0,31}$/;

/**
 * A terminal name for one attempt of one run: short, unique, and readable
 * enough to pick out in a list. The run id itself is too long for hc, so the
 * name carries a tag and a digest of the run id; labels carry the rest.
 */
export function terminalName(tag: string, runId: string, round: number, attempt: number): string {
  const tail = `-${sha256(runId).slice(0, 8)}-r${round}a${attempt}`;
  const clean = tag
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const head = `b-${clean}`.slice(0, 32 - tail.length).replace(/-+$/, "");
  return `${head}${tail}`;
}
