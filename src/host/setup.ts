/**
 * Project setup (one channel + one language): the person's default goal, the
 * confirmed voice, the voice log, and their decisions about flagged voice
 * sentences and contradictions. Files live in story-rules/setup/ and are
 * written by the host only (in commands.ts). Everything a person said is
 * recorded from words typed at a terminal or relayed word for word by the
 * agent they talk to; an agent's setup work reaches these files only through
 * the person's confirmation. This module reads.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import {
  type AxisFlag,
  type AxisWaiver,
  frontmatterAxis,
  lintVoice,
  unresolved,
} from "../core/axislint.ts";
import { lockedInfo, type SkillsLock } from "../core/lock.ts";
import type { GoalQuestion, StageId } from "../core/model.ts";
import { type ApprovalRecord, fromPerson, type PersonSource } from "../core/next.ts";
import {
  decisionStates,
  type FlagStatus,
  flagStatuses,
  openContradictions,
  type SkillText,
  type VoiceCheckDecision,
  type VoiceCheckDecisionFile,
  type VoiceCheckRecord,
  voiceCheckState,
  type VoiceLogEntry,
  type VoiceLogFile,
} from "../core/setup.ts";
import { parseStandard, type ScoringStandard } from "../core/standard.ts";
import { exists, listSkillFiles, readJsonIfExists, readSkillFile } from "./fsio.ts";
import { rootDir, type SkillSources } from "./lock-io.ts";
import { listStoryIds, loadStory, type Project, RULES_DIR } from "./project.ts";

/** The current answers supplied by one recording, with its original words digest and time. */
export interface SetupGoalContribution {
  keys: string[];
  source: PersonSource;
  recorded_at: string;
}

export interface SetupGoal {
  schema: "bungo-setup-goal/v1";
  project: { channel: string; language: string };
  /** The goal of every piece that has none of its own: a round is written for it, and it confirms the goal gate (D-102). */
  answers: Record<GoalQuestion, string>;
  /** Relayed: the answers that were not given and kept what the project had. */
  kept_previous?: string[];
  /** Relayed in more than one go: the answers kept from earlier incomplete relays, with each source. The single-source form is read for older files. */
  kept_partial?: SetupGoalContribution | { keys: string[]; contributions: SetupGoalContribution[] };
  /** Each recording that still supplies an answer; replacing one answer changes only its attribution. */
  contributions?: SetupGoalContribution[];
  /** Typed at a terminal, or relayed word for word by the agent the person talks to. */
  source: PersonSource;
  recorded_at: string;
}

/**
 * Answers to the project's default goal that were relayed before all five
 * were there (D-102). They are no goal: nothing reads them as one. They wait
 * beside it so that only what is missing has to be relayed, and go when the
 * goal is recorded.
 */
export interface SetupGoalPartial {
  schema: "bungo-setup-goal-partial/v1";
  /** The answers given so far, each the person's words, under the goal's keys. */
  answers: Partial<Record<"channel" | "language" | GoalQuestion, string>>;
  /** The keys that have no answer yet. */
  missing: string[];
  /** Each relay that still supplies an answer. Absent on older partial files. */
  contributions?: SetupGoalContribution[];
  /** The relay that gave the latest of them. */
  source: PersonSource;
  recorded_at: string;
}

export interface SetupVoice {
  schema: "bungo-setup-voice/v1";
  /** Skill id of the voice. It is a locked skill on the style axis. */
  skill: string;
  /** Tree digest the person confirmed. A different locked digest needs a new confirmation. */
  confirmed_tree_sha256: string;
  verbatim: string;
  /** Typed at a terminal, or relayed word for word by the agent the person talks to. */
  source: PersonSource;
  recorded_at: string;
}

export interface WaiverRecord extends AxisWaiver {
  /** The person's words for "this sentence stays". */
  verbatim: string;
  /** Typed at a terminal, or relayed word for word by the agent the person talks to. */
  source: PersonSource;
  recorded_at: string;
}

export interface WaiverFile {
  schema: "bungo-axis-waivers/v1";
  waivers: WaiverRecord[];
}

