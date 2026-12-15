import { describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import type { LedgerRecord } from "../../src/core/next.ts";
import {
  makeBuild,
  makeHandoff,
  makeReaction,
  makeRelease,
  productionLine,
  productionRecordsOf,
  requireSha256,
} from "../../src/core/production.ts";
import { newRewriteRecord } from "../../src/core/rewrite.ts";

const AT = "2026-01-01T00:00:00.000Z";
const TOKENS = "a".repeat(64);
const ARTIFACT = "b".repeat(64);

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof BungoError) return error.code;
    throw error;
  }
  return "no error";
}

function ledger(): LedgerRecord[] {
  return [
    newRewriteRecord({
      id: "rewrite-r1",
      style: "screenplay",
      alignTo: null,
      base: { draft: "draft-r1", variant: "v1" },
    }),
  ];
}

function handedOff(records: LedgerRecord[]): LedgerRecord[] {
  return [
    ...records,
    makeHandoff(records, {
      id: "production-handoff-1",
      rewrite: "rewrite-r1",
      designTokensSha256: TOKENS.toUpperCase(),
      producer: "  the render pipeline  ",
      recordedAt: AT,
    }),
  ];
}

function built(records: LedgerRecord[], mode = "production"): LedgerRecord[] {
  return [
    ...records,
    makeBuild(records, {
      id: "production-build-1",
      handoff: "production-handoff-1",
      artifactSha256: ARTIFACT,
      sourceRef: "repo@0123abc",
      producer: "the render pipeline",
      mode,
      recordedAt: AT,
    }),
  ];
}

