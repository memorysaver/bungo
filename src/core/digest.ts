import { createHash } from "node:crypto";

export function sha256(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/** JSON with object keys sorted, so the same value always has the same bytes. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      if (record[key] !== undefined) out[key] = sortValue(record[key]);
    }
    return out;
  }
  return value;
}

export function digestJson(value: unknown): string {
  return sha256(canonicalJson(value));
}

export interface FileDigest {
  /** Path relative to the tree root, forward slashes. */
  path: string;
  size: number;
  sha256: string;
}

/**
 * Digest of a folder: sorted relative path, size and sha256 of the raw bytes
 * of every file. Only the files passed in count; callers decide what belongs
 * to the tree.
 */
export function treeDigest(files: readonly FileDigest[]): string {
  const lines = [...files]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((f) => `${f.path}\0${f.size}\0${f.sha256}\n`);
  return sha256(lines.join(""));
}
