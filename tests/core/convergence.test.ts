import { describe, expect, test } from "vite-plus/test";
import { type LayerRules, proposeOnAccept } from "../../src/core/compose.ts";
import {
  auditFindingId,
  composedBy,
  conflictFlagId,
  conflictFlags,
  type ConvergenceOffer,
  offerLines,
  pendingConvergence,
  type PersonDirection,
  principleSections,
  validatePrinciplesAudit,
} from "../../src/core/convergence.ts";
import {
  droppedEdits,
  editOutcomes,
  editVerdictProblems,
  heldBackFindings,
  linkedGroups,
  type PrincipleEdit,
  type PrinciplesUpdate,
  repeatedEdits,
  type VoiceLogEntry,
} from "../../src/core/setup.ts";

const HUMAN = { kind: "human", channel: "tty", recorded_by: "bungo-host" } as const;

describe("principle sections: what the audit gives one verdict each", () => {
  const text = [
    "---",
    "name: demo",
    "---",
    "# Demo rules",
    "",
    "## Tone",
    "",
    "Talk like a friend.",
    "",
    "## Numbers",
    "Round them.",
  ].join("\n");

  test("front matter is left out, a heading with nothing under it joins the next, and ids follow the wording only", () => {
    const sections = principleSections("house/demo", [text]);
    expect(sections.map((s) => [s.heading, s.text])).toEqual([
      ["Tone", "# Demo rules\n\n## Tone\n\nTalk like a friend."],
      ["Numbers", "## Numbers\nRound them."],
    ]);
    const again = principleSections("house/demo", [text.replace("Round them.", "Round  them.")]);
    expect(again[1]?.id).toBe(sections[1]?.id);
    const changed = principleSections("house/demo", [text.replace("Round them.", "Keep them.")]);
    expect(changed[1]?.id).not.toBe(sections[1]?.id);
    expect(principleSections("house/demo", ["No heading at all."])).toEqual([
      expect.objectContaining({ heading: "", text: "No heading at all." }),
    ]);
  });

  test("the host checks one verdict per section and every quote where the verdict says it is", () => {
    const sections = principleSections("house/demo", [text]);
    const skills = [{ id: "house/demo", tree_sha256: "x", texts: [text] }];
    const ok = {
      verdicts: [
        {
          section_id: sections[0]?.id,
          verdict: "coherent",
          quote: "Talk like a friend.",
          note: "n",
        },
        {
          section_id: sections[1]?.id,
          verdict: "contradicts",
          quote: "Round them.",
          other_skill: "house/demo",
          other_quote: "Talk like a friend.",
          note: "n",
        },
      ],
    };
    expect(validatePrinciplesAudit(ok, { sections, skills })).toEqual([]);
    const bad = {
      verdicts: [
        { ...ok.verdicts[1], other_quote: "nowhere" },
        { ...ok.verdicts[1] },
        { section_id: "s-none", verdict: "coherent", quote: "x", note: "n" },
      ],
    };
    const problems = validatePrinciplesAudit(bad, { sections, skills }).join("\n");
    expect(problems).toContain("other_quote is not in");
    expect(problems).toContain("has a verdict already");
    expect(problems).toContain("is not a section of the scope input");
    expect(problems).toContain(`section ${sections[0]?.id} of "house/demo" has no verdict`);
  });

  test("a finding's identity follows the wording, and for a scope verdict the composing layers", () => {
    const base = { skill: "house/demo", section: "Round them.", verdict: "scope_too_wide" };
    expect(auditFindingId({ ...base, layers: ["shared"] })).not.toBe(
      auditFindingId({ ...base, layers: ["shared", "series/short"] }),
    );
    expect(auditFindingId({ ...base, section: "Round  them." })).toBe(auditFindingId(base));
    expect(conflictFlagId({ skill: "a", quote: "q" }, { change: "add", text: "new" })).not.toBe(
      conflictFlagId({ skill: "a", quote: "q" }, { change: "add", text: "newer" }),
    );
    // A linked edit that changes the passage is part of what the person decides on.
    const linked = (text: string) =>
      conflictFlagId(
        { skill: "a", quote: "q" },
        { change: "add", text: "new" },
        {
          skill: "a",
          change: "replace",
          find: "q",
          text,
        },
      );
    expect(linked("cut")).not.toBe(linked("drop"));
    expect(linked("cut")).not.toBe(
      conflictFlagId({ skill: "a", quote: "q" }, { change: "add", text: "new" }),
    );
  });
});