export interface Setup {
  goal: SetupGoal | null;
  /** Answers relayed for a goal that is not complete yet; never a goal. */
  goalPartial?: SetupGoalPartial | null;
  voice: SetupVoice | null;
  waivers: WaiverRecord[];
  extraTerms: string[];
  /** Confirmed entries about how the person wants the project to sound. Never part of a story packet. */
  voiceLog: VoiceLogEntry[];
  /** The latest recorded comparison of the voice with principles and route skills. */
  voiceCheck: VoiceCheckRecord | null;
  /** The person's decisions about contradictions that check found. */
  decisions: VoiceCheckDecision[];
  /** False when setup was never run; such projects are allowed with a warning. */
  started: boolean;
}

export const SETUP_REL = `${RULES_DIR}/setup`;
export const GOAL_PARTIAL_REL = `${SETUP_REL}/goal-partial.json`;

export function setupFiles(project: Project): {
  goal: string;
  goalPartial: string;
  voice: string;
  waivers: string;
  lint: string;
  voiceLog: string;
  voiceCheck: string;
  decisions: string;
  standard: string;
  principlesUpdates: string;
  principleConflicts: string;
  principleConflictDecisions: string;
  principlesAudit: string;
  principlesAuditDecisions: string;
} {
  return {
    goal: path.join(project.setupDir, "goal.json"),
    goalPartial: path.join(project.setupDir, "goal-partial.json"),
    voice: path.join(project.setupDir, "voice.json"),
    waivers: path.join(project.setupDir, "axis-waivers.json"),
    lint: path.join(project.setupDir, "axis-lint.json"),
    voiceLog: path.join(project.setupDir, "voice-log.json"),
    voiceCheck: path.join(project.setupDir, "voice-check.json"),
    decisions: path.join(project.setupDir, "voice-check-decisions.json"),
    standard: path.join(project.setupDir, "standard.json"),
    principlesUpdates: path.join(project.setupDir, "principles-updates.json"),
    // D-59: conflicts declared by reviewed principle edits, the principles
    // audit, and the person's decisions on each, apart from the voice check's
    // decisions, which are read as voice-log material.
    principleConflicts: path.join(project.setupDir, "principle-conflicts.json"),
    principleConflictDecisions: path.join(project.setupDir, "principle-conflict-decisions.json"),
    principlesAudit: path.join(project.setupDir, "principles-audit.json"),
    principlesAuditDecisions: path.join(project.setupDir, "principles-audit-decisions.json"),
  };
}

export const STANDARD_REL = `${SETUP_REL}/standard.json`;

/**
 * The project's scoring standard, or null when it has none. It is read from
 * the project's rules dir and from nowhere else: there is no built-in
 * standard to fall back on. A file that is there but unusable is an error.
 */
export function loadStandard(project: Project): ScoringStandard | null {
  const raw = readJsonIfExists(setupFiles(project).standard);
  return raw === undefined ? null : parseStandard(raw, STANDARD_REL);
}

export function loadSetup(project: Project): Setup {
  const files = setupFiles(project);
  const goal = (readJsonIfExists(files.goal) ?? null) as SetupGoal | null;
  const voice = (readJsonIfExists(files.voice) ?? null) as SetupVoice | null;
  const waiverFile = readJsonIfExists(files.waivers) as WaiverFile | undefined;
  const lint = readJsonIfExists(files.lint) as { extra_terms?: string[] } | undefined;
  const log = readJsonIfExists(files.voiceLog) as VoiceLogFile | undefined;
  const decisions = readJsonIfExists(files.decisions) as VoiceCheckDecisionFile | undefined;
  return {
    goal,
    goalPartial: (readJsonIfExists(files.goalPartial) ?? null) as SetupGoalPartial | null,
    voice,
    waivers: waiverFile?.waivers ?? [],
    extraTerms: lint?.extra_terms ?? [],
    voiceLog: log?.entries ?? [],
    voiceCheck: (readJsonIfExists(files.voiceCheck) ?? null) as VoiceCheckRecord | null,
    decisions: decisions?.decisions ?? [],
    started: goal !== null || voice !== null,
  };
}

/** The markdown files of a skill as they are on disk, with their paths inside the skill folder. */
export function skillMarkdown(
  project: Project,
  sources: SkillSources,
  skillId: string,
): { path: string; text: string }[] {
  const skill = sources.skills[skillId];
  if (!skill) return [];
  const dir = path.join(rootDir(project, sources, skill.root), ...skill.path.split("/"));
  if (!exists(dir)) return [];
  return listSkillFiles(dir, project.root, skillId)
    .filter((file) => file.path.endsWith(".md"))
    .map((file) => ({
      path: file.path,
      text: readSkillFile(dir, project.root, file.path, skillId).toString("utf8"),
    }));
}

