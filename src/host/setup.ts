/**
 * Project setup (one channel + one language): the person's default goal, the
 * confirmed voice, and their decisions about flagged voice sentences. Files
 * live in story-rules/setup/ and are written by the host only, from words a
 * person typed.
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
import type { SkillsLock } from "../core/lock.ts";
import type { GoalQuestion, StageId } from "../core/model.ts";
import type { HumanSource } from "../core/next.ts";
import { exists, readJsonIfExists } from "./fsio.ts";
import { rootDir, type SkillSources } from "./lock-io.ts";
import { type Project, RULES_DIR } from "./project.ts";

export interface SetupGoal {
  schema: "bungo-setup-goal/v1";
  project: { channel: string; language: string };
  /** Defaults for each piece's goal. Each piece still gets its own confirmation. */
  answers: Record<GoalQuestion, string>;
  source: HumanSource;
  recorded_at: string;
}

export interface SetupVoice {
  schema: "bungo-setup-voice/v1";
  /** Skill id of the voice. It is a locked skill on the style axis. */
  skill: string;
  /** Tree digest the person confirmed. A different locked digest needs a new confirmation. */
  confirmed_tree_sha256: string;
  verbatim: string;
  source: HumanSource;
  recorded_at: string;
}

export interface WaiverRecord extends AxisWaiver {
  /** The person's words for "this sentence stays". */
  verbatim: string;
  source: HumanSource;
  recorded_at: string;
}

export interface WaiverFile {
  schema: "bungo-axis-waivers/v1";
  waivers: WaiverRecord[];
}

export interface Setup {
  goal: SetupGoal | null;
  voice: SetupVoice | null;
  waivers: WaiverRecord[];
  extraTerms: string[];
  /** False when setup was never run; such projects are allowed with a warning. */
  started: boolean;
}

export const SETUP_REL = `${RULES_DIR}/setup`;

export function setupFiles(project: Project): {
  goal: string;
  voice: string;
  waivers: string;
  lint: string;
} {
  return {
    goal: path.join(project.setupDir, "goal.json"),
    voice: path.join(project.setupDir, "voice.json"),
    waivers: path.join(project.setupDir, "axis-waivers.json"),
    lint: path.join(project.setupDir, "axis-lint.json"),
  };
}

export function loadSetup(project: Project): Setup {
  const files = setupFiles(project);
  const goal = (readJsonIfExists(files.goal) ?? null) as SetupGoal | null;
  const voice = (readJsonIfExists(files.voice) ?? null) as SetupVoice | null;
  const waiverFile = readJsonIfExists(files.waivers) as WaiverFile | undefined;
  const lint = readJsonIfExists(files.lint) as { extra_terms?: string[] } | undefined;
  return {
    goal,
    voice,
    waivers: waiverFile?.waivers ?? [],
    extraTerms: lint?.extra_terms ?? [],
    started: goal !== null || voice !== null,
  };
}

/** Run the axis lint over the markdown files of a voice skill as they are on disk. */
export function voiceFlags(
  project: Project,
  sources: SkillSources,
  skillId: string,
  setup: Setup,
): AxisFlag[] {
  const skill = sources.skills[skillId];
  if (!skill) return [];
  const dir = path.join(rootDir(project, sources, skill.root), ...skill.path.split("/"));
  if (!exists(dir)) return [];
  const files: { path: string; text: string }[] = [];
  const walk = (at: string, rel: string): void => {
    for (const name of fs.readdirSync(at).sort()) {
      const full = path.join(at, name);
      const stat = fs.lstatSync(full);
      if (stat.isDirectory()) walk(full, `${rel}${name}/`);
      else if (stat.isFile() && name.endsWith(".md"))
        files.push({ path: `${rel}${name}`, text: fs.readFileSync(full, "utf8") });
    }
  };
  walk(dir, "");
  return lintVoice(skillId, files, setup.waivers, setup.extraTerms);
}

export interface SetupCheck {
  warnings: string[];
  /** Things that stop a packet from being built until a person resolves them. */
  blockers: { code: string; message: string; flags?: AxisFlag[] }[];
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
  }
  return { warnings, blockers };
}