describe("where a skill is composed", () => {
  test("a layer's skills are its scope; a genre's are the genre's; routing is not read", () => {
    const found = composedBy(
      [
        {
          label: "shared",
          kind: "shared",
          doc: {
            skills: { principles: ["house/a"] },
            genres: { essay: { skills: { principles: ["house/a"] } } },
            routing: { writer: { kind: "x", model: "house/a", effort: "e" } },
          },
        },
        { label: "series/short", kind: "series", doc: { skills: { principles: ["house/a"] } } },
      ],
      "house/a",
    );
    expect(found).toEqual([
      { layer: "shared", scope: "project", at: "skills.principles" },
      { layer: "shared", scope: "genre", genre: "essay", at: "genres.essay.skills.principles" },
      { layer: "series/short", scope: "series", at: "skills.principles" },
    ]);
  });
});

describe("per-edit verdicts and linked edits", () => {
  const edit = (id: string, extra: Partial<PrincipleEdit> = {}): PrincipleEdit => ({
    id,
    skill: "house/a",
    change: "add",
    text: "t",
    because: ["r1"],
    note: "n",
    ...extra,
  });
  const edits = [
    edit("e1", { conflicts: [{ skill: "house/a", quote: "q", kind: "contradicts", edit: "e2" }] }),
    edit("e2", { change: "remove", find: "q" }),
    edit("e3"),
  ];

  test("linked edits form one group and share a failure", () => {
    expect(linkedGroups(edits)).toEqual([["e1", "e2"], ["e3"]]);
    const review = {
      verdict: "pass",
      edits: [
        { id: "e1", verdict: "pass" },
        { id: "e2", verdict: "fail" },
        { id: "e3", verdict: "pass" },
      ],
    };
    expect([...editOutcomes(edits, review)]).toEqual([
      ["e1", "fail"],
      ["e2", "fail"],
      ["e3", "pass"],
    ]);
    // A review from before per-edit verdicts: the overall verdict counts for each.
    expect([...editOutcomes(edits, { verdict: "pass" }).values()]).toEqual([
      "pass",
      "pass",
      "pass",
    ]);
  });

  test("an edit held back only because its linked edit failed says so; one that failed on its own keeps its findings", () => {
    const review = {
      verdict: "pass",
      edits: [
        { id: "e1", verdict: "pass" },
        { id: "e2", verdict: "fail" },
        { id: "e3", verdict: "pass" },
      ],
      findings: [{ target: "e2", problem: "goes beyond the words" }],
    };
    expect(heldBackFindings(edits, review)).toEqual([
      {
        target: "e1",
        problem:
          "held back with e2, which failed: they are linked by a declared conflict and are kept or dropped together",
      },
      { target: "e2", problem: "goes beyond the words" },
    ]);
  });

  test("one passage against one new text is one question, and a kind that changes it wins over a duplicate", () => {
    const twice = [
      edit("e1", {
        change: "replace",
        find: "q",
        text: "t2",
        conflicts: [
          { skill: "house/a", quote: "q", kind: "duplicates" },
          { skill: "house/a", quote: "q", kind: "narrows" },
        ],
      }),
    ];
    const flags = conflictFlags(twice, new Map([["e1", "pass"]]), {
      run_id: "r",
      review_run_id: "v",
      recorded_at: "",
    });
    expect(flags.map((f) => [f.kind, f.discuss])).toEqual([["narrows", true]]);
  });

  test("a review gives every edit one verdict, a finding for each it fails, and pass overall when any passes", () => {
    const ids = ["e1", "e2"];
    expect(
      editVerdictProblems(
        {
          verdict: "pass",
          edits: [
            { id: "e1", verdict: "pass" },
            { id: "e2", verdict: "fail" },
          ],
          findings: [{ target: "e2", problem: "p" }],
        },
        ids,
      ),
    ).toEqual([]);
    const problems = editVerdictProblems(
      {
        verdict: "fail",
        edits: [
          { id: "e1", verdict: "pass" },
          { id: "e9", verdict: "pass" },
        ],
        findings: [],
      },
      ids,
    ).join("\n");
    expect(problems).toContain("must name an edit of the proposal");
    expect(problems).toContain('edit "e2" has no verdict');
    expect(problems).toContain("pass when at least one edit passes");
  });
});

