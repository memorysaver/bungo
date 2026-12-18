/**
 * The one set of names used everywhere: stage -> roles -> work packets.
 *
 * - A stage is a step in a story's life (`story.stage`).
 * - A role is who does one piece of work inside a stage. Skills, agent routes
 *   and permissions are all keyed by (stage, role).
 * - A work packet is one dispatch of one role: story + stage + role + run id
 *   + round + attempt.
 *
 * Roles are nouns from a closed list. There is no separate "step" key.
 */
import { configError } from "./errors.ts";

export const STAGES = [
  "topic",
  "outline",
  "copy",
  "script",
  "social",
  "ready",
  "published",
  "learned",
] as const;
export type StageId = (typeof STAGES)[number];

export const ROLES = [
  "researcher",
  "trend-checker",
  "writer",
  "cinematographer",
  "fact-checker",
  "reviewer",
  "recommender",
  "extractor",
  "reframer",
] as const;
export type RoleId = (typeof ROLES)[number];

/**
 * The scope of the one role that belongs to no stage: the extractor reads
 * what a person said about a round (`bungo feel`) and proposes what it comes
 * down to, field by field. Routing key: "feel.extractor" or "extractor".
 */
export const FEEL_SCOPE = "feel";
export const FEEL_ROLE: RoleId = "extractor";

/**
 * The other role of the feel scope: the reframer reads a person's words (a
 * reaction, the goal, or a direction note) and proposes named terms for how
 * they want the piece to feel (`bungo reframe`, D-27). Routing key:
 * "feel.reframer" or "reframer", else the extractor's route.
 */
export const REFRAME_ROLE: RoleId = "reframer";

/**
 * The kind of material that is a note of the person's about the piece, which
 * the agent they talk to wrote down and attached (`--kind direction`).
 * `bungo reframe --from direction` reads it.
 */
export const DIRECTION_KIND = "direction";

/**
 * The kind of material that is the person's own text, word for word: a
 * reflection, an opinion or a closing line they wrote themselves
 * (`--kind verbatim`). The stance they state in it is theirs: the brief lists
 * it as their stance, never as a gap, and the writer may keep it without a
 * source. A fact they state in it still needs a source (D-60).
 */
export const VERBATIM_KIND = "verbatim";

/**
 * The axes a skill can sit on.
 *   route       how a kind of work is done
 *   style       how the copy sounds: the voice
 *   principles  what good copy is like for this project
 *   persona     how an agent talks to the person about the work: its notes,
 *               questions and read-backs. Never the copy itself. A project
 *               composes one where it fits and leaves it out where it does
 *               not; bungo has none of its own.
 */
export const AXES = ["route", "style", "principles", "persona"] as const;
export type Axis = (typeof AXES)[number];

/**
 * Optional modules. Each is off unless the project's rules layers switch it
 * on, for the whole project, for a genre or for one story.
 *   research    topic research before anything is written
 *   outline     an outline before the copy
 *   fact_check  a fact check of what was written
 *   fill        an agent fetches the original sources for what the brief found
 *               named and not explained, and the material check is made again
 */
export const MODULES = ["research", "outline", "fact_check", "fill", "rewrite", "series"] as const;
export type ModuleId = (typeof MODULES)[number];
export type ModuleSwitches = Record<ModuleId, boolean>;

export function isModule(value: string): value is ModuleId {
  return (MODULES as readonly string[]).includes(value);
}

/**
 * The kind of material bungo attaches itself: passages an agent fetched from
 * the original sources for the gaps a brief found. The word is bungo's own;
 * a person's material is never given it.
 */
export const FETCHED_KIND = "fetched";

/**
 * The kind of material that is an earlier version of the piece itself: a
 * draft written before, by anyone. It is not a source of truth about the
 * subject and not a template: the writer is told not to copy its wording or
 * its structure and to follow the goal and the direction instead, the brief
 * may not cite it as evidence, and the reviewer is told what it is. A person
 * attaches it with `--kind prior-draft` (docs/design/bungo-design.md D-16).
 */