/** A skill's text for the voice check, with the digest it is locked at. */
export function skillText(
  project: Project,
  sources: SkillSources,
  entry: { id: string; tree_sha256: string },
): SkillText {
  return {
    id: entry.id,
    tree_sha256: entry.tree_sha256,
    texts: skillMarkdown(project, sources, entry.id).map((f) => f.text),
  };
}

/** Where every recorded contradiction stands now, judged against the files on disk. */
export function contradictionStatus(
  project: Project,
  sources: SkillSources,
  setup: Setup,
): FlagStatus[] {
  const record = setup.voiceCheck;
  if (!record) return [];
  const others: Record<string, string[]> = {};
  for (const id of new Set(record.flags.map((f) => f.other_skill)))
    others[id] = skillMarkdown(project, sources, id).map((f) => f.text);
  return flagStatuses(record, setup.decisions, {
    voice: skillMarkdown(project, sources, record.voice.skill).map((f) => f.text),
    others,
  });
}

export interface PersonWords {
  /** Where the words are recorded: "story/<story id>/<record id>" or "setup/<kind>/<id>". */
  ref: string;
  kind: "approval" | "acceptance" | "sentence-stays" | "contradiction-decision";
  text: string;
  /** Typed at a terminal, or relayed word for word; shown with the words. */
  source: PersonSource;
}

/**
 * Words a person typed that the host has on record and that may say something
 * about how they want the project to sound. Only these can become voice-log
 * entries; an agent cannot bring words of its own.
 */
export function personWords(project: Project, setup: Setup): PersonWords[] {
  const out: PersonWords[] = [];
  for (const id of listStoryIds(project)) {
    for (const record of loadStory(project, id).records) {
      // What a person said when they accepted a draft is theirs too. Reactions
      // to drafts are not listed: they are filed in the voice log as they are.
      if (record.type === "acceptance" && fromPerson(record.source)) {
        if (record.verbatim.trim() !== "")
          out.push({
            ref: `story/${id}/${record.id}`,
            kind: "acceptance",
            text: record.verbatim,
            source: record.source,
          });
        continue;
      }
      if (record.type !== "approval" || !fromPerson(record.source)) continue;
      const approval: ApprovalRecord = record;
      out.push({
        ref: `story/${id}/${approval.id}`,
        kind: "approval",
        text: approval.verbatim,
        source: approval.source,
      });
    }
  }
  for (const waiver of setup.waivers) {
    if (!fromPerson(waiver.source)) continue;
    out.push({
      ref: `setup/keep/${waiver.sentence_sha256.slice(0, 12)}`,
      kind: "sentence-stays",
      text: waiver.verbatim,
      source: waiver.source,
    });
  }
  // Only what the person decides now: a decision they later revised is not
  // offered. A revision has a ref of its own, so it is not taken as logged.
  for (const decision of decisionStates(setup.decisions)) {
    if (decision.state !== "current") continue;
    out.push({
      ref:
        decision.supersedes === undefined
          ? `setup/decide/${decision.flag_id.slice(0, 12)}`
          : `setup/decide/${decision.flag_id.slice(0, 12)}/${decision.id.slice(0, 12)}`,
      kind: "contradiction-decision",
      text: decision.verbatim,
      source: decision.source,
    });
  }
  return out;
}

/** Run the axis lint over the markdown files of a voice skill as they are on disk. */
export function voiceFlags(
  project: Project,
  sources: SkillSources,
  skillId: string,
  setup: Setup,
): AxisFlag[] {
  return lintVoice(
    skillId,
    skillMarkdown(project, sources, skillId),
    setup.waivers,
    setup.extraTerms,
  );
}

export interface SetupCheck {
  warnings: string[];
  /** Things that stop a packet from being built until a person resolves them. */
  blockers: {
    code: string;
    message: string;
    flags?: AxisFlag[];
    contradictions?: FlagStatus[];
  }[];
}

const WRITING_STAGES: readonly StageId[] = ["copy", "script", "social"];

/**
 * Does project setup allow composing this role now?
 * `selected` are the composed skill ids for the role.
 */
