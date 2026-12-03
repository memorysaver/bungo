/**
 * Values an agent repeats that the host already knows.
 *
 * The host binds what a worker hands in to the attempt it dispatched: it
 * reads only the candidate dir it made for that attempt, in a run dir of its
 * own, and it checks the dir and the packet there itself. So no agent is
 * asked to copy an id, a digest, a nonce or a schema name; such a field may
 * be left out. When an agent (or an older prompt) still writes one, the value
 * is advisory and is read like this:
 *
 * - absent, or null: nothing to check;
 * - the same as the host's: fine;
 * - an id (a run id, an attempt id, a round, a goal id, a schema name): a
 *   different value names something else, and the file is refused, because a
 *   short structured value that differs says the file was made for another
 *   run, attempt, goal or contract;
 * - a digest or a nonce (random hex): a value within a few edits of the
 *   host's is a slip in copying it and is ignored with a note; a value that is
 *   not a hex string at least half as long as the host's names nothing and is
 *   ignored with a note; any other hex value names another package, tree or
 *   attempt and the file is refused. Two
 *   independent random values agree at one hex position with chance 1/16, so
 *   a value from another package lies within ⌊length/8⌋ edits of the host's
 *   with a chance far below anything that happens.
 *
 * Pure: no IO.
 */

export type EchoKind = "id" | "digest";

export interface EchoCheck {
  /** Why the file is refused, or null. */
  problem: string | null;
  /** Why a value was ignored, or null. */
  note: string | null;
}

const NOTHING: EchoCheck = { problem: null, note: null };
const HEX = /^[0-9a-f]+$/;

/** Edits a copy of a random hex value may be away from it and still be read as a slip. */
export function slipDistance(length: number): number {
  return Math.floor(length / 8);
}

/** Levenshtein distance, stopping early once it is past `limit`. */
export function editDistance(a: string, b: string, limit = Number.POSITIVE_INFINITY): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_unused, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(
        (previous[j] as number) + 1,
        (current[j - 1] as number) + 1,
        (previous[j - 1] as number) + cost,
      );
      current.push(value);
      if (value < best) best = value;
    }
    if (best > limit) return limit + 1;
    previous = current;
  }
  return previous[b.length] as number;
}

/**
 * Check one value an agent repeated against the host's own. `field` names it
 * in the message; `other` says what a different value would belong to.
 */
export function checkEcho(
  field: string,
  value: unknown,
  expected: string | number,
  kind: EchoKind,
  other: string,
): EchoCheck {
  if (value === undefined || value === null) return NOTHING;
  if (value === expected) return NOTHING;
  const given = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  const want = String(expected);
  if (given === want) return NOTHING;
  if (kind === "id")
    return {
      problem: `${field} is ${JSON.stringify(value)}, but the host dispatched ${JSON.stringify(expected)}: the file belongs to ${other}. Leave it out: the host knows it`,
      note: null,
    };
  const lower = given.toLowerCase();
  if (typeof value !== "string" || !HEX.test(lower) || lower.length < want.length / 2)
    return {
      problem: null,
      note: `${field} ${JSON.stringify(value)} names no digest; ignored, the host binds the file itself`,
    };
  const limit = slipDistance(want.length);
  if (editDistance(lower, want, limit) <= limit)
    return {
      problem: null,
      note: `${field} ${JSON.stringify(value)} is a slip in copying ${want}; ignored, the host binds the file itself`,
    };
  return {
    problem: `${field} is ${JSON.stringify(value)}, but the host dispatched ${want}: the file belongs to ${other}. Leave it out: the host knows it`,
    note: null,
  };
}

/** Only the problem of `checkEcho`, as a list. */
export function echoProblems(
  field: string,
  value: unknown,
  expected: string | number,
  kind: EchoKind,
  other: string,
): string[] {
  const check = checkEcho(field, value, expected, kind, other);
  return check.problem !== null ? [check.problem] : [];
}

/**
 * A file's `schema` may be left out: the host knows which file it asked for.
 * One that names another schema is a file of another kind.
 */
export function schemaProblems(raw: Record<string, unknown>, expected: string): string[] {
  const value = raw["schema"];
  if (value === undefined || value === null || value === expected) return [];
  return [`schema must be "${expected}" when it is given (it may be left out)`];
}