export const PRIOR_DRAFT_KIND = "prior-draft";

/**
 * The kind of material that is the version of the piece the person wants
 * rewritten: the writer starts from it and revises it, keeping every passage
 * the person did not ask to change; what to change comes from the goal, the
 * person's words and the direction. It is the piece's starting text, not
 * evidence about the subject: the brief may not cite it. A story has at most
 * one, and never together with a prior draft, which means the opposite.
 * A person attaches it with `--kind base-draft`
 * (docs/design/bungo-design.md D-24).
 */
export const BASE_DRAFT_KIND = "base-draft";

/** The two kinds that mark a version of the piece itself, not material about the subject. */
export function isDraftKind(kind: string): boolean {
  return kind === PRIOR_DRAFT_KIND || kind === BASE_DRAFT_KIND;
}

/**
 * What is wrong with the draft kinds of a story's material, or null:
 *   base_draft_twice   more than one file is the base draft
 *   draft_kinds_mixed  a base draft and a prior draft together: one says
 *                      start from it and keep it, the other says do not copy it
 * Each problem names the files it is about.
 */
export function draftKindProblem(
  material: readonly { name: string; kind: string }[],
): { code: "base_draft_twice" | "draft_kinds_mixed"; base: string[]; prior: string[] } | null {
  const base = material.filter((m) => m.kind === BASE_DRAFT_KIND).map((m) => m.name);
  const prior = material.filter((m) => m.kind === PRIOR_DRAFT_KIND).map((m) => m.name);
  if (base.length > 1) return { code: "base_draft_twice", base, prior };
  if (base.length > 0 && prior.length > 0) return { code: "draft_kinds_mixed", base, prior };
  return null;
}

/**
 * A file name or a kind that looks like a draft of the piece: it holds the
 * word "draft" in any case ("drafts", "About-Draft"), or "草稿", the same word
 * in Chinese. A version mark alone ("v2") is not a draft: a review or notes
 * can carry one too. Used only to warn when such a file is attached under
 * another kind; nothing is refused for it.
 */
export function looksLikeDraft(text: string): boolean {
  return /draft|草稿/i.test(text);
}

/** Every module off: what a project gets when its layers say nothing. */
export function modulesOff(): ModuleSwitches {
  return {
    research: false,
    outline: false,
    fact_check: false,
    fill: false,
    rewrite: false,
    series: false,
  };
}

/**
 * content   writes material that needs an independent review before adoption
 * review    reviews other roles' material in its own, separate run
 * synthesis assembles reviewed material into a recommendation for a person
 */
export type RoleKind = "content" | "review" | "synthesis";

export type ContractId = "research" | "draft" | "review" | "recommendations" | "generic";

export interface RoleDef {
  id: RoleId;
  kind: RoleKind;
  /** What the role is for, used in the prompt. No copy templates here. */
  task: string;
  /** Roles whose held or adopted output this role reads. */
  needs: RoleId[];
  /** Roles whose output must already be adopted before this role runs. */
  needsAdopted: RoleId[];
  /** For review roles: whose output it reviews. */
  reviews: RoleId[];
  contract: ContractId;
  /** Files the role must write into its candidate dir, besides result.json. */
  required: string[];
  optional: string[];
}

export interface HumanGateDef {
  id: string;
  /** "goal" records the person's words as answers; "approval" records a decision. */
  kind: "goal" | "approval";
  questions: string[];
}

export interface StageDef {
  id: StageId;
  /** Human gates that must hold before any packet is dispatched. */
  before: HumanGateDef[];
  roles: RoleDef[];
  /** Human gates that must hold before the stage counts as complete. */
  after: HumanGateDef[];
  /** False for stages bungo does not drive yet. */
  supported: boolean;
  /**
   * True when the stage belongs to an optional module that is switched off.
   * Such a stage is passed over: nothing in it is dispatched and nothing
   * waits for it.
   */
  off?: boolean;
  /**
   * True when the stage's drafts are scored against the project's scoring
   * standard. Every role of such a stage is given the standard, and none is
   * dispatched while the project has none.
   */
  scored?: boolean;
}

