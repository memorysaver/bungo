import { describe, expect, test } from "vitest";
import { type AttemptIdentity, checkResult, validateResult } from "../../src/core/contracts.ts";
import { checkEcho, editDistance } from "../../src/core/echo.ts";

/**
 * The identity of the attempt a real run rejected: the brief step of round 2,
 * attempt 4. Its agent copied the package digest and dropped five hex digits.
 */
const REAL: AttemptIdentity = {
  run_id: "20261203-draft-brief-39b8a4a0",
  round: 2,
  attempt: 4,
  nonce: "45eee7528e209a627174e442637ff5b9",
  package_sha256: "09102d2b18fda5caab4764cee1f2451d6cb6d1eb827298d77cb8dcd208c914aa",
};
/** What that agent wrote: 59 characters instead of 64. */
const REAL_SLIP = "09102d2b18fda5caab4764cee1f2451d6eb827298d77cb8dcd208c914aa";
/** The digest of another package. */
const OTHER_PACKAGE = "5b1f0e3c9a7d2468ace013579bdf2468ace013579bdf02468ace13579bdf0246";
const PRESENT = ["brief.json", "result.json"];

/** The result.json that real run handed in, field for field. */
const realResult = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  schema: "bungo-worker-result/v1",
  run_id: REAL.run_id,
  round: REAL.round,
  attempt: REAL.attempt,
  nonce: REAL.nonce,
  package_sha256: REAL_SLIP,
  outcome: "done",
  artifacts: [{ path: "brief.json" }],
  blockers: [],
  ...overrides,
});

describe("the host binds a result to the attempt it dispatched; echoed ids are advisory", () => {
  test("replay: the real 59-character package digest no longer fails the attempt", () => {
    expect(REAL_SLIP).toHaveLength(59);
    expect(validateResult(realResult(), REAL, PRESENT)).toEqual([]);
    const checked = checkResult(realResult(), REAL, PRESENT);
    expect(checked.problems).toEqual([]);
    expect(checked.notes.join()).toContain("slip in copying");
  });

  test("a result that echoes nothing the host knows is accepted", () => {
    expect(validateResult({ outcome: "done", blockers: [] }, REAL, PRESENT)).toEqual([]);
    expect(validateResult({ outcome: "done" }, REAL, PRESENT)).toEqual([]);
    expect(
      validateResult({ outcome: "blocked", blockers: ["two skills disagree"] }, REAL, PRESENT),
    ).toEqual([]);
  });

  test("a result that echoes every value correctly is accepted, as before", () => {
    expect(
      validateResult(realResult({ package_sha256: REAL.package_sha256 }), REAL, PRESENT),
    ).toEqual([]);
  });

  test("other slips are tolerated: a mistyped digit, a nonce cut short, upper case, a placeholder", () => {
    const typo = `${REAL.package_sha256.slice(0, 20)}x${REAL.package_sha256.slice(21)}`;
    for (const package_sha256 of [
      typo.replace("x", "f"),
      REAL.package_sha256.toUpperCase(),
      REAL.package_sha256.slice(0, 60),
      "<the package digest>",
      12,
    ])
      expect(validateResult(realResult({ package_sha256 }), REAL, PRESENT)).toEqual([]);
    expect(validateResult(realResult({ nonce: REAL.nonce.slice(0, 29) }), REAL, PRESENT)).toEqual(
      [],
    );
    expect(validateResult(realResult({ round: "2", attempt: " 4" }), REAL, PRESENT)).toEqual([]);
  });

  test("a result bound to another package is refused", () => {
    const problems = validateResult(realResult({ package_sha256: OTHER_PACKAGE }), REAL, PRESENT);
    expect(problems.join()).toContain("package_sha256");
    expect(problems.join()).toContain("another package");
    // Cut short, it still names the other package and not this one.
    expect(
      validateResult(realResult({ package_sha256: OTHER_PACKAGE.slice(0, 59) }), REAL, PRESENT),
    ).not.toEqual([]);
  });

  test("a result from another run, a stale attempt or another round is refused", () => {
    expect(
      validateResult(realResult({ run_id: "20261203-draft-brief-0c1d2e3f" }), REAL, PRESENT).join(),
    ).toContain("run_id");
    expect(validateResult(realResult({ attempt: 3 }), REAL, PRESENT).join()).toContain("attempt");
    expect(validateResult(realResult({ round: 1 }), REAL, PRESENT).join()).toContain("round");
    expect(
      validateResult(
        realResult({ nonce: "0f1e2d3c4b5a69788796a5b4c3d2e1f0" }),
        REAL,
        PRESENT,
      ).join(),
    ).toContain("nonce");
  });

  test("a result of another kind of file, or naming a file that is not there, is refused", () => {
    expect(
      validateResult(realResult({ schema: "bungo-brief/v1" }), REAL, PRESENT).join(),
    ).toContain("schema");
    expect(
      validateResult(realResult({ artifacts: [{ path: "variants.json" }] }), REAL, PRESENT).join(),
    ).toContain("not in the candidate dir");
    expect(validateResult(realResult({ outcome: "finished" }), REAL, PRESENT).join()).toContain(
      "outcome",
    );
  });

  test("edit distance and the slip bound", () => {
    expect(editDistance(REAL_SLIP, REAL.package_sha256)).toBe(5);
    expect(editDistance(OTHER_PACKAGE, REAL.package_sha256, 8)).toBe(9);
    expect(checkEcho("x", "goal-a", "goal-b", "id", "another goal").problem).toContain("goal-b");
    expect(checkEcho("x", undefined, "goal-b", "id", "another goal")).toEqual({
      problem: null,
      note: null,
    });
  });
});
