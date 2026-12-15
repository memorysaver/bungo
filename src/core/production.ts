/**
 * Production records (D-56): the decisions and bindings after copy.
 *
 * Production itself happens outside bungo, with whatever producer the
 * project uses. bungo never runs a build, fetches an artifact or publishes
 * anything; it only records, on the story's ledger, what was handed off,
 * what was built from it, what a person said about that build, and where
 * it was released. Every record holds hashes and references only, never
 * the artifact, the design tokens or the build source itself.
 *
 * The chain is the point:
 *
 *   rewrite -> production-handoff -> production-build -> production-reaction
 *                                                    -> production-release
 *
 * A build names its handoff and a handoff names its rewrite, so a release
 * can always be traced back to the script and the design tokens it was
 * made from. An exploration build is recorded the same way and can never
 * be released: releasing one is refused, not warned about.
 */
import { configError } from "./errors.ts";
import type { LedgerRecord, PersonSource } from "./next.ts";

/** How a build was made: for release, or to explore. Only production builds release. */
export const PRODUCTION_MODES = ["production", "exploration"] as const;
export type ProductionMode = (typeof PRODUCTION_MODES)[number];

/** How visible a release is where it was put. A word bungo records, not a setting it applies. */
export const RELEASE_VISIBILITIES = ["private", "public", "unlisted"] as const;
export type ReleaseVisibility = (typeof RELEASE_VISIBILITIES)[number];

/**
 * A rewrite handed to a producer: which rewrite, the digest of the design
 * tokens it was handed with, and who or what received it. The tokens
 * themselves stay with the producer; the digest is what ties a later
 * build to the look it was made under.
 */
export interface ProductionHandoffRecord {
  type: "production-handoff";
  id: string;
  /** The rewrite record handed off. It must be on this story's ledger. */
  rewrite: string;
  /** sha256 of the design tokens as handed over, lowercase hex. */
  design_tokens_sha256: string;
  /** Who or what produces from here: a person, a tool, a pipeline. Free text. */
  producer: string;
  recorded_at: string;
}

/**
 * One artifact a producer built from a handoff: its digest, a reference
 * to the build source it came from (a commit, a path, a job id — opaque
 * to bungo, never fetched or run), who built it, and whether it was made
 * for release or to explore.
 */
export interface ProductionBuildRecord {
  type: "production-build";
  id: string;
  /** The handoff this build was made from. */
  handoff: string;
  /** sha256 of the built artifact (the video, the package), lowercase hex. */
  artifact_sha256: string;
  /** Where the build source is, as the producer names it. A reference only. */
  source_ref: string;
  producer: string;
  mode: ProductionMode;
  recorded_at: string;
}

/**
 * A person's reaction to one build, in their own words, typed at a
 * terminal or relayed word for word. It is its own record type, apart
 * from the copy reaction (`bungo feel`): it moves no draft loop, runs no
 * extractor, and answers the build, not a round.
 */
export interface ProductionReactionRecord {
  type: "production-reaction";
  id: string;
  /** The build the words are about. */
  build: string;
  /** The person's own words, unedited. */
  words: string;
  source: PersonSource;
  recorded_at: string;
}

/**
 * A build put somewhere: the address it was released at and how visible
 * it is there. bungo records the release; it does not perform it. Only a
 * production build whose handoff and rewrite are on the ledger can be
 * released.
 */
export interface ProductionReleaseRecord {
  type: "production-release";
  id: string;
  build: string;
  url: string;
  visibility: ReleaseVisibility;
  recorded_at: string;
}

export type ProductionRecord =
  | ProductionHandoffRecord
  | ProductionBuildRecord
  | ProductionReactionRecord
  | ProductionReleaseRecord;

/** Every production record of a story, oldest first. Old ledgers have none. */
export function productionRecordsOf(records: readonly LedgerRecord[]): ProductionRecord[] {
  return records.filter(
    (record): record is ProductionRecord =>
      record.type === "production-handoff" ||
      record.type === "production-build" ||
      record.type === "production-reaction" ||
      record.type === "production-release",
  );
}

