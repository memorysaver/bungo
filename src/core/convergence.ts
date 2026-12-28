/**
 * Principle convergence (D-59): which of the person's words no principles
 * update has answered yet, and what bungo offers about them.
 *
 * Pure logic over what the host read. Convergence is offered, never run by
 * itself: the offer names a command, and only the person's keep or drop in
 * `bungo setup principles` changes a principle skill (rule 10). There is no
 * threshold here (rule 13): pending means that words exist that no recorded
 * principles update answered, not a count that reaches a number.
 */
import { digestJson } from "./digest.ts";
import { fromPerson, type PersonSource } from "./next.ts";
import {
  type ConflictKind,
  conflictNeedsDiscussion,
  type FlagDecision,
  pointsSinceUpdate,
  type PrincipleEdit,
  type PrinciplesUpdate,
  reactionsSinceUpdate,
  type SkillText,
  squash,
  type VoiceLogEntry,
} from "./setup.ts";

/** A direction of the person's is handed to the `principles` task under this ref: story id and material name. */
export function directionRef(story: string, name: string): string {
  return `direction/${story}/${name}`;
}

/** A person's own direction (`bungo direction --decided-by person`), as the host read it from a story. */
export interface PersonDirection {
  ref: string;
  story: string;
  /** The material name it is kept under in the story. */
  name: string;
  /** Digest of the words, kept with the ref as an integrity check. */
  sha256: string;
  words: string;
  source: PersonSource;
  added_at: string;
  /** True when the person marked it as a request for the rule itself to change (`--house-rule`). */
  house_rule: boolean;
  /** When the mark was added; a mark added after an update answered the direction makes it pending again. */
  house_rule_marked_at?: string;
}

/** A person's current decision on an audit finding, handed to the `principles` task as an input. */
export interface AuditDecisionInput {
  ref: string;
  flag_id: string;
  skill: string;
  /** The principle section the finding is about, as the host split it. */
  section: string;
  verdict: string;
  /** The person's decision, in their own words. */
  words: string;
  source: PersonSource;
  recorded_at: string;
}

/** What the person said when they took a piece is handed to the `principles` task under this ref (D-107). */
export function acceptanceRef(story: string, record: string): string {
  return `acceptance/${story}/${record}`;
}

/** What the person said on accepting a piece, as the host read it from the ledger. An acceptance without words is none. */
export interface AcceptanceWords {
  ref: string;
  story: string;
  words: string;
  source: PersonSource;
  recorded_at: string;
}

/** Refs every recorded principles update answered. */
export function answeredRefs(updates: readonly PrinciplesUpdate[]): Set<string> {
  return new Set(updates.flatMap((update) => update.entries ?? []));
}

export interface PendingConvergence {
  /** Voice-log reactions no update answered. */
  reactions: string[];
  /** Points the person confirmed from reactions that no update answered. */
  points: string[];
  /** The person's directions, by ref, that no update answered. */
  directions: string[];
  /** The person's decisions on audit findings, by ref, that no update answered. */
  audit_decisions: string[];
  /** What the person said on accepting a piece, by ref, that no update answered (D-107). */
  acceptances: string[];
  /** Pending directions the person marked as a request for the rule itself to change. */
  house_rule: string[];
  total: number;
}

/**
 * The person-words on record that no principles update answered: the inputs
 * a `principles` task can rest an edit on. An agent's direction is never one
 * (D-58), and neither are the voice log's choice and feedback entries.
 */
