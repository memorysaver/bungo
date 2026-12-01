/**
 * Times as a person reads them: local time with the zone named, never a bare
 * UTC stamp. Records on disk keep ISO UTC; only what is printed goes through
 * here.
 */

function known(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * The zone times are shown in: the given one, else the system's. A zone the
 * runtime does not know is shown as UTC, and named UTC.
 */
export function zoneName(zone?: string): string {
  if (zone !== undefined && zone !== "") return known(zone) ? zone : "UTC";
  try {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function parts(date: Date, zone: string): Record<string, string> {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZone: zone,
  });
  const out: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) out[part.type] = part.value;
  return out;
}

/** "18:42:07 Asia/Taipei": for progress lines. */
export function clock(date: Date, zone?: string): string {
  const name = zoneName(zone);
  const p = parts(date, name);
  return `${p["hour"]}:${p["minute"]}:${p["second"]} ${name}`;
}

/** "2026-12-01 18:42 Asia/Taipei": for a recorded time shown to a person. */
export function stamp(when: Date | string, zone?: string): string {
  const date = typeof when === "string" ? new Date(when) : when;
  if (Number.isNaN(date.getTime())) return String(when);
  const name = zoneName(zone);
  const p = parts(date, name);
  return `${p["year"]}-${p["month"]}-${p["day"]} ${p["hour"]}:${p["minute"]} ${name}`;
}

/** "4m 12s": how long something took. */
export function elapsed(from: Date, to: Date): string {
  const seconds = Math.max(0, Math.round((to.getTime() - from.getTime()) / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
}
