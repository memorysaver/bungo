/**
 * "Did you mean": the registered names closest to one that was typed and is
 * not registered. Pure; it only compares strings.
 */

function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        (previous[j] as number) + 1,
        (current[j - 1] as number) + 1,
        (previous[j - 1] as number) + cost,
      );
    }
    previous = current;
  }
  return previous[b.length] as number;
}

/**
 * The ids closest to `typed`, best first, at most `max` of them. An id whose
 * last segment (after the last "/") is the typed word comes first, then ids
 * that contain it, then ids within a small edit distance of it, by whole id
 * or by last segment. Case is ignored. Empty when nothing is close.
 */
export function closestIds(typed: string, ids: readonly string[], max = 3): string[] {
  const want = typed.trim().toLowerCase();
  if (want === "") return [];
  const last = (id: string): string => id.slice(id.lastIndexOf("/") + 1);
  const lower = ids.map((id) => ({ id, whole: id.toLowerCase(), tail: last(id).toLowerCase() }));
  const exactTail = lower.filter((c) => c.tail === want);
  if (exactTail.length > 0) return exactTail.map((c) => c.id).slice(0, max);
  const containing = lower.filter((c) => c.whole.includes(want));
  if (containing.length > 0)
    return containing
      .sort((x, y) => x.whole.length - y.whole.length || x.id.localeCompare(y.id))
      .map((c) => c.id)
      .slice(0, max);
  const limit = Math.max(2, Math.floor(want.length / 3));
  return lower
    .map((c) => ({ id: c.id, d: Math.min(distance(want, c.whole), distance(want, c.tail)) }))
    .filter((c) => c.d <= limit)
    .sort((x, y) => x.d - y.d || x.id.localeCompare(y.id))
    .map((c) => c.id)
    .slice(0, max);
}