export function pendingConvergence(input: {
  voiceLog: readonly VoiceLogEntry[];
  updates: readonly PrinciplesUpdate[];
  directions: readonly PersonDirection[];
  auditDecisions: readonly AuditDecisionInput[];
  acceptances: readonly AcceptanceWords[];
}): PendingConvergence {
  const answered = answeredRefs(input.updates);
  // When the proposal that last answered each ref was made: a house-rule mark
  // added after that asks for the rule itself to change, which that proposal
  // was not given. Updates from before `proposed_at` go by when they were recorded.
  const answeredAt = new Map<string, string>();
  for (const update of input.updates) {
    const at = update.proposed_at ?? update.recorded_at;
    for (const ref of update.entries ?? [])
      if ((answeredAt.get(ref) ?? "") < at) answeredAt.set(ref, at);
  }
  const reactions = reactionsSinceUpdate(input.voiceLog, input.updates).map((e) => e.id);
  const points = pointsSinceUpdate(input.voiceLog, input.updates).map((e) => e.id);
  const directions = input.directions.filter(
    (d) =>
      fromPerson(d.source) &&
      (!answered.has(d.ref) ||
        (d.house_rule &&
          d.house_rule_marked_at !== undefined &&
          d.house_rule_marked_at > (answeredAt.get(d.ref) ?? ""))),
  );
  const audit = input.auditDecisions.filter((d) => !answered.has(d.ref)).map((d) => d.ref);
  const acceptances = input.acceptances
    .filter((a) => fromPerson(a.source) && !answered.has(a.ref))
    .map((a) => a.ref);
  return {
    reactions,
    points,
    directions: directions.map((d) => d.ref),
    audit_decisions: audit,
    acceptances,
    house_rule: directions.filter((d) => d.house_rule).map((d) => d.ref),
    total: reactions.length + points.length + directions.length + audit.length + acceptances.length,
  };
}

/**
 * Where the latest proposal for convergence stands.
 *   none                 no proposal waits: one is made with `setup assist principles`
 *   in_flight            a principles or principles-review run is under way
 *   stale                a proposal was made against principle skills that changed since, or some of the
 *                        person's words it was given were removed or revised since: a new one is needed
 *   held                 a proposal is collected and not reviewed yet
 *   review_failed        the review passed no edit; a new proposal is given the findings
 *   conflicts_undecided  edits that passed declare conflicts the person has not decided yet
 *   nothing_proposed     the latest proposal found nothing to change, or only what the person dropped
 *                        before: there is nothing for them to decide (D-107)
 *   ready                a reviewed proposal waits for the person's keep or drop
 */
export type ProposalStage =
  | { kind: "none" }
  | { kind: "in_flight"; run_id: string; task: string }
  | { kind: "stale" }
  | { kind: "held" }
  | { kind: "review_failed" }
  | { kind: "nothing_proposed" }
  | { kind: "conflicts_undecided"; flags: string[] }
  | { kind: "ready" };

