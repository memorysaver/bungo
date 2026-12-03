import { describe, expect, test } from "vite-plus/test";
import {
  type GoalRecord,
  goalFallbacks,
  latestGoal,
  type LedgerRecord,
} from "../../src/core/next.ts";

/** What an answer left out of `bungo goal` falls back to: this story's earlier answer, then the project's default. */

const DEFAULT = {
  audience: "default reader",
  desired_action: "default action",
  takeaway: "default takeaway",
};

const goal = (id: string, answers: GoalRecord["answers"], kind = "relayed"): GoalRecord =>
  ({
    type: "goal",
    id,
    stage: "copy",
    answers,
    source: {
      kind,
      channel: "relay",
      said_at: "chat",
      words_sha256: "x",
      recorded_by: "bungo-host",
    },
    recorded_at: "2026-12-03T00:00:00.000Z",
  }) as GoalRecord;

describe("goal fallbacks", () => {
  test("all three answered before: every fallback is this story's own", () => {
    const earlier = goal("g1", { audience: "A", desired_action: "B", takeaway: "C" });
    expect(goalFallbacks(earlier, DEFAULT)).toEqual({
      audience: { value: "A", from: "story" },
      desired_action: { value: "B", from: "story" },
      takeaway: { value: "C", from: "story" },
    });
  });

  test("no earlier goal: the project's default", () => {
    expect(goalFallbacks(null, DEFAULT)).toEqual({
      audience: { value: "default reader", from: "project-default" },
      desired_action: { value: "default action", from: "project-default" },
      takeaway: { value: "default takeaway", from: "project-default" },
    });
  });

  test("no earlier goal and no default: nothing to fall back to", () => {
    expect(goalFallbacks(null, null)).toEqual({});
  });

  test("the latest goal a person gave for the stage counts; one of another stage or not from a person does not", () => {
    const records = [
      goal("g1", { audience: "A", desired_action: "B", takeaway: "C" }),
      goal("g2", { audience: "A2", desired_action: "B2", takeaway: "C2" }),
      { ...goal("g3", { audience: "x", desired_action: "x", takeaway: "x" }), stage: "outline" },
      goal("g4", { audience: "r", desired_action: "r", takeaway: "r" }, "replay"),
    ] as unknown as LedgerRecord[];
    expect(latestGoal(records, "copy")?.id).toBe("g2");
    expect(latestGoal([], "copy")).toBeNull();
  });
});