const SHA256_HEX = /^[0-9a-fA-F]{64}$/;

/**
 * A sha256 digest as given, stored lowercase. Anything that is not 64 hex
 * characters is refused before anything is recorded: a short or mistyped
 * digest would bind a build to nothing.
 */
export function requireSha256(flag: string, value: string | undefined): string {
  const given = (value ?? "").trim();
  if (!SHA256_HEX.test(given))
    throw configError(
      "invalid_sha256",
      `--${flag} takes a sha256 digest: 64 hex characters. "${given}" is not one. Nothing was recorded.`,
    );
  return given.toLowerCase();
}

/** A required piece of free text (a producer, a source reference), trimmed. */
export function requireText(flag: string, value: string | undefined, what: string): string {
  const given = (value ?? "").trim();
  if (given === "")
    throw configError("missing_option", `--${flag} is required: ${what}. Nothing was recorded.`);
  return given;
}

function requireMode(value: string | undefined): ProductionMode {
  const given = (value ?? "").trim();
  if (!(PRODUCTION_MODES as readonly string[]).includes(given))
    throw configError(
      "invalid_mode",
      `--mode takes one of ${PRODUCTION_MODES.join(", ")}; "${given}" is not one. An exploration build can never be released. Nothing was recorded.`,
    );
  return given as ProductionMode;
}

function requireVisibility(value: string | undefined): ReleaseVisibility {
  const given = (value ?? "").trim();
  if (!(RELEASE_VISIBILITIES as readonly string[]).includes(given))
    throw configError(
      "invalid_visibility",
      `--visibility takes one of ${RELEASE_VISIBILITIES.join(", ")}; "${given}" is not one. Nothing was recorded.`,
    );
  return given as ReleaseVisibility;
}