describe("what is pending, and how it is offered", () => {
  const reaction: VoiceLogEntry = {
    id: "r1",
    kind: "reaction",
    direction: "plainer",
    words: "too stiff",
    origin: { run_id: "x" },
    confirmation: "y",
    source: HUMAN,
    recorded_at: "2026-01-01T00:00:00Z",
  };
  const dir = (ref: string, houseRule = false): PersonDirection => ({
    ref,
    story: "s",
    name: ref,
    sha256: "d",
    words: "w",
    source: HUMAN,
    added_at: "2026-01-01T00:00:00Z",
    house_rule: houseRule,
  });

  test("reactions, the person's directions and decisions on findings are pending until an update answers them", () => {
    const pending = pendingConvergence({
      voiceLog: [reaction],
      updates: [
        {
          id: "u",
          run_id: "r",
          review_run_id: "v",
          edits: [],
          entries: ["direction/s/a"],
          source: HUMAN,
          recorded_at: "2026-01-02T00:00:00Z",
        },
      ],
      directions: [dir("direction/s/a"), dir("direction/s/b", true)],
      auditDecisions: [],
      acceptances: [],
    });
    expect(pending).toEqual({
      reactions: ["r1"],
      points: [],
      directions: ["direction/s/b"],
      audit_decisions: [],
      acceptances: [],
      house_rule: ["direction/s/b"],
      total: 2,
    });
  });

  test("a house-rule mark added after an update answered the direction makes it pending again; an earlier mark does not", () => {
    const update = {
      id: "u",
      run_id: "r",
      review_run_id: "v",
      edits: [],
      entries: ["direction/s/a"],
      source: HUMAN,
      recorded_at: "2026-01-02T00:00:00Z",
    };
    const marked = (at: string): PersonDirection => ({
      ...dir("direction/s/a", true),
      house_rule_marked_at: at,
    });
    const after = pendingConvergence({
      voiceLog: [],
      updates: [update],
      directions: [marked("2026-01-03T00:00:00Z")],
      auditDecisions: [],
      acceptances: [],
    });
    expect(after.directions).toEqual(["direction/s/a"]);
    expect(after.house_rule).toEqual(["direction/s/a"]);
    const before = pendingConvergence({
      voiceLog: [],
      updates: [update],
      directions: [marked("2026-01-01T12:00:00Z")],
      auditDecisions: [],
      acceptances: [],
    });
    expect(before.total).toBe(0);
    // A later update that answers it again settles the mark too.
    const again = pendingConvergence({
      voiceLog: [],
      updates: [update, { ...update, id: "u2", recorded_at: "2026-01-04T00:00:00Z" }],
      directions: [marked("2026-01-03T00:00:00Z")],
      auditDecisions: [],
      acceptances: [],
    });
    expect(again.total).toBe(0);
  });

  test("a reviewed proposal is offered between pieces, or inside one only when it was made from this story's house-rule direction", () => {
    const offer = (
      between: boolean | null,
      houseRule: string[],
      given = houseRule,
    ): ConvergenceOffer => ({
      pending: {
        reactions: ["r1"],
        points: [],
        directions: houseRule,
        audit_decisions: [],
        acceptances: [],
        house_rule: houseRule,
        total: 1 + houseRule.length,
      },
      stage: { kind: "ready" },
      unproposed: 0,
      on_accept: false,
      between_pieces: between,
      house_rule: {
        in_proposal: given,
        not_in_proposal: houseRule.filter((r) => !given.includes(r)),
      },
      basis_questions: [],
      audit_findings: [],
    });
    expect(offerLines(offer(false, [])).join("\n")).toContain("It is offered between pieces");
    expect(offerLines(offer(true, [])).join("\n")).toContain("waits for the person");
    expect(offerLines(offer(null, [])).join("\n")).toContain("waits for the person");
    const marked = offerLines(offer(false, ["direction/s/b"])).join("\n");
    expect(marked).toContain("waits for the person");
    expect(marked).toContain("Conflicts with principles on record are checked first");
    // A marked direction the drafted proposal was not given lifts nothing.
    const notGiven = offerLines(offer(false, ["direction/s/b"], [])).join("\n");
    expect(notGiven).toContain("It is offered between pieces");
    expect(notGiven).not.toContain("Conflicts with principles on record are checked first");
    expect(notGiven).toContain("A new proposal takes it: bungo setup assist principles");
    expect(
      offerLines({
        pending: {
          reactions: [],
          points: [],
          directions: [],
          audit_decisions: [],
          acceptances: [],
          house_rule: [],
          total: 0,
        },
        stage: { kind: "none" },
        unproposed: 0,
        on_accept: false,
        between_pieces: false,
        house_rule: { in_proposal: [], not_in_proposal: [] },
        basis_questions: [],
        audit_findings: [],
      }),
    ).toEqual([]);
  });
});