/** Gate ids that live in core. Configuration can add gates, never remove these. */
export const CORE_GATE_INDEPENDENT_REVIEW = "independent-review";
export const GATE_GOAL_CONFIRMED = "goal-confirmed";
export const GATE_RECOMMENDATION_CONFIRMED = "recommendation-confirmed";

export const GOAL_QUESTIONS = ["audience", "desired_action", "takeaway"] as const;
export type GoalQuestion = (typeof GOAL_QUESTIONS)[number];

export const GOAL_QUESTION_TEXT: Record<GoalQuestion, string> = {
  audience: "Who is this piece for?",
  desired_action: "What do you want them to do after seeing it?",
  takeaway: "What should they take away from it?",
};

/**
 * The project's default goal (`bungo setup goal`) answers two questions
 * before a goal's own three. Both are the person's words, kept as given; a
 * language is asked for in a form an agent can write in.
 */
export const PROJECT_QUESTIONS = ["channel", "language"] as const;
export type ProjectQuestion = (typeof PROJECT_QUESTIONS)[number];

/** What an answer to the language question looks like. A guide for the one who answers; any words are kept. */
export const LANGUAGE_FORMAT =
  "a locale code or the language's name, for example en-US, zh-TW, English, 繁體中文";

export const PROJECT_QUESTION_TEXT: Record<ProjectQuestion, string> = {
  channel: "Which channel is this project for?",
  language: `Which language does it publish in? (${LANGUAGE_FORMAT})`,
};

/** The command that records the project's default goal. */
export const SETUP_GOAL_COMMAND = "bungo setup goal";

const RESULT_FILE = "result.json";
export { RESULT_FILE };

function content(id: RoleId, task: string, file: string, extra: Partial<RoleDef> = {}): RoleDef {
  return {
    id,
    kind: "content",
    task,
    needs: [],
    needsAdopted: [],
    reviews: [],
    contract: "generic",
    required: [file],
    optional: ["notes.md"],
    ...extra,
  };
}

function review(id: RoleId, task: string, reviews: RoleId[]): RoleDef {
  return {
    id,
    kind: "review",
    task,
    needs: reviews,
    needsAdopted: [],
    reviews,
    contract: "review",
    required: ["review.json"],
    optional: ["notes.md"],
  };
}

function approval(id: string, question: string): HumanGateDef {
  return { id, kind: "approval", questions: [question] };
}

const REVIEW_TASK =
  "Review the material in your inputs as a reader who has not seen how it was written. " +
  "You run in your own context and you are never the author of what you review. " +
  "Report findings; do not edit the material.";

