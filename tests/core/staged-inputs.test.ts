/**
 * The staged path's expected inputs, pinned against 0.10.0 (D-29): only the
 * outline of a story that has material or a goal is bound to anything new.
 * The digests below were computed by 0.10.0 (7497211) for the same stories.
 */
import { describe, expect, test } from "vite-plus/test";
import { digestJson } from "../../src/core/digest.ts";
import { STAGE_MODEL } from "../../src/core/model.ts";
import {
  BOUND_LATER,
  createEvaluator,
  type LedgerRecord,
  type RunSummary,
  type Story,
} from "../../src/core/next.ts";

const GOAL = {
  type: "goal",
  id: "g1",
  stage: "copy",
  answers: { audience: "a", desired_action: "b", takeaway: "c" },
  source: { kind: "human", channel: "tty", recorded_by: "bungo-host" },
  recorded_at: "2026-01-01T00:00:00Z",
} as unknown as LedgerRecord;
const MATERIAL = [
  {
    name: "notes.md",
    kind: "notes",
    sha256: "a".repeat(64),
    bytes: 1,
    path: "p",
    from: "f",
    added_at: "t",
  },
];
const BARE: Story = {
  schema: "bungo-story/v1",
  id: "s",
  status: "active",
  revision: 1,
  records: [],
};
const FULL: Story = { ...BARE, material: MATERIAL, records: [GOAL] };

/** `<story>:<stage>/<role>` → the inputs digest 0.10.0 computed. */
const V0_10_0: Record<string, string> = {
  "bare:topic/researcher": "bd228e978660e48eacf760443c30e1cd7e4f6762d867e8846c20d23d5c6f3437",
  "bare:topic/trend-checker": "9a2969a0cc7c5444e8b55babfaef4adeb1322c69ef073ea64a06b2725571eb5e",
  "bare:topic/reviewer": "6a859905c03ccd8717738343c957c2aaf19ad291cf579b35896eb0ca4419451c",
  "bare:outline/writer": "fa82836ac4b82cbe17f74b88080f20bf615434cd1360cd220bafe11c345f9761",
  "bare:outline/reviewer": "9447911fc7a67bb92b5dbfb1cd9d69a4bf806946c437b8ea2b516c01e0e10235",
  "bare:copy/researcher": "2048512205b1f8e71633dae45b2c8196e13621201023e31d7b531cc7308465d0",
  "bare:copy/writer": "16f88e256261fe20a2514c79c02b6e6d35ef6c9d603ae09049f852378e804ef9",
  "bare:copy/reviewer": "d79ddd4b090caebb600c191658708a4a460baf8e5d32592de33b60eca78392d3",
  "bare:copy/recommender": "fd0606640af60bcb1e9989fc6d11b0e327fd0f84e53d35b9ce81c2c92a5db8bf",
  "bare:script/writer": "dcd54842972b2503637a7f0c9048bd2d8a5b7702f17f377abeb55f15347fd3da",
  "bare:script/fact-checker": "bf6faa129b8d982c3fe61f59be9fe0cccf0933d6d4cd6b9e58aa2816da0c67f3",
  "bare:script/reviewer": "bf6faa129b8d982c3fe61f59be9fe0cccf0933d6d4cd6b9e58aa2816da0c67f3",
  "bare:social/writer": "27d4f3a7fa3f6c866d67a0ba918be5d267cc9ecbdeef3cd44be9ca2c1e0944c8",
  "bare:social/reviewer": "ef6d9e37938e0172af595a82259cbc26cc67d3af9af148497115f8d18ddf5c09",
  "full:topic/researcher": "bd228e978660e48eacf760443c30e1cd7e4f6762d867e8846c20d23d5c6f3437",
  "full:topic/trend-checker": "9a2969a0cc7c5444e8b55babfaef4adeb1322c69ef073ea64a06b2725571eb5e",
  "full:topic/reviewer": "6a859905c03ccd8717738343c957c2aaf19ad291cf579b35896eb0ca4419451c",
  "full:copy/researcher": "8db25e2705d164c7de188f8a5f11a6782f2af1c432b59eb62e3e74d83aae9686",
  "full:copy/writer": "8c127ec14c0148c1558acf3b896b04464f604ecc4c9c9e15ae10221394161c43",
  "full:copy/reviewer": "383b4fb49dfce3ede2f6fc88b0781e387226980ed94e0eb2370056d1ad50dd52",
  "full:copy/recommender": "f3f420df1f2f9b2c55ada8985dbc238ef7b0d85c94e7649299171ef4a9b4e68c",
  "full:script/writer": "4296f8786d6b9151d80194e0d840d765cd0a82d6f210bdc01701d9b5f7d09ff1",
  "full:script/fact-checker": "7bdab50a6cb7597502a068b360340bd13643c8dd293b49a2397251919f3445cd",
  "full:script/reviewer": "7bdab50a6cb7597502a068b360340bd13643c8dd293b49a2397251919f3445cd",
  "full:social/writer": "a040c0bc085f46366ba88da0e2c6e903e940c93e25e73a2b6a87af716877fbb1",
  "full:social/reviewer": "b64b6b9f09d25fa7c852741e424821b82266329c9c7ac642974f9335fad9bb98",
};