export interface ConvergenceOffer {
  pending: PendingConvergence;
  stage: ProposalStage;
  /** How many of the pending words the latest proposal was not given: what a new one would be made for. */
  unproposed: number;
  /** Whether accepting a piece drafts a proposal by itself (`compounding.propose_on_accept`, D-107). */
  on_accept: boolean;
  /**
   * Whether the story the step was about stands between pieces: no round yet,
   * or the piece accepted. Null when no story is in view (`setup status`).
   */
  between_pieces: boolean | null;
  /**
   * The person's pending directions marked as a house rule, for the story in
   * view (every story when none is): those the drafted proposal was given
   * after the mark, and those it was not. Only the first lift D-21's boundary.
   */
  house_rule: { in_proposal: string[]; not_in_proposal: string[] };
  /** Undecided audit findings that a principle rests on no person's words: questions for the person. */
  basis_questions: string[];
  /** Other undecided audit findings. */
  audit_findings: string[];
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** What the pending words are, in a few words. */
export function pendingParts(pending: PendingConvergence): string {
  const parts = [
    pending.reactions.length > 0 ? plural(pending.reactions.length, "reaction") : "",
    pending.points.length > 0 ? plural(pending.points.length, "confirmed point") : "",
    pending.directions.length > 0 ? plural(pending.directions.length, "direction") : "",
    pending.audit_decisions.length > 0
      ? plural(
          pending.audit_decisions.length,
          "decision on an audit finding",
          "decisions on audit findings",
        )
      : "",
    pending.acceptances.length > 0
      ? plural(
          pending.acceptances.length,
          "thing said on accepting a piece",
          "things said on accepting a piece",
        )
      : "",
  ].filter((p) => p !== "");
  return parts.join(", ");
}

/** True when there is anything to offer: pending words, a proposal waiting, or a question from an audit. */
export function offerShown(offer: ConvergenceOffer): boolean {
  // Words that a proposal already read and found nothing in are not put to
  // the person again: they go along with what is said next (D-107).
  const read = offer.stage.kind === "nothing_proposed" && offer.unproposed === 0;
  const deadEnd = read || (offer.stage.kind === "stale" && offer.pending.total === 0);
  return (
    (offer.pending.total > 0 && !read) ||
    (offer.stage.kind !== "none" && !deadEnd) ||
    offer.basis_questions.length > 0 ||
    offer.audit_findings.length > 0
  );
}

/**
 * The lines that offer principle convergence. They name what is pending and
 * the one command that moves it on; they never run it. The request to keep
 * or drop edits is offered between pieces (D-21's boundary); inside a piece
 * it is only announced, unless the drafted proposal was made, after the mark,
 * from a direction of the person's on this story that carries the house-rule
 * mark: they asked for the rule itself to change now. A stale proposal with
 * nothing of the person's pending names no command: a new one would refuse.
 */
export function offerLines(offer: ConvergenceOffer): string[] {
  if (!offerShown(offer)) return [];
  const lines: string[] = [];
  const { pending, stage } = offer;
  const houseRule = offer.house_rule.in_proposal.length > 0;
  const drafted =
    stage.kind === "held" || stage.kind === "conflicts_undecided" || stage.kind === "ready";
  const read = stage.kind === "nothing_proposed" && offer.unproposed === 0;
  if (pending.total > 0 && !read)
    lines.push(
      `Principle convergence pending: ${plural(pending.total, "piece")} of the person's words on record that no principles update has answered (${pendingParts(pending)}).`,
    );
  const askNow = offer.between_pieces !== false || houseRule;
  switch (stage.kind) {
    case "none":
    case "nothing_proposed":
    case "review_failed":
      if (pending.total > 0 && !read)
        lines.push(
          `${offer.on_accept && offer.between_pieces === false ? "  bungo does it by itself when the person accepts the piece. To have it now" : "  Next for it"}: bungo setup converge (an agent proposes edits resting on those words, each edit declaring any conflict with a principle on record; an independent review follows; nothing changes until the person keeps an edit)${stage.kind === "review_failed" ? ". The last proposal passed no edit in review; the new one is given the findings" : ""}.`,
        );
      break;
    case "in_flight":
      lines.push(
        `  A ${stage.task} run is under way (${stage.run_id}): bungo setup converge waits for it and goes on`,
      );
      break;
    case "stale":
      if (pending.total === 0) break;
      lines.push(
        "  The drafted proposal was made against principle skills, or words of the person's, that changed since; it can no longer be reviewed or kept. Next for it: bungo setup converge (a new proposal)",
      );
      break;
    case "held":
      lines.push(
        "  A proposal is collected and not reviewed yet: bungo setup converge has it reviewed",
      );
      break;
    case "conflicts_undecided":
      lines.push(
        `  The reviewed proposal declares ${plural(stage.flags.length, "conflict")} with principles on record. Each is discussed with the person before any keep or drop: \`bungo setup status\` shows the old passage, the new requirement and the person's words behind each; record what the person decides in their words: bungo setup decide --flag <id prefix> (${stage.flags.map((f) => f.slice(0, 12)).join(", ")}).`,
      );
      break;
    case "ready":
      lines.push(
        askNow
          ? "  A reviewed proposal waits for the person to keep or drop each edit: bungo setup principles"
          : "  A reviewed proposal is drafted. It is offered between pieces (after this piece is accepted, or on a story with no round yet); `bungo setup principles` can be run at any time.",
      );
      break;
  }
  if (houseRule && offer.between_pieces === false && drafted)
    lines.push(
      "  The person asked, in a direction marked as a house rule, for the rule itself to change, and the drafted proposal was given that direction, so it is offered inside the piece. Conflicts with principles on record are checked first and discussed with the person before any keep or drop.",
    );
  if (offer.house_rule.not_in_proposal.length > 0 && drafted)
    lines.push(
      `  The person's direction marked as a house rule (${offer.house_rule.not_in_proposal.join(", ")}) is not in the drafted proposal, or was marked after it was drafted: that proposal is not offered inside the piece on its account. A new proposal takes it: bungo setup assist principles`,
    );
  if (offer.basis_questions.length > 0)
    lines.push(
      `  The principles audit found ${plural(offer.basis_questions.length, "principle section")} that rest on no words of the person's on record. Each stays as it is; ask the person whether they agree with it, and record their answer in their words: bungo setup decide --flag <id prefix> (with --agree when they agree) (${offer.basis_questions.map((f) => f.slice(0, 12)).join(", ")}).`,
    );
  if (offer.audit_findings.length > 0)
    lines.push(
      `  The principles audit raised ${plural(offer.audit_findings.length, "finding")} the person has not decided: bungo setup status lists them; bungo setup decide --flag <id prefix> records the person's words (${offer.audit_findings.map((f) => f.slice(0, 12)).join(", ")}).`,
    );
  return lines;
}

// ---------------------------------------------------------------------------
// Where each principle skill is composed
// ---------------------------------------------------------------------------

/** One place a rules layer composes a skill: the layer file, the scope it stands for, and the genre when it is a genre's. */
export interface ComposedBy {
  /** The layer, as `shared`, `brand/<id>`, `series/<id>` or `story/<id>`. */
  layer: string;
  scope: "project" | "brand" | "genre" | "series" | "story";
  genre?: string;
  /** Where in the layer the skill is named, e.g. `skills.principles` or `techniques`. */
  at: string;
}

const LAYER_SCOPE: Record<string, ComposedBy["scope"]> = {
  shared: "project",
  brand: "brand",
  series: "series",
  story: "story",
};

/**
 * Every place a layer names a skill, found by walking the layer as written.
 * Routing names models, never skills, and is not walked. Under `genres`, the
 * skill is the genre's, whatever layer declares the genre.
 */
export function composedBy(
  layers: readonly { label: string; kind: string; doc: unknown }[],
  skillId: string,
): ComposedBy[] {
  const out: ComposedBy[] = [];
  for (const layer of layers) {
    const walk = (value: unknown, at: string[], genre: string | undefined): void => {
      if (typeof value === "string") {
        if (value === skillId)
          out.push({
            layer: layer.label,
            scope: genre !== undefined ? "genre" : (LAYER_SCOPE[layer.kind] ?? "project"),
            ...(genre !== undefined ? { genre } : {}),
            at: at.filter((p) => !/^\d+$/.test(p)).join("."),
          });
        return;
      }
      if (Array.isArray(value)) {
        value.forEach((item, i) => walk(item, [...at, String(i)], genre));
        return;
      }
      if (value === null || typeof value !== "object") return;
      for (const [key, item] of Object.entries(value)) {
        if (at.length === 0 && (key === "routing" || key === "script_types")) continue;
        const inGenre = at.length === 1 && at[0] === "genres" ? key : genre;
        walk(item, [...at, key], inGenre);
      }
    };
    walk(layer.doc, [], undefined);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Principle conflicts declared by reviewed edits
// ---------------------------------------------------------------------------

/**
 * A conflict an edit that passed review declared with a passage on record,
 * copied by the host into the setup dir when the review was collected.
 * Its identity is the skill, the quoted passage and the edit's new text (for
 * a remove: its change type and find), so it changes when either wording does.
 */
export interface PrincipleConflictFlag {
  id: string;
  /** The proposal the edit belongs to, and the review that passed it. */
  run_id: string;
  review_run_id: string;
  edit_id: string;
  skill: string;
  quote: string;
  kind: ConflictKind;
  /** False for a duplicate: it is noted and settled without discussion. */
  discuss: boolean;
  edit: {
    skill: string;
    change: PrincipleEdit["change"];
    find?: string;
    text?: string;
    because: string[];
  };
  linked_edit?: string;
  /** The linked edit as it changes the passage, so the person sees what it removes or puts in its place. */
  linked?: {
    skill: string;
    change: PrincipleEdit["change"];
    find?: string;
    text?: string;
    /** The person's words the linked edit rests on, by ref. */
    because?: string[];
  };
  recorded_at: string;
}

export interface PrincipleConflictRecord {
  schema: "bungo-principle-conflicts/v1";
  flags: PrincipleConflictFlag[];
}

/**
 * A conflict's identity: the passage on record, the edit's new text and, when
 * another edit changes the passage, what that linked edit does to it. The
 * person decides on all of it, so a different linked edit is a new question.
 */
export function conflictFlagId(
  conflict: { skill: string; quote: string },
  edit: Pick<PrincipleEdit, "change" | "find" | "text">,
  linked?: Pick<PrincipleEdit, "skill" | "change" | "find" | "text">,
): string {
  return digestJson({
    kind: "principle-conflict",
    skill: conflict.skill,
    quote: squash(conflict.quote),
    new: edit.text !== undefined ? squash(edit.text) : `${edit.change}:${squash(edit.find ?? "")}`,
    ...(linked !== undefined
      ? {
          linked: {
            skill: linked.skill,
            change: linked.change,
            find: squash(linked.find ?? ""),
            text: squash(linked.text ?? ""),
          },
        }
      : {}),
  });
}

/** The conflict flags of the edits that passed review: what the person is asked about, and what is only noted. */
export function conflictFlags(
  edits: readonly PrincipleEdit[],
  outcomes: ReadonlyMap<string, "pass" | "fail">,
  at: { run_id: string; review_run_id: string; recorded_at: string },
): PrincipleConflictFlag[] {
  const out: PrincipleConflictFlag[] = [];
  for (const edit of edits) {
    if (outcomes.get(edit.id) !== "pass") continue;
    for (const conflict of edit.conflicts ?? []) {
      const other =
        conflict.edit !== undefined ? edits.find((e) => e.id === conflict.edit) : undefined;
      const id = conflictFlagId(conflict, edit, other);
      const discuss = conflictNeedsDiscussion(conflict.kind);
      const seen = out.findIndex((f) => f.id === id);
      // The same passage against the same new text is one question; a kind
      // that changes what the passage asks wins over a duplicate.
      if (seen !== -1 && (out[seen]?.discuss === true || !discuss)) continue;
      if (seen !== -1) out.splice(seen, 1);
      out.push({
        id,
        run_id: at.run_id,
        review_run_id: at.review_run_id,
        edit_id: edit.id,
        skill: conflict.skill,
        quote: conflict.quote,
        kind: conflict.kind,
        discuss,
        edit: {
          skill: edit.skill,
          change: edit.change,
          ...(edit.find !== undefined ? { find: edit.find } : {}),
          ...(edit.text !== undefined ? { text: edit.text } : {}),
          because: edit.because.slice(),
        },
        ...(conflict.edit !== undefined ? { linked_edit: conflict.edit } : {}),
        ...(other !== undefined
          ? {
              linked: {
                skill: other.skill,
                change: other.change,
                ...(other.find !== undefined ? { find: other.find } : {}),
                ...(other.text !== undefined ? { text: other.text } : {}),
                because: other.because.slice(),
              },
            }
          : {}),
        recorded_at: at.recorded_at,
      });
    }
  }
  return out;
}

/** The person's decision on a principle conflict, in their own words. It is not voice-log material. */
export interface PrincipleConflictDecision extends FlagDecision {
  skill: string;
  quote: string;
  kind: ConflictKind;
  /** The edit's new text, or its change and find for a remove, as the person was shown it. */
  new: string;
}

export interface PrincipleConflictDecisionFile {
  schema: "bungo-principle-conflict-decisions/v1";
  decisions: PrincipleConflictDecision[];
}

// ---------------------------------------------------------------------------
// The principles audit
// ---------------------------------------------------------------------------

export const AUDIT_VERDICTS = [
  "coherent",
  "scope_too_wide",
  "scope_too_narrow",
  "contradicts",
  "duplicates",
  "no_person_words",
  "stale",
] as const;
export type AuditVerdict = (typeof AUDIT_VERDICTS)[number];

/** One section of a principle skill, as the host split it: a heading and the text up to the next one. */
export interface PrincipleSection {
  id: string;
  skill: string;
  /** The heading line without its marks; empty for text before the first heading. */
  heading: string;
  text: string;
}

const HEADING = /^#{1,6}\s+(.*)$/;

/**
 * The sections of a principle skill's markdown: front matter is left out, a
 * heading starts a section and a section with nothing under its heading is
 * part of the next one. The id changes only with the section's wording.
 */
export function principleSections(skill: string, texts: readonly string[]): PrincipleSection[] {
  const out: PrincipleSection[] = [];
  for (const raw of texts) {
    const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
    let heading = "";
    let lines: string[] = [];
    const flush = (): void => {
      const text = lines.join("\n").trim();
      const content = lines
        .filter((l) => !HEADING.test(l))
        .join("\n")
        .trim();
      if (content !== "")
        out.push({
          id: `s-${digestJson({ skill, text: squash(text) }).slice(0, 12)}`,
          skill,
          heading,
          text,
        });
    };
    for (const line of body.split(/\r?\n/)) {
      const match = HEADING.exec(line);
      if (match) {
        const pending = lines
          .filter((l) => !HEADING.test(l))
          .join("")
          .trim();
        if (pending !== "") {
          flush();
          lines = [];
        }
        heading = (match[1] ?? "").trim();
        lines.push(line);
        continue;
      }
      lines.push(line);
    }
    flush();
  }
  const seen = new Set<string>();
  return out.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
}

export interface AuditVerdictItem {
  section_id: string;
  verdict: AuditVerdict;
  quote: string;
  other_skill?: string;
  other_quote?: string;
  note: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * The host's check of an audit: one verdict for every section it laid out,
 * and every quote found word for word where the verdict says it is. An
 * audit that misses a section, or quotes what is not there, is rejected.
 */
export function validatePrinciplesAudit(
  raw: unknown,
  expected: { sections: readonly PrincipleSection[]; skills: readonly SkillText[] },
): string[] {
  if (!isRecord(raw)) return ["principles-audit.json is not a JSON object"];
  const problems: string[] = [];
  const verdicts = raw["verdicts"];
  if (!Array.isArray(verdicts))
    return ["verdicts must be a list: one verdict for every section in the scope input"];
  const seen = new Set<string>();
  for (const [i, item] of verdicts.entries()) {
    const at = `verdicts[${i}]`;
    if (!isRecord(item)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const section = expected.sections.find((s) => s.id === item["section_id"]);
    if (!section) {
      problems.push(`${at}.section_id is not a section of the scope input`);
      continue;
    }
    if (seen.has(section.id)) problems.push(`${at}: section ${section.id} has a verdict already`);
    seen.add(section.id);
    const verdict = item["verdict"];
    if (!(AUDIT_VERDICTS as readonly unknown[]).includes(verdict))
      problems.push(`${at}.verdict must be one of ${AUDIT_VERDICTS.join(", ")}`);
    const quote = item["quote"];
    if (!nonEmpty(quote)) problems.push(`${at} needs quote: a passage of the section, exactly`);
    else if (!section.text.includes(quote))
      problems.push(
        `${at}.quote is not in section ${section.id} of "${section.skill}" word for word`,
      );
    if (verdict === "contradicts" || verdict === "duplicates") {
      const other = expected.skills.find((s) => s.id === item["other_skill"]);
      const otherQuote = item["other_quote"];
      if (!other) problems.push(`${at}.other_skill must name a principle skill of the scope input`);
      else if (!nonEmpty(otherQuote) || !other.texts.some((t) => t.includes(otherQuote)))
        problems.push(`${at}.other_quote is not in "${other.id}" word for word`);
    }
    if (!nonEmpty(item["note"])) problems.push(`${at} needs a note`);
  }
  for (const section of expected.sections)
    if (!seen.has(section.id))
      problems.push(`section ${section.id} of "${section.skill}" has no verdict`);
  return problems;
}

/**
 * A finding of an audit: a verdict other than coherent. Its identity is the
 * skill, the section's wording and the verdict kind, with the other passage
 * for a contradiction or a duplicate and the composing layers for a scope
 * verdict, so a decided finding is not raised again until one of them changes.
 */
export interface AuditFinding {
  id: string;
  skill: string;
  section_id: string;
  heading: string;
  section: string;
  verdict: Exclude<AuditVerdict, "coherent">;
  quote: string;
  other_skill?: string;
  other_quote?: string;
  /** For a scope verdict: the layers that composed the skill when it was raised. */
  layers?: string[];
  note: string;
  /** The audit run that first raised it, kept as provenance. */
  raised_by: string;
}

export interface PrinciplesAuditRecord {
  schema: "bungo-principles-audit-record/v1";
  run_id: string;
  attempt_id: string;
  recorded_at: string;
  /** The principle skills audited, as locked when the audit was dispatched. */
  skills: { id: string; tree_sha256: string }[];
  sections: number;
  findings: AuditFinding[];
}

export function auditFindingId(input: {
  skill: string;
  section: string;
  verdict: string;
  other_quote?: string;
  layers?: readonly string[];
}): string {
  return digestJson({
    kind: "principles-audit",
    skill: input.skill,
    section: squash(input.section),
    verdict: input.verdict,
    ...(input.other_quote !== undefined ? { other: squash(input.other_quote) } : {}),
    ...(input.layers !== undefined ? { layers: [...input.layers].sort() } : {}),
  });
}

/** The findings of a validated audit, each with its identity and the run that first raised it. */
export function auditFindings(
  raw: unknown,
  sections: readonly PrincipleSection[],
  layersOf: (skill: string) => string[],
  runId: string,
  previous: readonly AuditFinding[],
): AuditFinding[] {
  const verdicts = isRecord(raw) && Array.isArray(raw["verdicts"]) ? raw["verdicts"] : [];
  const out: AuditFinding[] = [];
  for (const item of verdicts.filter(isRecord)) {
    const verdict = item["verdict"] as AuditVerdict;
    if (verdict === "coherent") continue;
    const section = sections.find((s) => s.id === item["section_id"]);
    if (!section) continue;
    const pair = verdict === "contradicts" || verdict === "duplicates";
    const scope = verdict === "scope_too_wide" || verdict === "scope_too_narrow";
    const layers = scope ? layersOf(section.skill) : undefined;
    const id = auditFindingId({
      skill: section.skill,
      section: section.text,
      verdict,
      ...(pair && typeof item["other_quote"] === "string"
        ? { other_quote: item["other_quote"] }
        : {}),
      ...(layers !== undefined ? { layers } : {}),
    });
    if (out.some((f) => f.id === id)) continue;
    out.push({
      id,
      skill: section.skill,
      section_id: section.id,
      heading: section.heading,
      section: section.text,
      verdict,
      quote: String(item["quote"]),
      ...(pair
        ? { other_skill: String(item["other_skill"]), other_quote: String(item["other_quote"]) }
        : {}),
      ...(layers !== undefined ? { layers } : {}),
      note: String(item["note"]),
      raised_by: previous.find((p) => p.id === id)?.raised_by ?? runId,
    });
  }
  return out;
}

/**
 * The person's decision on an audit finding, in their own words. With
 * `agrees`, the finding was that a principle rests on no words of theirs and
 * they agree with it as it stands: the decision is that principle's basis in
 * their words, and it asks for no edit.
 */
export interface AuditDecision extends FlagDecision {
  skill: string;
  section: string;
  verdict: Exclude<AuditVerdict, "coherent">;
  agrees?: true;
}

export interface AuditDecisionFile {
  schema: "bungo-principles-audit-decisions/v1";
  decisions: AuditDecision[];
}

/** The ref a decision on an audit finding is handed to the `principles` task under. */
export function auditDecisionRef(decisionId: string): string {
  return `audit/${decisionId.slice(0, 16)}`;
}