export const STAGE_MODEL: readonly StageDef[] = [
  {
    id: "topic",
    before: [],
    roles: [
      content(
        "researcher",
        "Research the topic: claims, sources, quotes, limits and counter-evidence that can be checked.",
        "research.json",
        { contract: "research" },
      ),
      content(
        "trend-checker",
        "Check whether the topic is spreading now and record the searches and evidence behind the answer.",
        "trend-check.json",
        { needs: ["researcher"] },
      ),
      review("reviewer", REVIEW_TASK, ["researcher", "trend-checker"]),
    ],
    after: [approval("topic-go", "Do you give this topic a GO? Answer in your own words.")],
    supported: true,
  },
  {
    id: "outline",
    before: [],
    roles: [
      content(
        "writer",
        "Write the angle and a descriptive outline from the goal, the topic, the attached material and any adopted research.",
        "draft.json",
        {
          contract: "draft",
        },
      ),
      review("reviewer", REVIEW_TASK, ["writer"]),
    ],
    after: [
      approval(
        "outline-approved",
        "Do you approve this outline and stance? Answer in your own words.",
      ),
    ],
    supported: true,
  },
  {
    id: "copy",
    before: [{ id: GATE_GOAL_CONFIRMED, kind: "goal", questions: [...GOAL_QUESTIONS] }],
    roles: [
      content(
        "researcher",
        "Research the best writing direction for the confirmed goal: real examples, data and sources. " +
          "Say so plainly when there is no data.",
        "research.json",
        { contract: "research" },
      ),
      content(
        "writer",
        "Draft the copy for the confirmed goal, using the research. Every piece is decided from the goal; " +
          "there are no fixed copy or hook types. Do not ask the person how to write it: list open " +
          "writing questions in the draft so they can be answered with a researched recommendation.",
        "draft.json",
        { contract: "draft", needs: ["researcher"] },
      ),
      review("reviewer", REVIEW_TASK, ["researcher", "writer"]),
      {
        id: "recommender",
        kind: "synthesis",
        task:
          "From the reviewed research and draft, write one default recommendation per open writing question, " +
          "with the reason, the sources and one or two alternatives. The person only confirms or tweaks.",
        needs: [],
        needsAdopted: ["researcher", "writer"],
        reviews: [],
        contract: "recommendations",
        required: ["recommendations.json"],
        optional: ["notes.md"],
      },
    ],
    after: [
      approval(
        GATE_RECOMMENDATION_CONFIRMED,
        "Confirm the recommended copy, or say what to change. Answer in your own words.",
      ),
    ],
    supported: true,
    scored: true,
  },
  {
    id: "script",
    before: [],
    roles: [
      content("writer", "Write the script from the adopted copy and outline.", "draft.json", {
        contract: "draft",
      }),
      content(
        "cinematographer",
        "Design how each scene is shot: shot size, camera move and its motivation, lens, focus, transitions, effects and light. Read the reference images. Change no copy.",
        "script.json",
        { needs: ["writer"] },
      ),
      review(
        "fact-checker",
        "Check every factual sentence against the adopted research. " +
          "You run in your own context and you are never the author. Report findings; do not edit.",
        ["writer"],
      ),
      review("reviewer", REVIEW_TASK, ["writer", "cinematographer"]),
    ],
    after: [],
    supported: true,
  },
  {
    id: "social",
    before: [],
    roles: [
      content("writer", "Write the social posts from the adopted copy and script.", "draft.json", {
        contract: "draft",
      }),
      review("reviewer", REVIEW_TASK, ["writer"]),
    ],
    after: [],
    supported: true,
  },
  {
    id: "ready",
    before: [],
    roles: [],
    after: [
      approval(
        "publish-approved",
        "Do you approve publishing exactly this package? Answer in your own words.",
      ),
    ],
    supported: true,
  },
  { id: "published", before: [], roles: [], after: [], supported: false },
  { id: "learned", before: [], roles: [], after: [], supported: false },
];

/**
 * The stage model with the project's module switches applied. The topic
 * stage runs only with `research` on, the outline stage only with `outline`
 * on, and the script stage's fact-checker only with `fact_check` on.
 * Independent review is not a module: every stage that still has a content
 * role keeps its reviewer.
 */
export function applyModules(
  model: readonly StageDef[],
  modules: Readonly<ModuleSwitches>,
): StageDef[] {
  return model.map((stage) => {
    if (stage.id === "topic" && !modules.research) return { ...stage, off: true };
    if (stage.id === "outline" && !modules.outline) return { ...stage, off: true };
    if (stage.id === "script") {
      // The cinematographer belongs to the rewrite module (D-44): with it
      // off, the staged script stage is writer, fact-checker, reviewer.
      const kept = stage.roles.filter(
        (r) =>
          (modules.fact_check || r.id !== "fact-checker") &&
          (modules.rewrite || r.id !== "cinematographer"),
      );
      if (kept.length !== stage.roles.length) {
        const ids = new Set(kept.map((r) => r.id));
        const roles = kept.map((r) => ({
          ...r,
          needs: r.needs.filter((n) => ids.has(n)),
          needsAdopted: r.needsAdopted.filter((n) => ids.has(n)),
          reviews: r.reviews.filter((n) => ids.has(n)),
        }));
        return { ...stage, roles };
      }
    }
    return stage;
  });
}