function digests(story: Story, name: string): Record<string, { sha: string; keys: string[] }> {
  const ev = createEvaluator({
    story,
    runs: [],
    compositionDigest: () => "c",
    addedGates: () => [],
  });
  const out: Record<string, { sha: string; keys: string[] }> = {};
  for (const stage of STAGE_MODEL)
    for (const role of stage.roles) {
      const { items, sha256 } = ev.expectedInputs(stage.id, role.id);
      out[`${name}:${stage.id}/${role.id}`] = { sha: sha256, keys: Object.keys(items).sort() };
    }
  return out;
}

describe("staged expected inputs against 0.10.0 (D-29)", () => {
  test("a story with no material and no goal keeps every digest it had", () => {
    const now = digests(BARE, "bare");
    for (const [key, { sha, keys }] of Object.entries(now)) {
      expect(sha, key).toBe(V0_10_0[key]);
      expect(keys, key).not.toContain("material");
      // The copy stage's gate has had its goal item since before 0.10.0.
      if (!key.startsWith("bare:copy/")) expect(keys, key).not.toContain("goal");
    }
    expect(now["bare:outline/writer"]?.keys).toEqual(["composition", "stage:topic"]);
  });

  test("with material and a goal, every stage but the outline keeps its digest; the outline is bound to both", () => {
    const now = digests(FULL, "full");
    for (const [key, { sha, keys }] of Object.entries(now)) {
      if (key.startsWith("full:outline/")) {
        expect(keys, key).toContain("material");
        expect(keys, key).toContain("goal");
        continue;
      }
      expect(sha, key).toBe(V0_10_0[key]);
      expect(keys, key).not.toContain("material");
    }
    expect(now["full:outline/writer"]?.keys).toEqual([
      "composition",
      "goal",
      "material",
      "stage:topic",
    ]);
  });
});

describe("outline work made by 0.10.0 goes stale and says why (D-29)", () => {
  const model = STAGE_MODEL.map((s) => (s.id === "topic" ? { ...s, off: true } : s));
  const base = { runs: [], compositionDigest: () => "c", addedGates: () => [], model };

  function heldRun(inputs: string): RunSummary {
    return {
      run_id: "r1",
      story: "s",
      stage: "outline",
      role: "writer",
      round: 1,
      attempt: 1,
      state: "held",
      inputs_sha256: inputs,
      tree_sha256: "t",
      created_at: "2026-01-01T00:00:00Z",
    };
  }

  test("a held outline with a 0.10.0 digest is not the candidate; next and adopt say it was made before the binding", () => {
    const ev = createEvaluator({ ...base, story: FULL });
    const { items, sha256 } = ev.expectedInputs("outline", "writer");
    const { goal: _goal, material: _material, ...old } = items;
    const legacy = digestJson(old);
    expect(legacy).not.toBe(sha256);
    const run = heldRun(legacy);
    const later = createEvaluator({ ...base, story: FULL, runs: [run] });
    expect(later.derive().step).toMatchObject({
      kind: "dispatch",
      stage: "outline",
      role: "writer",
      reason: "inputs_changed",
      note: BOUND_LATER,
    });
    expect(later.adoptionProblems(run).join("\n")).toContain(
      "made before bungo gave the outline the story's goal and material",
    );
  });

  test("a held outline made from other material says only that its inputs changed", () => {
    const run = heldRun("0".repeat(64));
    const ev = createEvaluator({ ...base, story: FULL, runs: [run] });
    const step = ev.derive().step;
    expect(step).toMatchObject({ kind: "dispatch", reason: "inputs_changed" });
    expect(step && "note" in step).toBe(false);
    expect(ev.adoptionProblems(run).join("\n")).toContain(
      "stale: the inputs this run was built from have changed",
    );
  });

  test("a held outline of a story without material or goal keeps its 0.10.0 digest; the goal is still asked for first", () => {
    const ev = createEvaluator({ ...base, story: BARE });
    const run = heldRun(ev.expectedInputs("outline", "writer").sha256);
    expect(run.inputs_sha256).toBe(V0_10_0["bare:outline/writer"]);
    const later = createEvaluator({ ...base, story: BARE, runs: [run] });
    expect(later.adoptionProblems(run).join("\n")).not.toContain("stale");
    expect(later.derive().step).toMatchObject({ kind: "human", stage: "copy", record: "goal" });
  });
});

