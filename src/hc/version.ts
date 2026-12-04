/**
 * Which hc bungo supports. The protocol generation did not change between
 * hc releases bungo has run on, so an older core is not refused: a run on
 * one records a warning that says how to update. A version bungo cannot read
 * never blocks anything.
 */

/** The oldest hc release bungo is tested with and supports. */
export const MIN_HC_VERSION = "0.1.23";

/** `major.minor.patch` of a version string, with an optional leading `v` and any suffix after it ignored; null when there is none. */
export function parseVersion(version: string): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:$|[-+\s])/.exec(version.trim());
  if (!match) return null;
  const parts = [match[1], match[2], match[3]].map(Number);
  if (parts.some((n) => !Number.isSafeInteger(n))) return null;
  return parts as [number, number, number];
}

/**
 * Compare two versions by number, part by part: negative when `a` is older,
 * 0 when equal, positive when newer. null when either cannot be read.
 * A pre-release suffix is ignored, so `0.1.23-rc.1` counts as `0.1.23`.
 */
export function compareVersions(a: string, b: string): number | null {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return null;
  for (let i = 0; i < 3; i += 1) {
    const diff = (left[i] as number) - (right[i] as number);
    if (diff !== 0) return Math.sign(diff);
  }
  return 0;
}

/**
 * The warning for a core older than {@link MIN_HC_VERSION}, or null when the
 * core is that version or newer, or its version cannot be read.
 */
export function hcVersionWarning(version: string): string | null {
  const order = compareVersions(version, MIN_HC_VERSION);
  if (order === null || order >= 0) return null;
  return `hc ${version} is older than ${MIN_HC_VERSION}, the oldest hc bungo supports. The run goes on, but an older core can hand an agent the environment of whatever started it, and can report a failed start for a program that is running. Run \`hc update\`, then check \`hc --version\`.`;
}
