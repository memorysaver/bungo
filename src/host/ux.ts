/**
 * One way of asking, one way of confirming and one way of summing up, for
 * every command that records what a person says at a terminal.
 *
 *   heading   what the command is about to ask, and that words are kept as typed
 *   ask       a question; the answer is the person's own words
 *   choose    a question with a few listed answers
 *   keepEditDelete  one proposed item of a list: keep it, reword it or drop it
 *   confirm   what is about to be recorded, then `y` to record or `n` to cancel
 *   recorded  what was recorded, and what comes next
 */
import { notReady } from "../core/errors.ts";
import { parseEntryAnswer } from "../core/feedback.ts";
import type { HumanInput } from "./human.ts";

/** The keys every confirmation takes. Anything but yes cancels. */
export const CONFIRM_HINT = "[y] record  ·  [n] cancel";

export function heading(human: HumanInput, title: string, lines: readonly string[] = []): void {
  human.say(`── ${title} ──`);
  for (const line of lines) human.say(line);
}

/** True for the answers that mean yes: `y` or `yes`, in any case. */
export function isYes(answer: string): boolean {
  const typed = answer.trim().toLowerCase();
  return typed === "y" || typed === "yes";
}

/**
 * Show what is about to be recorded and ask once. Records only on `y` or
 * `yes`; anything else cancels and nothing is written.
 */
export async function confirm(
  human: HumanInput,
  summary: readonly string[],
  code = "not_recorded",
): Promise<string> {
  human.say("About to record:");
  for (const line of summary) human.say(`  ${line}`);
  const answer = await human.ask(`Record this? ${CONFIRM_HINT}`);
  if (!isYes(answer)) throw notReady(code, "Cancelled. Nothing was recorded.");
  return answer;
}

/** A yes-or-no question about one item of a list. Not a record by itself. */
export async function yesNo(human: HumanInput, question: string): Promise<boolean> {
  return isYes(await human.ask(`${question} [y] yes  ·  [n] no`));
}

/** The keys every proposed item takes. */
export const ITEM_HINT = "[y] keep  ·  [e] edit  ·  [d] delete";

/**
 * Show one item an agent proposed and ask what the person does with it. An
 * agent's proposal is nothing until the person keeps it, so an answer that is
 * none of the three is asked for once more, and after that the item is
 * dropped: never kept by default.
 */
export async function keepEditDelete(
  human: HumanInput,
  lines: readonly string[],
): Promise<"keep" | "edit" | "delete"> {
  for (const line of lines) human.say(line);
  for (const question of [`Keep it? ${ITEM_HINT}`, `Type y, e or d. ${ITEM_HINT}`]) {
    const choice = parseEntryAnswer(await human.ask(question));
    if (choice !== null) return choice;
  }
  human.say("  No clear answer, so it is not kept.");
  return "delete";
}

/** The closing lines every recording command prints. */
export function recorded(what: readonly string[], next: readonly string[]): string[] {
  return [...what.map((line) => `Recorded: ${line}`), ...next.map((line) => `Next: ${line}`)];
}

/** Shorten text for a one-line summary. */
export function brief(text: string, max = 100): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}
