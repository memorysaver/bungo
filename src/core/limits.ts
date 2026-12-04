/**
 * Every hard limit the host checks on what a draft step or the extractor of
 * `bungo feel` hands in, in one table, rendered into that step's prompt from
 * the same constants the validators use. An agent that is held to a number
 * is told the number: "keep it short" is not a limit anyone can meet on
 * purpose. A test reads the constants exported by the validators' modules
 * and fails when one is missing here or when a prompt does not state it.
 */
import {
  BRIEF_BOUNDS,
  MAX_CARD_LINE,
  MAX_CLAIM_TEXT,
  MAX_READER_NOTE,
  MIN_PARAGRAPH_START,
} from "./brief.ts";
import { DEFAULT_CANDIDATE_LIMITS, MAX_ITEM_ID } from "./contracts.ts";
import {
  DIRECTIONS,
  DRAFT_STEP_IDS,
  type DraftStepId,
  MAX_LABEL_LENGTH,
  MAX_NOTE_LENGTH,
  VARIANTS,
} from "./draft.ts";
import {
  MAX_ENTRIES,
  MAX_ENTRY_TEXT,
  MAX_FEEDBACK_NOTE,
  MAX_QUESTION_LENGTH,
  MIN_RHETORIC_LINE,
  MIN_SOURCE_QUOTE,
} from "./feedback.ts";
import { FILL_BOUNDS, MAX_FILL_NOTE, MAX_SOURCE_TITLE } from "./fill.ts";
import { MAX_MEANING, MAX_SIGN, MAX_TERM_NAME, REFRAME_TERMS } from "./reframe.ts";

/** The steps of a round, the extractor of `bungo feel`, and the reframer of `bungo reframe`. */
export type LimitStep = DraftStepId | "feel" | "reframe";

/** Parts of a review that are only asked for in some rounds. */
export type LimitPart = "reader" | "feedback" | "rhetoric" | "reframe";

export interface StepLimit {
  /** The exported constant the validator checks against, by name. */
  name: string;
  /** Its numbers, in the order the constant holds them. */
  values: readonly number[];
  steps: readonly LimitStep[];
  /** Shown only when the step is asked for this part. */
  part?: LimitPart;
  /** The line the prompt shows. */
  text: string;
}