export function checkSetup(
  project: Project,
  setup: Setup,
  lock: SkillsLock | null,
  sources: SkillSources | null,
  stage: StageId,
  selected: readonly string[],
): SetupCheck {
  const warnings: string[] = [];
  const blockers: SetupCheck["blockers"] = [];
  if (!WRITING_STAGES.includes(stage)) return { warnings, blockers };
  if (!setup.started) {
    warnings.push(
      `Project setup has not been run (${SETUP_REL}/ has no goal or voice). This is allowed for now; run \`bungo setup goal\` and \`bungo setup voice\` to confirm them.`,
    );
    return { warnings, blockers };
  }
  if (stage === "copy" && !setup.goal) {
    blockers.push({
      code: "setup_goal_missing",
      message: "Project setup has a voice but no confirmed default goal. Run `bungo setup goal`.",
    });
  }
  if (!setup.voice) {
    if (stage === "copy") {
      blockers.push({
        code: "setup_voice_missing",
        message:
          "Project setup has a goal but no confirmed voice. Run `bungo setup voice --skill <id>`.",
      });
    }
    return { warnings, blockers };
  }
  const voice = setup.voice;
  if (!selected.includes(voice.skill)) {
    if (stage === "copy") {
      blockers.push({
        code: "voice_not_composed",
        message: `The confirmed voice "${voice.skill}" is not among this role's composed skills. Add it on the style axis in a rules layer.`,
      });
    }
    return { warnings, blockers };
  }
  const entry = lock?.skills[voice.skill];
  if (!entry) {
    blockers.push({
      code: "voice_not_locked",
      message: `The voice "${voice.skill}" has no lock entry. Run \`bungo lock\`.`,
    });
    return { warnings, blockers };
  }
  if (entry.axis !== "style") {
    blockers.push({
      code: "voice_wrong_axis",
      message: `The voice "${voice.skill}" is locked on the "${entry.axis}" axis; a voice belongs on "style".`,
    });
  }
  if (entry.tree_sha256 !== voice.confirmed_tree_sha256) {
    blockers.push({
      code: "voice_changed",
      message: `The voice "${voice.skill}" changed since it was confirmed. Work built on the old voice is stale. Run \`bungo setup voice --skill ${voice.skill}\` to confirm the new text, then decide whether to rerun.`,
    });
  }
  if (sources) {
    const skill = sources.skills[voice.skill];
    if (skill) {
      const entryFile = path.join(
        rootDir(project, sources, skill.root),
        ...skill.path.split("/"),
        ...(skill.entry ?? "SKILL.md").split("/"),
      );
      const declared = exists(entryFile)
        ? frontmatterAxis(fs.readFileSync(entryFile, "utf8"))
        : null;
      if (declared !== null && declared !== "style") {
        blockers.push({
          code: "voice_wrong_axis",
          message: `The voice file declares axis "${declared}" in its frontmatter; a voice is "style".`,
        });
      }
    }
    const open = unresolved(voiceFlags(project, sources, voice.skill, setup));
    if (open.length > 0) {
      blockers.push({
        code: "axis_lint_unresolved",
        message: `${open.length} sentence(s) in the voice read like rules. Move each to principles or route, or record that it stays with \`bungo setup keep --sentence <sha256 prefix>\`.`,
        flags: open,
      });
    }
    const contradictions =
      setup.voiceCheck?.voice.skill === voice.skill
        ? openContradictions(contradictionStatus(project, sources, setup))
        : [];
    if (contradictions.length > 0) {
      blockers.push({
        code: "voice_contradictions_unresolved",
        message: `${contradictions.length} contradiction(s) between the voice and other skills are undecided. Decide each with \`bungo setup decide --flag <id prefix>\`, or change the wording of either sentence.`,
        contradictions,
      });
    } else if (lock) {
      // Owner decision for 0.2.0: a check that was never run, or is out of
      // date, blocks. Only a project without any setup is let through.
      const state = voiceCheckState(setup.voiceCheck, lockedInfo(lock), voice.skill);
      const how =
        "Run `bungo setup assist voice-check`, then `bungo collect --run <id>` when it is done, and decide any contradiction it reports with `bungo setup decide --flag <id prefix>`.";
      if (state === "never_run") {
        blockers.push({
          code: "voice_check_missing",
          message: `The voice "${voice.skill}" has never been compared with the principles and route skills. ${how}`,
        });
      } else if (state === "stale") {
        blockers.push({
          code: "voice_check_stale",
          message: `The voice check is out of date: the voice "${voice.skill}", or a principles or route skill it was compared with, changed since it was run. ${how}`,
        });
      }
    }
  }
  return { warnings, blockers };
}