describe("what the person dropped is not put to them again (D-107)", () => {
  const edit = (id: string, extra: Partial<PrincipleEdit> = {}): PrincipleEdit => ({
    id,
    skill: "house/principles",
    change: "add",
    text: "Open on a scene.",
    because: ["r1"],
    conflicts: [],
    scope: "project",
    note: "n",
    ...extra,
  });
  const update = (at: string, ...edits: PrinciplesUpdate["edits"][number][]): PrinciplesUpdate => ({
    id: at,
    run_id: at,
    review_run_id: at,
    edits,
    entries: [],
    source: HUMAN,
    recorded_at: at,
  });
  const answered = (confirmed: boolean, extra: Partial<PrincipleEdit> = {}) => ({
    ...edit("x", extra),
    answer: confirmed ? "yes" : "no",
    confirmed,
    applied: confirmed,
  });
  const words = (ref: string): string | undefined =>
    ({ r1: "Shorter, please.", r2: "From now on, open on a scene." })[ref];

  test("the latest answer to an edit is the one that counts", () => {
    const no = droppedEdits([update("1", answered(false))]);
    expect(no).toMatchObject([{ text: "Open on a scene.", reply: "no", dropped_at: "1" }]);
    expect(droppedEdits([update("1", answered(false)), update("2", answered(true))])).toEqual([]);
    expect(droppedEdits([update("1", answered(true)), update("2", answered(false))])).toHaveLength(
      1,
    );
    // Reworded and kept: the wording they were shown was answered too.
    const reworded = {
      ...answered(true, { text: "Start in a scene." }),
      proposed_text: "Open on a scene.",
    };
    expect(droppedEdits([update("1", answered(false)), update("2", reworded)])).toEqual([]);
  });

  test("the same edit is a repeat unless words of theirs, looked up, ask for it now", () => {
    const dropped = droppedEdits([update("1", answered(false))]);
    const repeats = (...edits: PrincipleEdit[]) => [...repeatedEdits(edits, dropped, words)];
    expect(repeats(edit("e1", { text: "Open  on a\nscene." }))).toEqual(["e1"]);
    expect(repeats(edit("e1", { text: "Open on a rule." }))).toEqual([]);
    const asked = "open on a scene";
    expect(repeats(edit("e1", { because: ["r2"], asked_again: asked }))).toEqual([]);
    expect(repeats(edit("e1", { because: ["r1"], asked_again: asked }))).toEqual(["e1"]);
    // Linked edits are answered together: a new one brings the other along.
    const linked = edit("e2", {
      text: "Something new.",
      conflicts: [{ skill: "house/principles", quote: "q", kind: "narrows", edit: "e1" }],
    });
    expect(repeats(edit("e1"), linked)).toEqual([]);
  });

  test("a project switches the proposal at acceptance off by itself, or with the offer", () => {
    const layer = (compounding: object) =>
      ({ schema: "bungo-layer/v1", layer: "shared", id: "shared", compounding }) as LayerRules;
    expect(proposeOnAccept([])).toBe(true);
    expect(proposeOnAccept([layer({ propose_on_accept: false })])).toBe(false);
    expect(proposeOnAccept([layer({ offer_on_iterate: false })])).toBe(false);
    expect(proposeOnAccept([layer({ offer_on_iterate: false, propose_on_accept: true })])).toBe(
      true,
    );
  });

  test("words a proposal already read and found nothing in are not offered again; new ones are", () => {
    const offer = (unproposed: number, between: boolean, onAccept: boolean) =>
      offerLines({
        pending: {
          reactions: ["r1"],
          points: [],
          directions: [],
          audit_decisions: [],
          acceptances: ["acceptance/s/a"],
          house_rule: [],
          total: 2,
        },
        stage: { kind: "nothing_proposed" },
        unproposed,
        on_accept: onAccept,
        between_pieces: between,
        house_rule: { in_proposal: [], not_in_proposal: [] },
        basis_questions: [],
        audit_findings: [],
      }).join("\n");
    expect(offer(0, true, true)).toBe("");
    expect(offer(1, true, true)).toContain("1 reaction, 1 thing said on accepting a piece");
    expect(offer(1, true, true)).toContain("Next for it: bungo setup converge");
    expect(offer(1, false, true)).toContain("by itself when the person accepts the piece");
    expect(offer(1, false, false)).toContain("Next for it: bungo setup converge");
  });
});