export const LIMITS: readonly StepLimit[] = [
  {
    name: "DEFAULT_CANDIDATE_LIMITS",
    values: [DEFAULT_CANDIDATE_LIMITS.maxFileBytes, DEFAULT_CANDIDATE_LIMITS.maxFiles],
    steps: [...DRAFT_STEP_IDS, "feel", "reframe"],
    text: `Each file you hand in: at most ${DEFAULT_CANDIDATE_LIMITS.maxFileBytes} bytes; at most ${DEFAULT_CANDIDATE_LIMITS.maxFiles} files in all.`,
  },
  {
    name: "MAX_CARD_LINE",
    values: [MAX_CARD_LINE],
    steps: ["brief"],
    text: `\`reader.who\`, \`reader.basis\`, and every line of \`reader.knows\` and \`reader.takeaways\`: at most ${MAX_CARD_LINE} characters each. \`basis\` is two or three short sentences, not a paragraph.`,
  },
  {
    name: "BRIEF_BOUNDS",
    values: [
      BRIEF_BOUNDS.knows.min,
      BRIEF_BOUNDS.knows.max,
      BRIEF_BOUNDS.takeaways.min,
      BRIEF_BOUNDS.takeaways.max,
      BRIEF_BOUNDS.claims.max,
    ],
    steps: ["brief"],
    text: `\`reader.knows\`: ${BRIEF_BOUNDS.knows.min} to ${BRIEF_BOUNDS.knows.max} lines. \`reader.takeaways\`: ${BRIEF_BOUNDS.takeaways.min} to ${BRIEF_BOUNDS.takeaways.max} lines. \`claims\`: at most ${BRIEF_BOUNDS.claims.max}.`,
  },
  {
    name: "MAX_CLAIM_TEXT",
    values: [MAX_CLAIM_TEXT],
    steps: ["brief"],
    text: `\`claim\`, \`missing\` and \`get\` of a claim: at most ${MAX_CLAIM_TEXT} characters each.`,
  },
  {
    name: "MAX_ITEM_ID",
    values: [MAX_ITEM_ID],
    steps: ["brief", "fill", "write", "review"],
    text: `Every \`id\` you make up: lowercase letters, digits and "-", starting with a letter or a digit, at most ${MAX_ITEM_ID} characters.`,
  },
  {
    name: "MIN_SOURCE_QUOTE",
    values: [MIN_SOURCE_QUOTE],
    steps: ["brief", "fill", "recheck", "review"],
    text: `Every \`quote\` you cite from a file holds at least ${MIN_SOURCE_QUOTE} characters, not counting whitespace. A shorter one is not looked up and counts as no passage.`,
  },
  {
    name: "FILL_BOUNDS",
    values: [FILL_BOUNDS.sources.max, FILL_BOUNDS.passages.max, FILL_BOUNDS.quote.max],
    steps: ["fill"],
    text: `At most ${FILL_BOUNDS.sources.max} sources in all, ${FILL_BOUNDS.passages.max} passages for one gap, and ${FILL_BOUNDS.quote.max} characters for one passage.`,
  },
  {
    name: "MAX_FILL_NOTE",
    values: [MAX_FILL_NOTE],
    steps: ["fill", "recheck"],
    text: `\`where\` and \`note\` of the fill step, and \`missing\` of the re-check: at most ${MAX_FILL_NOTE} characters each.`,
  },
  {
    name: "MAX_SOURCE_TITLE",
    values: [MAX_SOURCE_TITLE],
    steps: ["fill"],
    text: `A source's \`title\`: at most ${MAX_SOURCE_TITLE} characters.`,
  },
  {
    name: "VARIANTS",
    values: [VARIANTS.min, VARIANTS.max],
    steps: ["write"],
    text: `\`variants\`: ${VARIANTS.min} to ${VARIANTS.max}, each with its own text.`,
  },
  {
    name: "DIRECTIONS",
    values: [DIRECTIONS.min, DIRECTIONS.max],
    steps: ["review"],
    text: `\`directions\`: ${DIRECTIONS.min} to ${DIRECTIONS.max}.`,
  },
  {
    name: "MAX_NOTE_LENGTH",
    values: [MAX_NOTE_LENGTH],
    steps: ["review"],
    text: `\`principles.notes\`, \`goal.notes\`, the \`notes\` on each variant and on each bar, and each direction's \`change\`: at most ${MAX_NOTE_LENGTH} characters each.`,
  },
  {
    name: "MAX_LABEL_LENGTH",
    values: [MAX_LABEL_LENGTH],
    steps: ["review"],
    text: `A direction's \`label\`: at most ${MAX_LABEL_LENGTH} characters, and no two the same.`,
  },
  {
    name: "MAX_READER_NOTE",
    values: [MAX_READER_NOTE],
    steps: ["review"],
    part: "reader",
    text: `In \`reader_value\`, every \`note\`: at most ${MAX_READER_NOTE} characters.`,
  },
  {
    name: "MIN_PARAGRAPH_START",
    values: [MIN_PARAGRAPH_START],
    steps: ["review"],
    part: "reader",
    text: `In \`reader_value\`, every \`starts\`: at least ${MIN_PARAGRAPH_START} characters, not counting whitespace, copied from the variant.`,
  },
  {
    name: "MAX_FEEDBACK_NOTE",
    values: [MAX_FEEDBACK_NOTE],
    steps: ["review"],
    part: "feedback",
    text: `In \`feedback\`, every \`note\`: at most ${MAX_FEEDBACK_NOTE} characters.`,
  },
  {
    name: "MAX_FEEDBACK_NOTE",
    values: [MAX_FEEDBACK_NOTE],
    steps: ["review"],
    part: "reframe",
    text: `In \`reframe\`, every \`note\`: at most ${MAX_FEEDBACK_NOTE} characters.`,
  },
  {
    name: "MIN_RHETORIC_LINE",
    values: [MIN_RHETORIC_LINE],
    steps: ["review"],
    part: "rhetoric",
    text: `In \`rhetoric\`, every \`line\`: at least ${MIN_RHETORIC_LINE} characters, not counting whitespace.`,
  },
  {
    name: "MAX_ENTRIES",
    values: [MAX_ENTRIES],
    steps: ["feel"],
    text: `\`entries\`: at most ${MAX_ENTRIES}.`,
  },
  {
    name: "MAX_ENTRY_TEXT",
    values: [MAX_ENTRY_TEXT],
    steps: ["feel"],
    text: `Every entry's \`text\`: at most ${MAX_ENTRY_TEXT} characters.`,
  },
  {
    name: "MAX_QUESTION_LENGTH",
    values: [MAX_QUESTION_LENGTH],
    steps: ["feel"],
    text: `Every \`question\`: at most ${MAX_QUESTION_LENGTH} characters.`,
  },
  {
    name: "REFRAME_TERMS",
    values: [REFRAME_TERMS.min, REFRAME_TERMS.max],
    steps: ["reframe"],
    text: `\`terms\`: ${REFRAME_TERMS.min} to ${REFRAME_TERMS.max} when you propose any, none twice; or \`"reframe": "none"\` with a reason.`,
  },
  {
    name: "MAX_TERM_NAME",
    values: [MAX_TERM_NAME],
    steps: ["reframe"],
    text: `\`term_zh\` and \`term_en\`: at most ${MAX_TERM_NAME} characters each.`,
  },
  {
    name: "MAX_MEANING",
    values: [MAX_MEANING],
    steps: ["reframe"],
    text: `Every \`meaning\`: at most ${MAX_MEANING} characters, one plain line.`,
  },
  {
    name: "MAX_SIGN",
    values: [MAX_SIGN],
    steps: ["reframe"],
    text: `Every \`sign\`: at most ${MAX_SIGN} characters.`,
  },
  {
    name: "MAX_FEEDBACK_NOTE",
    values: [MAX_FEEDBACK_NOTE],
    steps: ["reframe"],
    text: `\`note\`: at most ${MAX_FEEDBACK_NOTE} characters.`,
  },
];

/** The limits of one step, as prompt lines; empty when the step has none. */
export function limitLines(step: LimitStep, parts: readonly LimitPart[] = []): string[] {
  const mine = LIMITS.filter(
    (limit) =>
      limit.steps.includes(step) && (limit.part === undefined || parts.includes(limit.part)),
  );
  if (mine.length === 0) return [];
  return [
    "## Limits the host checks",
    "",
    "The host counts these in what you hand in. One broken limit rejects the whole file, and the step is run again. Characters are counted as written, spaces and punctuation included; count before you write the file.",
    "",
    ...mine.map((limit) => `- ${limit.text}`),
    "",
  ];
}
