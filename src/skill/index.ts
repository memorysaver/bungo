/**
 * The guidance bungo carries for agents, read straight from the executable:
 * one main skill, a procedure per part of the work, and a few references.
 * The Markdown files next to this one are the source; the bundler puts their
 * text into the single-file CLI, so reading them needs no network, no key
 * and no project.
 */
import main from "./SKILL.md";
import accept from "./procedures/accept.md";
import draft from "./procedures/draft.md";
import feel from "./procedures/feel.md";
import material from "./procedures/material.md";
import reframe from "./procedures/reframe.md";
import rewrite from "./procedures/rewrite.md";
import series from "./procedures/series.md";
import setup from "./procedures/setup.md";
import technique from "./procedures/technique.md";
import production from "./procedures/production.md";
import workflow from "./procedures/workflow.md";
import videoPrompt from "./procedures/video-prompt.md";
import cameraMoves from "./references/camera-moves.md";
import negatives from "./references/negatives.md";
import performance from "./references/performance.md";
import punchline from "./references/punchline.md";
import json from "./references/json.md";
import settings from "./references/settings.md";
import worker from "./references/worker.md";

export interface SkillDoc {
  name: string;
  /** Where the file is in the skill folder. */
  path: string;
  /** One line on what it is for, as the main skill lists it. */
  summary: string;
  text: string;
}

export const MAIN_SKILL: SkillDoc = {
  name: "bungo",
  path: "SKILL.md",
  summary: "how to drive bungo, end to end",
  text: main,
};

/** A procedure per part of the work, in the order the work goes. */
export const PROCEDURES: readonly SkillDoc[] = [
  {
    name: "setup",
    path: "procedures/setup.md",
    summary: "start a project or a story: layout, routes, caps, the goal",
    text: setup,
  },
  {
    name: "material",
    path: "procedures/material.md",
    summary: "what a piece is written from, and how to attach it",
    text: material,
  },
  {
    name: "technique",
    path: "procedures/technique.md",
    summary: "suggest technique principles for an effect, and record your person's pick",
    text: technique,
  },
  {
    name: "draft",
    path: "procedures/draft.md",
    summary: "run a round, read it to your person, and what each part means",
    text: draft,
  },
  {
    name: "feel",
    path: "procedures/feel.md",
    summary: "record how a round reads, and what it comes down to",
    text: feel,
  },
  {
    name: "reframe",
    path: "procedures/reframe.md",
    summary: "name how your person wants it to feel, in terms they confirm",
    text: reframe,
  },
  {
    name: "rewrite",
    path: "procedures/rewrite.md",
    summary:
      "rewrite the accepted copy into a full script in another style, aligned to a named voice",
    text: rewrite,
  },
  {
    name: "series",
    path: "procedures/series.md",
    summary: "draft, feel, accept and show a series bible: one arc across episodes",
    text: series,
  },
  {
    name: "production",
    path: "procedures/production.md",
    summary:
      "record a handoff, a build, a reaction to it and its release; production itself stays outside bungo",
    text: production,
  },
  {
    name: "workflow",
    path: "procedures/workflow.md",
    summary:
      "the process a series' pieces went through, derived from the ledger; your person's edits; what next recommends from it",
    text: workflow,
  },
  {
    name: "accept",
    path: "procedures/accept.md",
    summary: "record that your person takes the piece: a variant, their own text, or a rewrite",
    text: accept,
  },
  {
    name: "video-prompt",
    path: "procedures/video-prompt.md",
    summary:
      "a single-shot video prompt for Kling 4.5 text to video (one generation request, which may hold several shots joined by cuts): the writer fills the fields, bungo video-prompt writes the draft of the model prompt and the alignment sheet for your person; which content belongs to which, and the required final pass whose filed copy is the text to paste",
    text: videoPrompt,
  },
];

export const REFERENCES: readonly SkillDoc[] = [
  {
    name: "settings",
    path: "references/settings.md",
    summary: "the rules layers: routes, modules, the fill step, the caps",
    text: settings,
  },
  {
    name: "json",
    path: "references/json.md",
    summary: "what --json carries for each command",
    text: json,
  },
  {
    name: "worker",
    path: "references/worker.md",
    summary: "for an agent inside a run that bungo started",
    text: worker,
  },
  {
    name: "camera-moves",
    path: "references/camera-moves.md",
    summary: "camera moves and angles for a single-shot video prompt, each with when to use it",
    text: cameraMoves,
  },
  {
    name: "performance",
    path: "references/performance.md",
    summary: "animation timing and character expression for a single-shot video prompt",
    text: performance,
  },
  {
    name: "punchline",
    path: "references/punchline.md",
    summary: "how a gag is set up and lands in the last seconds",
    text: punchline,
  },
  {
    name: "negatives",
    path: "references/negatives.md",
    summary: "generic negatives for a single-shot video prompt, to pick from",
    text: negatives,
  },
];

/**
 * The craft references the host copies into the packets of the single-shot
 * video prompt mode (D-67): the writer, the cinematographer and the
 * reviewer read them as inputs named `craft/<name>.md`.
 */
export const CRAFT_REFERENCES: readonly SkillDoc[] = REFERENCES.filter((doc) =>
  ["camera-moves", "performance", "punchline", "negatives"].includes(doc.name),
);

/** A procedure by its name. */
export function procedure(name: string): SkillDoc | undefined {
  return PROCEDURES.find((doc) => doc.name === name.trim().toLowerCase());
}

/** A reference by its name or by its path in the skill folder, with or without `.md`. */
export function reference(nameOrPath: string): SkillDoc | undefined {
  const asked = nameOrPath.trim().replace(/^\.\//, "");
  const bare = asked.replace(/\.md$/i, "");
  return [...REFERENCES, ...PROCEDURES, MAIN_SKILL].find(
    (doc) =>
      doc.path === asked ||
      doc.path.replace(/\.md$/, "") === bare ||
      (REFERENCES.includes(doc) && doc.name === bare.toLowerCase()),
  );
}