describe("an outline 0.10.0 adopted is kept, and so is everything bound to it (D-29)", () => {
  const model = STAGE_MODEL.map((s) => (s.id === "topic" ? { ...s, off: true } : s));
  const base = { runs: [], compositionDigest: () => "c", addedGates: () => [], model };
  const PERSON = { kind: "human", channel: "tty", recorded_by: "bungo-host" };
  const at = "2026-01-01T00:00:00Z";

  /** A story whose outline 0.10.0 wrote, reviewed, adopted and had approved, and whose copy researcher was adopted after. */
  function upgraded(story: Story): { story: Story; legacy: string } {
    const first = createEvaluator({ ...base, story });
    const {
      goal: _goal,
      material: _material,
      ...old
    } = first.expectedInputs("outline", "writer").items;
    const legacy = digestJson(old);
    const records: LedgerRecord[] = [
      ...story.records,
      {
        type: "adoption",
        id: "a-outline",
        stage: "outline",
        role: "writer",
        run_id: "w",
        attempt_id: "w.r1.a1",
        tree_sha256: "t-outline",
        inputs_sha256: legacy,
        package_sha256: "p",
        evidence: "e",
        recorded_at: at,
      },
      {
        type: "review",
        id: "r-outline",
        stage: "outline",
        reviewer_role: "reviewer",
        reviewer_run_id: "rv",
        reviewer_attempt_id: "rv.r1.a1",
        verdict: "pass",
        targets: [{ role: "writer", attempt_id: "w.r1.a1", tree_sha256: "t-outline", run_id: "w" }],
        evidence: "e",
        recorded_at: at,
      },
    ] as LedgerRecord[];
    const reviewed = { ...story, records };
    const sealed = createEvaluator({ ...base, story: reviewed }).seal("outline");
    records.push({
      type: "approval",
      id: "ap-outline",
      stage: "outline",
      gate: "outline-approved",
      verbatim: "Yes, this outline.",
      bound_sha256: sealed,
      source: PERSON,
      recorded_at: at,
    } as LedgerRecord);
    const copy = createEvaluator({ ...base, story: { ...story, records } }).expectedInputs(
      "copy",
      "researcher",
    ).sha256;
    records.push({
      type: "adoption",
      id: "a-copy",
      stage: "copy",
      role: "researcher",
      run_id: "c",
      attempt_id: "c.r1.a1",
      tree_sha256: "t-copy",
      inputs_sha256: copy,
      package_sha256: "p",
      evidence: "e",
      recorded_at: at,
    } as LedgerRecord);
    return { story: { ...story, records }, legacy };
  }

  test("the outline stays adopted and approved, the copy adoption stays valid, and next goes on at copy", () => {
    const { story, legacy } = upgraded(FULL);
    const ev = createEvaluator({ ...base, story });
    expect(ev.expectedInputs("outline", "writer").sha256).not.toBe(legacy);
    expect(ev.validAdoption("outline", "writer")?.id).toBe("a-outline");
    expect(ev.validAdoption("copy", "researcher")?.id).toBe("a-copy");
    const out = ev.derive();
    expect(out.stage).toBe("copy");
    expect(out.stages.find((s) => s.stage === "outline")?.complete).toBe(true);
    expect(out.step).toMatchObject({ kind: "dispatch", stage: "copy", role: "writer" });
  });

  test("the cost: that outline is not bound to material added later, until it is written again", () => {
    const { story } = upgraded(FULL);
    const more = {
      ...story,
      material: [...MATERIAL, { ...MATERIAL[0], name: "late.md", sha256: "b".repeat(64) }],
    } as Story;
    const ev = createEvaluator({ ...base, story: more });
    expect(ev.validAdoption("outline", "writer")?.id).toBe("a-outline");
    expect(ev.derive().stage).toBe("copy");
  });

  test("a held, never adopted, 0.10.0 outline of a story with only a goal is still stale", () => {
    const goalOnly: Story = { ...BARE, records: [GOAL] };
    const ev = createEvaluator({ ...base, story: goalOnly });
    const { goal: _goal, ...old } = ev.expectedInputs("outline", "writer").items;
    const run: RunSummary = {
      run_id: "r1",
      story: "s",
      stage: "outline",
      role: "writer",
      round: 1,
      attempt: 1,
      state: "held",
      inputs_sha256: digestJson(old),
      tree_sha256: "t",
      created_at: at,
    };
    const later = createEvaluator({ ...base, story: goalOnly, runs: [run] });
    expect(later.candidateOf("outline", "writer")).toBeNull();
    expect(later.derive().step).toMatchObject({
      kind: "dispatch",
      stage: "outline",
      role: "writer",
      reason: "inputs_changed",
      note: BOUND_LATER,
    });
  });
});
