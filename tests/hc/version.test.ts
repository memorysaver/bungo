import { describe, expect, test } from "vite-plus/test";
import {
  compareVersions,
  hcVersionWarning,
  MIN_HC_VERSION,
  parseVersion,
} from "../../src/hc/version.ts";

describe("hc version compare", () => {
  test("the minimum supported hc is 0.1.23", () => {
    expect(MIN_HC_VERSION).toBe("0.1.23");
  });

  test("parts compare as numbers, not as text", () => {
    expect(compareVersions("0.1.9", "0.1.23")).toBe(-1);
    expect(compareVersions("0.1.23", "0.1.9")).toBe(1);
    expect(compareVersions("0.2.0", "0.1.99")).toBe(1);
    expect(compareVersions("1.0.0", "0.9.9")).toBe(1);
    expect(compareVersions("0.1.21", "0.1.23")).toBe(-1);
    expect(compareVersions("0.1.23", "0.1.23")).toBe(0);
    expect(compareVersions("0.1.24", "0.1.23")).toBe(1);
  });

  test("a leading v and a suffix are read; a pre-release counts as its release", () => {
    expect(compareVersions("v0.1.23", "0.1.23")).toBe(0);
    expect(compareVersions("0.1.23-rc.1", "0.1.23")).toBe(0);
    expect(compareVersions("0.1.23+build.7", "0.1.22")).toBe(1);
    expect(compareVersions(" 0.1.23 ", "0.1.23")).toBe(0);
    expect(parseVersion("v1.2.3")).toEqual([1, 2, 3]);
  });

  test("a missing or unreadable version compares as nothing", () => {
    for (const bad of ["", "unknown", "fake", "0.1", "0.1.x", "1.2.3.4", "hc 0.1.23", "-1.0.0"]) {
      expect(parseVersion(bad)).toBeNull();
      expect(compareVersions(bad, MIN_HC_VERSION)).toBeNull();
    }
    expect(compareVersions("99999999999999999999.0.0", "0.1.23")).toBeNull();
  });

  test("only a readable version older than the minimum gets a warning, and it says how to update", () => {
    const warning = hcVersionWarning("0.1.21");
    expect(warning).toContain("hc 0.1.21 is older than 0.1.23");
    expect(warning).toContain("`hc update`");
    expect(warning).toContain("`hc --version`");
    expect(hcVersionWarning("0.1.9")).not.toBeNull();
    expect(hcVersionWarning("0.1.23")).toBeNull();
    expect(hcVersionWarning("v0.1.24")).toBeNull();
    expect(hcVersionWarning("0.2.0")).toBeNull();
    expect(hcVersionWarning("unknown")).toBeNull();
    expect(hcVersionWarning("")).toBeNull();
  });
});