export function isStage(value: string): value is StageId {
  return (STAGES as readonly string[]).includes(value);
}

export function isRole(value: string): value is RoleId {
  return (ROLES as readonly string[]).includes(value);
}

export function isAxis(value: string): value is Axis {
  return (AXES as readonly string[]).includes(value);
}

export function stageDef(stage: StageId, model: readonly StageDef[] = STAGE_MODEL): StageDef {
  const def = model.find((s) => s.id === stage);
  if (!def) throw configError("unknown_stage", `Unknown stage "${stage}".`);
  return def;
}

export function roleDef(
  stage: StageId,
  role: RoleId,
  model: readonly StageDef[] = STAGE_MODEL,
): RoleDef {
  const def = stageDef(stage, model).roles.find((r) => r.id === role);
  if (!def) {
    const known = stageDef(stage, model)
      .roles.map((r) => r.id)
      .join(", ");
    throw configError(
      "unknown_role",
      `Stage "${stage}" has no role "${role}". Roles: ${known || "none"}.`,
    );
  }
  return def;
}

/**
 * True for a review role that scores a draft against the project's scoring
 * standard: a review role of a scored stage that reviews a draft.
 */
export function scoresDrafts(stage: StageDef, role: RoleDef): boolean {
  return (
    stage.scored === true &&
    role.kind === "review" &&
    role.reviews.some((id) => stage.roles.find((r) => r.id === id)?.contract === "draft")
  );
}

/** Review roles that review `role` in this stage. */
export function reviewersOf(stage: StageDef, role: RoleId): RoleDef[] {
  return stage.roles.filter((r) => r.kind === "review" && r.reviews.includes(role));
}

/**
 * Structural rules no configuration can relax. A model that breaks one of
 * these is rejected before anything is derived from it.
 */
export function modelProblems(model: readonly StageDef[]): string[] {
  const problems: string[] = [];
  for (const stage of model) {
    const ids = stage.roles.map((r) => r.id);
    if (new Set(ids).size !== ids.length) problems.push(`${stage.id}: duplicate role ids`);
    if (stage.scored === true && !stage.roles.some((r) => scoresDrafts(stage, r)))
      problems.push(`${stage.id}: a scored stage needs a review role that reviews a draft`);
    if (stage.scored === true && stage.after.length === 0)
      problems.push(`${stage.id}: a scored stage needs a human gate after it`);
    for (const role of stage.roles) {
      if (role.kind === "content" && reviewersOf(stage, role.id).length === 0) {
        problems.push(`${stage.id}.${role.id}: content role has no independent reviewer`);
      }
      if (role.kind === "review") {
        if (role.reviews.length === 0)
          problems.push(`${stage.id}.${role.id}: review role reviews nothing`);
        if (role.reviews.includes(role.id))
          problems.push(`${stage.id}.${role.id}: a role cannot review itself`);
      }
      if (role.kind === "synthesis" && stage.after.length === 0) {
        problems.push(`${stage.id}.${role.id}: synthesis role needs a human gate after it`);
      }
      for (const other of [...role.needs, ...role.needsAdopted, ...role.reviews]) {
        const at = ids.indexOf(other);
        if (at === -1) problems.push(`${stage.id}.${role.id}: refers to unknown role "${other}"`);
        else if (at >= ids.indexOf(role.id))
          problems.push(`${stage.id}.${role.id}: "${other}" must come earlier`);
      }
    }
  }
  return problems;
}

export function assertModel(model: readonly StageDef[] = STAGE_MODEL): void {
  const problems = modelProblems(model);
  if (problems.length > 0) throw configError("invalid_stage_model", problems.join("; "), problems);
}