describe("production records: the chain rewrite -> handoff -> build -> reaction/release", () => {
  test("a handoff binds a rewrite, the design-token digest and the producer", () => {
    const records = handedOff(ledger());
    const handoff = productionRecordsOf(records)[0];
    expect(handoff).toMatchObject({
      type: "production-handoff",
      rewrite: "rewrite-r1",
      // Stored lowercase, whatever case it was given in.
      design_tokens_sha256: TOKENS,
      producer: "the render pipeline",
      recorded_at: AT,
    });
  });

  test("a handoff for a rewrite that is not on the ledger is refused", () => {
    expect(
      code(() =>
        makeHandoff(ledger(), {
          id: "h",
          rewrite: "rewrite-nope",
          designTokensSha256: TOKENS,
          producer: "someone",
          recordedAt: AT,
        }),
      ),
    ).toBe("unknown_rewrite");
  });

  test("a digest that is not 64 hex characters is refused, for tokens and artifact alike", () => {
    expect(code(() => requireSha256("artifact-sha256", "abc123"))).toBe("invalid_sha256");
    expect(code(() => requireSha256("artifact-sha256", "g".repeat(64)))).toBe("invalid_sha256");
    expect(code(() => requireSha256("artifact-sha256", undefined))).toBe("invalid_sha256");
    expect(
      code(() =>
        makeHandoff(ledger(), {
          id: "h",
          rewrite: "rewrite-r1",
          designTokensSha256: "short",
          producer: "someone",
          recordedAt: AT,
        }),
      ),
    ).toBe("invalid_sha256");
    const records = handedOff(ledger());
    expect(
      code(() =>
        makeBuild(records, {
          id: "b",
          handoff: "production-handoff-1",
          artifactSha256: ARTIFACT.slice(1),
          sourceRef: "repo@0123abc",
          producer: "someone",
          mode: "production",
          recordedAt: AT,
        }),
      ),
    ).toBe("invalid_sha256");
  });

  test("a build binds its handoff, artifact digest, source reference, producer and mode", () => {
    const records = built(handedOff(ledger()));
    expect(productionRecordsOf(records)[1]).toMatchObject({
      type: "production-build",
      handoff: "production-handoff-1",
      artifact_sha256: ARTIFACT,
      source_ref: "repo@0123abc",
      producer: "the render pipeline",
      mode: "production",
    });
  });

  test("a build for an unknown handoff, or with an unknown mode, is refused", () => {
    const records = handedOff(ledger());
    const base = {
      id: "b",
      artifactSha256: ARTIFACT,
      sourceRef: "repo@0123abc",
      producer: "someone",
      recordedAt: AT,
    };
    expect(code(() => makeBuild(records, { ...base, handoff: "nope", mode: "production" }))).toBe(
      "unknown_handoff",
    );
    expect(
      code(() => makeBuild(records, { ...base, handoff: "production-handoff-1", mode: "final" })),
    ).toBe("invalid_mode");
    expect(
      code(() => makeBuild(records, { ...base, handoff: "production-handoff-1", mode: undefined })),
    ).toBe("invalid_mode");
  });

  test("a reaction holds the person's words against the build, apart from a copy reaction", () => {
    const records = built(handedOff(ledger()));
    const reaction = makeReaction(records, {
      id: "production-reaction-1",
      build: "production-build-1",
      words: "The seam at scene 4 jumps.",
      source: {
        kind: "relayed",
        channel: "relay",
        said_at: "chat",
        words_sha256: "c".repeat(64),
        recorded_by: "bungo-host",
      },
      recordedAt: AT,
    });
    expect(reaction.type).toBe("production-reaction");
    expect(reaction.words).toBe("The seam at scene 4 jumps.");
    expect(
      code(() =>
        makeReaction(records, {
          id: "r",
          build: "production-build-nope",
          words: "words",
          source: reaction.source,
          recordedAt: AT,
        }),
      ),
    ).toBe("unknown_build");
    expect(
      code(() =>
        makeReaction(records, {
          id: "r",
          build: "production-build-1",
          words: "  ",
          source: reaction.source,
          recordedAt: AT,
        }),
      ),
    ).toBe("reaction_empty");
  });

  test("a production build releases with a URL and a visibility", () => {
    const records = built(handedOff(ledger()));
    const release = makeRelease(records, {
      id: "production-release-1",
      build: "production-build-1",
      url: "https://example.invalid/watch/abc",
      visibility: "private",
      recordedAt: AT,
    });
    expect(release).toMatchObject({
      type: "production-release",
      build: "production-build-1",
      url: "https://example.invalid/watch/abc",
      visibility: "private",
    });
  });

  test("an exploration build can never be released", () => {
    const records = built(handedOff(ledger()), "exploration");
    expect(
      code(() =>
        makeRelease(records, {
          id: "rel",
          build: "production-build-1",
          url: "https://example.invalid/watch/abc",
          visibility: "private",
          recordedAt: AT,
        }),
      ),
    ).toBe("exploration_not_releasable");
  });

  test("a release refuses an unknown build, a bad URL and an unknown visibility", () => {
    const records = built(handedOff(ledger()));
    const base = { id: "rel", recordedAt: AT };
    expect(
      code(() =>
        makeRelease(records, {
          ...base,
          build: "nope",
          url: "https://example.invalid/x",
          visibility: "public",
        }),
      ),
    ).toBe("unknown_build");
    expect(
      code(() =>
        makeRelease(records, {
          ...base,
          build: "production-build-1",
          url: "not a url",
          visibility: "public",
        }),
      ),
    ).toBe("invalid_url");
    expect(
      code(() =>
        makeRelease(records, {
          ...base,
          build: "production-build-1",
          url: "file:///tmp/video.mp4",
          visibility: "public",
        }),
      ),
    ).toBe("invalid_url");
    expect(
      code(() =>
        makeRelease(records, {
          ...base,
          build: "production-build-1",
          url: "https://example.invalid/x",
          visibility: "friends",
        }),
      ),
    ).toBe("invalid_visibility");
  });

  test("a release refuses a build whose chain back to a rewrite is not on the ledger", () => {
    // A hand-edited ledger: the build names a handoff that is not there.
    const records: LedgerRecord[] = [
      {
        type: "production-build",
        id: "production-build-1",
        handoff: "production-handoff-gone",
        artifact_sha256: ARTIFACT,
        source_ref: "repo@0123abc",
        producer: "someone",
        mode: "production",
        recorded_at: AT,
      },
    ];
    expect(
      code(() =>
        makeRelease(records, {
          id: "rel",
          build: "production-build-1",
          url: "https://example.invalid/x",
          visibility: "unlisted",
          recordedAt: AT,
        }),
      ),
    ).toBe("production_chain_broken");
  });

  test("an old ledger with no production records reads as none, and lines name each kind", () => {
    expect(productionRecordsOf(ledger())).toEqual([]);
    const records = built(handedOff(ledger()));
    const lines = productionRecordsOf(records).map(productionLine);
    expect(lines[0]).toContain("handoff");
    expect(lines[0]).toContain("rewrite-r1");
    expect(lines[1]).toContain("build");
    expect(lines[1]).toContain("production");
  });
});