function requireUrl(value: string | undefined): string {
  const given = (value ?? "").trim();
  let parsed: URL;
  try {
    parsed = new URL(given);
  } catch {
    throw configError(
      "invalid_url",
      `--url takes the address the build was released at; "${given}" is not a URL. Nothing was recorded.`,
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
    throw configError(
      "invalid_url",
      `--url takes an http or https address; "${given}" is not one. Nothing was recorded.`,
    );
  return given;
}

function find<T extends LedgerRecord["type"]>(
  records: readonly LedgerRecord[],
  type: T,
  id: string,
): Extract<LedgerRecord, { type: T }> | undefined {
  return records.find(
    (record): record is Extract<LedgerRecord, { type: T }> =>
      record.type === type && record.id === id,
  );
}

/** A handoff, checked against the ledger it will join. */
export function makeHandoff(
  records: readonly LedgerRecord[],
  input: {
    id: string;
    rewrite: string | undefined;
    designTokensSha256: string | undefined;
    producer: string | undefined;
    recordedAt: string;
  },
): ProductionHandoffRecord {
  const rewrite = requireText("rewrite", input.rewrite, "the rewrite being handed off");
  if (!find(records, "rewrite", rewrite))
    throw configError(
      "unknown_rewrite",
      `No rewrite "${rewrite}" on this story's ledger, so there is nothing to hand off. Nothing was recorded.`,
    );
  return {
    type: "production-handoff",
    id: input.id,
    rewrite,
    design_tokens_sha256: requireSha256("design-tokens-sha256", input.designTokensSha256),
    producer: requireText("producer", input.producer, "who or what produces from here"),
    recorded_at: input.recordedAt,
  };
}

/** A build, checked against the ledger it will join. */
export function makeBuild(
  records: readonly LedgerRecord[],
  input: {
    id: string;
    handoff: string | undefined;
    artifactSha256: string | undefined;
    sourceRef: string | undefined;
    producer: string | undefined;
    mode: string | undefined;
    recordedAt: string;
  },
): ProductionBuildRecord {
  const handoff = requireText("handoff", input.handoff, "the handoff this build was made from");
  if (!find(records, "production-handoff", handoff))
    throw configError(
      "unknown_handoff",
      `No production handoff "${handoff}" on this story's ledger. Record the handoff first: bungo production handoff. Nothing was recorded.`,
    );
  return {
    type: "production-build",
    id: input.id,
    handoff,
    artifact_sha256: requireSha256("artifact-sha256", input.artifactSha256),
    source_ref: requireText(
      "source-ref",
      input.sourceRef,
      "a reference to the build source (a commit, a path, a job id)",
    ),
    producer: requireText("producer", input.producer, "who or what built it"),
    mode: requireMode(input.mode),
    recorded_at: input.recordedAt,
  };
}

/** A person's reaction to a build. The words and their source are the host's to get. */
export function makeReaction(
  records: readonly LedgerRecord[],
  input: {
    id: string;
    build: string | undefined;
    words: string;
    source: PersonSource;
    recordedAt: string;
  },
): ProductionReactionRecord {
  const build = requireText("build", input.build, "the build the words are about");
  if (!find(records, "production-build", build))
    throw configError(
      "unknown_build",
      `No production build "${build}" on this story's ledger. Nothing was recorded.`,
    );
  if (input.words.trim() === "")
    throw configError(
      "reaction_empty",
      "A reaction to a build needs the person's words. Nothing was recorded.",
    );
  return {
    type: "production-reaction",
    id: input.id,
    build,
    words: input.words,
    source: input.source,
    recorded_at: input.recordedAt,
  };
}

/**
 * A release, checked against the ledger it will join. The build must be a
 * production build, and its chain back to a rewrite must hold on this
 * ledger: an exploration build, or a build whose handoff or rewrite is
 * not recorded here, is refused. Whether that rewrite was accepted by a
 * person is not checked in this version (docs/design/production-records.md).
 */
export function makeRelease(
  records: readonly LedgerRecord[],
  input: {
    id: string;
    build: string | undefined;
    url: string | undefined;
    visibility: string | undefined;
    recordedAt: string;
  },
): ProductionReleaseRecord {
  const buildId = requireText("build", input.build, "the build being released");
  const build = find(records, "production-build", buildId);
  if (!build)
    throw configError(
      "unknown_build",
      `No production build "${buildId}" on this story's ledger. Nothing was recorded.`,
    );
  if (build.mode !== "production")
    throw configError(
      "exploration_not_releasable",
      `Build "${buildId}" is an exploration build, and an exploration build can never be released. Build it again as --mode production and release that. Nothing was recorded.`,
    );
  const handoff = find(records, "production-handoff", build.handoff);
  if (!handoff || !find(records, "rewrite", handoff.rewrite))
    throw configError(
      "production_chain_broken",
      `Build "${buildId}" does not trace back to a rewrite on this story's ledger (handoff "${build.handoff}"), so it cannot be released from here. Nothing was recorded.`,
    );
  return {
    type: "production-release",
    id: input.id,
    build: buildId,
    url: requireUrl(input.url),
    visibility: requireVisibility(input.visibility),
    recorded_at: input.recordedAt,
  };
}

/** One production record as a line a person can read. */
export function productionLine(record: ProductionRecord): string {
  switch (record.type) {
    case "production-handoff":
      return `${record.id}  handoff   rewrite ${record.rewrite}  design tokens ${record.design_tokens_sha256.slice(0, 12)}…  producer ${record.producer}  ${record.recorded_at}`;
    case "production-build":
      return `${record.id}  build     ${record.mode}  handoff ${record.handoff}  artifact ${record.artifact_sha256.slice(0, 12)}…  source ${record.source_ref}  producer ${record.producer}  ${record.recorded_at}`;
    case "production-reaction":
      return `${record.id}  reaction  build ${record.build}  "${record.words}"  ${record.recorded_at}`;
    case "production-release":
      return `${record.id}  release   build ${record.build}  ${record.visibility}  ${record.url}  ${record.recorded_at}`;
  }
}
