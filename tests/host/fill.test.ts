import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import { quotedInMaterial } from "../../src/core/feedback.ts";
import {
  cmdDraft,
  cmdFeel,
  cmdRound,
  cmdStory,
  type CommandResult,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { listDraftRuns } from "../../src/host/runs.ts";
import {
  draftAgent,
  type DraftScript,
  editLayer,
  editShared,
  type FakeGap,
  fetchAll,
  FETCHED_URL,
  fetchedLine,
  makeWorld,
  packetOf,
  promptOf,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
  world.human.asked.length = 0;
  world.human.said.length = 0;
});
afterEach(() => world.cleanup());

async function code(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

const draft = (dryRun = false): Promise<CommandResult> =>
  cmdDraft(world.deps, world.root, QUICK, { dryRun });
const all = (result: CommandResult): string => result.text.join("\n");
const shown = (): string => world.progress.join("\n");
const runsOf = () => listDraftRuns(openProject(world.root), QUICK);
const runOf = (step: string, round = 1) =>
  runsOf().findLast((r) => r.step === step && r.round === round);
const stepsRun = (round = 1): string[] =>
  runsOf()
    .filter((r) => r.round === round)
    .map((r) => `${r.step}:a${r.attempt}:${r.state}`);

/** Switch the fill module on for the sample's quick story, with the caps a project has to set. */
function fillOn(
  caps: { max_attempts: number; max_gaps: number } = { max_attempts: 2, max_gaps: 3 },
) {
  editLayer(world, "story/quick-story.json", (layer) => {
    layer["modules"] = { ...(layer["modules"] as Record<string, boolean>), fill: true };
  });
  editShared(world, (layer) => {
    layer["fill"] = caps;
  });
}

const NOTES = "quick-story-notes.md";
const FETCHED = "fetched-r1.md";
/** In the sample's notes, word for word. */
const IN_NOTES = "starting is the expensive part, and the line makes starting cheap.";
/** One thing the notes explain, and two they only name. */
const CLAIMS = [
  {
    id: "c1",
    claim: "Starting is what costs, not the work",
    who: null,
    status: "explained",
    material: NOTES,
    quote: IN_NOTES,
    looked_in: [NOTES],
  },
  {
    id: "c2",
    claim: "Shutdown ritual",
    who: "a productivity author",
    status: "gap",
    missing: "The notes never say what the ritual is or show anyone doing it.",
    get: "The post where the ritual is described, with its example.",
    looked_in: [NOTES],
  },
  {
    id: "c3",
    claim: "Whether the piece should call it a ritual at all",
    who: null,
    status: "gap",
    missing: "The notes use the word once and never decide on it.",
    get: "A decision from whoever owns the piece.",
    looked_in: [NOTES],
  },
];

/** A fetch that fills `c2` from a saved page and says `c3` is not something a source holds. */
function fetchOne(gaps: FakeGap[]): { doc: unknown; files: Record<string, string> } {
  const filled = fetchAll(gaps.filter((gap) => gap.id === "c2"));
  const doc = filled.doc as { gaps: unknown[] };
  doc.gaps.push(
    ...gaps
      .filter((gap) => gap.id !== "c2")
      .map((gap) => ({
        id: gap.id,
        status: "unfilled",
        why: "editorial",
        note: "Which word the piece uses is the owner's call; no source decides it.",
      })),
  );
  return filled;
}

type Checked = { id: string; status: string; why?: string; material?: string; quote?: string };

describe("the fill step: bungo sends an agent to the original sources for what the brief found only named", () => {
  test("gaps, then a fetch, then the passages attached as material, then a re-check that marks the gap explained: no one is asked anything", async () => {
    fillOn();
    const script = draftAgent(world, { played: [], claims: CLAIMS, fetch: fetchOne });
    const result = await draft();
    expect(result.exit).toBe(0);
    expect(script.played).toEqual(["brief", "fill", "recheck", "write", "review"]);
    expect(world.human.asked).toEqual([]);

    // The fetch is the researcher's role on the project's own route, started
    // without permission prompts and with network access.
    const fill = runOf("fill");
    expect(fill?.role).toBe("researcher");
    expect(fill?.argv.slice(0, 2)).toEqual(["codex", "--no-daemon"]);
    expect(fill?.argv).toContain("example-research-model");
    expect(fill?.argv).toEqual(expect.arrayContaining(["-s", "workspace-write", "-a", "never"]));
    expect(fill?.argv).toContain("--search");
    // It is given the gaps as the host holds them, and the material the round started from.
    const fillPacket = packetOf(world, fill?.run_id as string) as {
      draft: { fill: { gaps: FakeGap[] }; material: { input: string }[] };
      inputs: { name: string }[];
    };
    expect(fillPacket.draft.fill.gaps.map((g) => g.id)).toEqual(["c2", "c3"]);
    expect(fillPacket.draft.fill.gaps[0]?.get).toBe(
      "The post where the ritual is described, with its example.",
    );
    expect(fillPacket.inputs.map((i) => i.name)).toEqual(
      expect.arrayContaining(["goal", "gaps", `material/${NOTES}`]),
    );
    const fillPrompt = promptOf(world, fill?.run_id as string);
    expect(fillPrompt).toContain("(step `fill`)");
    expect(fillPrompt).toContain("## The gaps to fetch for");
    expect(fillPrompt).toContain("- `c2` a productivity author: Shutdown ritual");
    expect(fillPrompt).toContain("You have network access and a shell.");
    expect(fillPrompt).toContain("`source-1.txt`");
    expect(fillPrompt).toContain("Never invent, complete, translate or tidy a passage.");
    expect(fillPrompt).toContain("- `editorial`: a decision about the piece");
    expect(fillPrompt).toContain('{"sources":[{"id":"s1"');
    expect(fillPrompt).not.toContain("bungo-fill/v1");

    // What held is attached to the story as material of its own kind, with where it comes from.
    const story = readStoryOf(world, QUICK);
    const attached = (story.material ?? []).filter((m) => m["kind"] === "fetched");
    expect(attached).toHaveLength(1);
    expect(attached[0]).toMatchObject({
      name: FETCHED,
      kind: "fetched",
      fetched: {
        round: 1,
        run_id: fill?.run_id,
        tree_sha256: fill?.tree_sha256,
        gaps: ["c2"],
        sources: [{ url: FETCHED_URL, title: "The original post", retrieved_at: "2026-01-01" }],
      },
    });
    const file = fs.readFileSync(path.join(world.root, attached[0]?.["path"] as string), "utf8");
    expect(file).toContain("## c2: a productivity author: Shutdown ritual");
    expect(file).toContain(`- Address: ${FETCHED_URL}`);
    expect(file).toContain("- Where: second paragraph");
    expect(file).toContain("- Fetched: 2026-01-01");
    expect(file).toContain("- Saved copy: source-1.txt (sha256 ");
    expect(file).toContain(`> ${fetchedLine("c2")}`);
    // A later step can cite the passage, and the host finds it in its own copy.
    expect(quotedInMaterial(file, fetchedLine("c2"))).toBe(true);
    expect(file).not.toContain("c3");

    // The re-check is another role's, in its own run, over the old material and the fetched file.
    const recheck = runOf("recheck");
    expect(recheck?.role).toBe("reviewer");
    expect(recheck?.argv[0]).toBe("claude");
    expect(recheck?.recheck_ids).toEqual(["c2"]);
    const recheckPacket = packetOf(world, recheck?.run_id as string) as {
      draft: { material: { input: string; kind: string }[]; recheck: { material: string } };
      inputs: { name: string }[];
    };
    expect(recheckPacket.draft.material).toEqual([
      { input: `material/${NOTES}`, kind: "notes" },
      { input: `material/${FETCHED}`, kind: "fetched" },
    ]);
    expect(recheckPacket.draft.recheck.material).toBe(`material/${FETCHED}`);
    // It is handed the host's check of the fetch, not the fetching agent's own file.
    expect(recheckPacket.inputs.map((i) => i.name)).toEqual(
      expect.arrayContaining(["brief", "fill", `material/${FETCHED}`]),
    );
    expect(recheckPacket.inputs.some((i) => i.name.startsWith("fill/"))).toBe(false);
    const recheckPrompt = promptOf(world, recheck?.run_id as string);
    expect(recheckPrompt).toContain("## The gaps to check again");
    expect(recheckPrompt).toContain(
      "That a passage was fetched does not make the claim explained.",
    );
    expect(recheckPrompt).toContain(
      "Material of the kind `fetched` was not attached by the person.",
    );

    // The writer gets the check as it stands after the fetch: c2 explained from the fetched file, c3 still a gap.
    const writer = packetOf(world, runOf("write")?.run_id as string) as {
      draft: {
        brief: { claims: Checked[] };
        fetched: { material: string; filled: string[]; unfilled: { id: string; why: string }[] };
        material: { input: string; kind: string }[];
      };
    };
    expect(writer.draft.brief.claims.map((c) => `${c.id}:${c.status}`)).toEqual([
      "c1:explained",
      "c2:explained",
      "c3:gap",
    ]);
    expect(writer.draft.brief.claims[1]).toMatchObject({
      material: FETCHED,
      quote: fetchedLine("c2"),
    });
    expect(writer.draft.fetched).toEqual({
      input: "fill",
      material: `material/${FETCHED}`,
      filled: ["c2"],
      unfilled: [{ id: "c3", why: "editorial" }],
    });
    expect(writer.draft.material.map((m) => m.kind)).toEqual(["notes", "fetched"]);
    const writerPrompt = promptOf(world, runOf("write")?.run_id as string);
    expect(writerPrompt).toContain("## Fetched in this round");
    expect(writerPrompt).toContain("What is still a gap, leave out.");
    expect(writerPrompt).toContain("(explain-or-leave-out)");

    // What was fetched is on screen before the writer starts, and again in the round.
    const lines = world.progress;
    const fetchedAt = lines.findIndex((line) => line.startsWith("── Fetched for the gaps"));
    const recheckedAt = lines.findIndex((line) =>
      line.startsWith("── Material check, after the fetch"),
    );
    const writing = lines.findIndex((line) => line.includes("write: starting"));
    expect(fetchedAt).toBeGreaterThan(-1);
    expect(recheckedAt).toBeGreaterThan(fetchedAt);
    expect(writing).toBeGreaterThan(recheckedAt);
    expect(shown()).toContain(
      "bungo now sends an agent to the original sources for 2 of these. Nothing waits for you",
    );
    for (const text of [shown(), all(result)]) {
      expect(text).toContain("Filled: 1 of 2 gap(s)");
      expect(text).toContain("  ✓ c2 a productivity author: Shutdown ritual");
      expect(text).toContain("      source: The original post");
      expect(text).toContain(`      address: ${FETCHED_URL}`);
      expect(text).toContain("      where: second paragraph  ·  fetched 2026-01-01");
      expect(text).toContain(`      "${fetchedLine("c2")}"`);
      expect(text).toContain("Not filled: 1 of 2 gap(s)");
      expect(text).toContain("  ✗ c3 Whether the piece should call it a ritual at all");
      expect(text).toContain(
        "      a decision about the piece, not something a source holds: Which word the piece uses is the owner's call; no source decides it.",
      );
      expect(text).toContain(`Attached to the story as material: ${FETCHED} (kind fetched)`);
      expect(text).toContain("GAPS, named but not explained: 1 of 3");
      expect(text).toContain("Explained in the material: 2");
      expect(text).toContain(`      ${FETCHED}: "${fetchedLine("c2")}"`);
    }
    const text = all(result);
    expect(text.indexOf("── Fetched for the gaps")).toBeLessThan(text.indexOf("── Variant v1"));
    expect(text).toContain("1 gap(s) got passages from the original sources this round");

    // In --json and on the ledger.
    const data = result.data as {
      gaps: { id: string }[];
      fill: {
        state: string;
        recheck: string;
        attempts: number;
        gaps: { id: string; status: string }[];
      };
      assembly: { fill: unknown; modules: Record<string, boolean> };
    };
    expect(data.gaps.map((g) => g.id)).toEqual(["c3"]);
    expect(data.fill).toMatchObject({
      state: "fetched",
      recheck: "done",
      attempts: 1,
      caps: { max_attempts: 2, max_gaps: 3 },
      material: { name: FETCHED },
    });
    expect(data.fill.gaps.map((g) => `${g.id}:${g.status}`)).toEqual(["c2:filled", "c3:unfilled"]);
    expect(data.assembly.fill).toEqual({ max_attempts: 2, max_gaps: 3, from: "shared:shared" });
    expect(data.assembly.modules["fill"]).toBe(true);
    const record = story.records.at(-1) as {
      type: string;
      runs: { step: string; evidence: string }[];
      fill: { run_id: string };
      material_check: Checked[];
    };
    expect(record.type).toBe("draft");
    expect(record.runs.map((r) => r.step)).toEqual(["brief", "fill", "recheck", "write", "review"]);
    expect(record.fill.run_id).toBe(fill?.run_id);
    expect(record.material_check[1]).toMatchObject({ id: "c2", status: "explained" });
    // The copy of the source the agent saved is kept with the run's evidence.
    const evidence = record.runs.find((r) => r.step === "fill")?.evidence as string;
    expect(fs.existsSync(path.join(world.root, evidence, "candidate", "source-1.txt"))).toBe(true);
  });

  test("a gap that cannot be filled comes back as unfilled, with the reason; nothing is attached and nothing is checked again", async () => {
    fillOn();
    const script = draftAgent(world, {
      played: [],
      claims: CLAIMS,
      fetch: (gaps) => ({
        doc: {
          schema: "bungo-fill/v1",
          sources: [],
          gaps: gaps.map((gap, i) => ({
            id: gap.id,
            status: "unfilled",
            why: i === 0 ? "no_transcript" : "editorial",
            note: i === 0 ? "The talk has no captions and no transcript." : "The owner decides.",
          })),
        },
      }),
    });
    const result = await draft();
    expect(script.played).toEqual(["brief", "fill", "write", "review"]);
    expect((readStoryOf(world, QUICK).material ?? []).some((m) => m["kind"] === "fetched")).toBe(
      false,
    );
    const text = all(result);
    expect(text).toContain("Not filled: 2 of 2 gap(s)");
    expect(text).toContain(
      "      a recording with no transcript: The talk has no captions and no transcript.",
    );
    expect(text).toContain("GAPS, named but not explained: 2 of 3");
    // Under the gap itself, what the fetch came to.
    expect(text).toContain(
      "      fetch: a recording with no transcript: The talk has no captions and no transcript.",
    );
    expect(text).toContain(
      "These are still gaps after the fetch, and the writer is told to leave them out.",
    );
    expect(text).not.toContain("Attached to the story as material");
    const data = result.data as { fill: { state: string; recheck: string }; gaps: unknown[] };
    expect(data.fill).toMatchObject({ state: "fetched", recheck: "nothing_to_check" });
    expect(data.gaps).toHaveLength(2);
    // The writer is told nothing held, and still has the rule to leave the gaps out.
    const writer = packetOf(world, runOf("write")?.run_id as string) as {
      draft: { fetched: { material: string | null; filled: string[] } };
    };
    expect(writer.draft.fetched).toMatchObject({ material: null, filled: [] });
  });

  test("an invented passage is rejected: words that are not in the saved copy of the source fill nothing", async () => {
    fillOn();
    draftAgent(world, {
      played: [],
      claims: CLAIMS,
      fetch: (gaps) => {
        const made = fetchAll(gaps);
        const doc = made.doc as { gaps: { id: string; passages: { quote: string }[] }[] };
        // For c3 the agent "quotes" something the page it saved does not say.
        for (const gap of doc.gaps)
          if (gap.id === "c3")
            gap.passages = [
              { ...gap.passages[0], quote: "The author calls it a ritual in every chapter." },
            ] as typeof gap.passages;
        return made;
      },
    });
    const result = await draft();
    const data = result.data as {
      fill: { gaps: { id: string; status: string; why?: string; rejected: { why: string }[] }[] };
      gaps: { id: string }[];
    };
    expect(data.fill.gaps.map((g) => `${g.id}:${g.status}:${g.why ?? ""}`)).toEqual([
      "c2:filled:",
      "c3:unfilled:rejected",
    ]);
    expect(data.fill.gaps[1]?.rejected).toEqual([
      expect.objectContaining({ why: "quote_not_in_saved_copy", url: FETCHED_URL }),
    ]);
    const text = all(result);
    expect(text).toContain("Rejected by bungo: 1 passage(s)");
    expect(text).toContain('  ✗ c3: "The author calls it a ritual in every chapter."');
    expect(text).toContain("the words are not in the copy of the source the agent saved");
    expect(text).toContain("      fetch: every passage handed in for it was rejected");
    // The invented words are not in the material file, and the re-check is not asked about that gap.
    const story = readStoryOf(world, QUICK);
    const attached = (story.material ?? []).find((m) => m["kind"] === "fetched");
    const file = fs.readFileSync(path.join(world.root, attached?.["path"] as string), "utf8");
    expect(file).not.toContain("every chapter");
    expect(runOf("recheck")?.recheck_ids).toEqual(["c2"]);
    expect(data.gaps.map((g) => g.id)).toEqual(["c3"]);
  });

  test("a passage with no source address is rejected with the whole attempt; the next attempt is told why, and the cap on attempts ends it", async () => {
    fillOn({ max_attempts: 2, max_gaps: 3 });
    const unsourced = (gaps: FakeGap[]) => {
      const made = fetchAll(gaps);
      (made.doc as { sources: Record<string, unknown>[] }).sources[0]!["url"] = "";
      return made;
    };
    const script = draftAgent(world, { played: [], claims: CLAIMS, fetch: unsourced });
    const result = await draft();
    // Two attempts, both rejected, and then the round goes on: nobody is asked, nothing is fetched.
    expect(script.played).toEqual(["brief", "fill", "fill", "write", "review"]);
    expect(stepsRun().filter((s) => s.startsWith("fill"))).toEqual([
      "fill:a1:invalid",
      "fill:a2:invalid",
    ]);
    expect(shown()).toContain("sources[0] needs url: the http(s) address of the original source");
    expect(shown()).toContain(
      "fill: 2 attempt(s) handed in nothing usable, which is all the project allows (fill.max_attempts = 2, shared:shared); the round goes on without it",
    );
    const second = promptOf(world, runOf("fill")?.run_id as string);
    expect(second).toContain("## An earlier attempt was rejected");
    expect(second).toContain(
      "- attempt 1: sources[0] needs url: the http(s) address of the original source",
    );
    const data = result.data as {
      fill: { state: string; attempts: number; gaps: { status: string; why: string }[] };
      gaps: unknown[];
    };
    expect(data.fill).toMatchObject({ state: "nothing_usable", attempts: 2 });
    expect(data.fill.gaps.every((g) => g.status === "unfilled" && g.why === "no_result")).toBe(
      true,
    );
    expect(data.gaps).toHaveLength(2);
    expect(all(result)).toContain(
      "No fetch handed in a result the host could use in 2 attempt(s), which is all the project allows (fill.max_attempts = 2).",
    );
    expect((readStoryOf(world, QUICK).material ?? []).some((m) => m["kind"] === "fetched")).toBe(
      false,
    );
    const record = readStoryOf(world, QUICK).records.at(-1) as { runs: { step: string }[] };
    expect(record.runs.map((r) => r.step)).toEqual(["brief", "write", "review"]);
  });

  test("a gap marked filled with no passage is not a result, and a second attempt that is well-formed is used", async () => {
    fillOn();
    const script = draftAgent(world, {
      played: [],
      claims: CLAIMS,
      fetch: (gaps, attempt) =>
        attempt === 1
          ? {
              doc: {
                schema: "bungo-fill/v1",
                sources: [],
                gaps: gaps.map((gap) => ({ id: gap.id, status: "filled", passages: [] })),
              },
            }
          : fetchOne(gaps),
    });
    const result = await draft();
    expect(script.played).toEqual(["brief", "fill", "fill", "recheck", "write", "review"]);
    expect(shown()).toContain("is marked filled and carries no passage");
    expect((result.data as { fill: { attempts: number; state: string } }).fill).toMatchObject({
      state: "fetched",
      attempts: 2,
    });
  });

  test("one fetch is given no more gaps than the project allows; the rest stay gaps and are reported as not attempted", async () => {
    fillOn({ max_attempts: 1, max_gaps: 1 });
    draftAgent(world, { played: [], claims: CLAIMS });
    const result = await draft();
    const fillPacket = packetOf(world, runOf("fill")?.run_id as string) as {
      draft: { fill: { gaps: FakeGap[] } };
    };
    expect(fillPacket.draft.fill.gaps.map((g) => g.id)).toEqual(["c2"]);
    expect(shown()).toContain(
      "fill: sending an agent to the original sources for 1 gap(s); 1 more are past what one fetch is given (fill.max_gaps = 1) and stay gaps",
    );
    const data = result.data as { fill: { gaps: { id: string; status: string; why?: string }[] } };
    expect(data.fill.gaps.map((g) => `${g.id}:${g.status}:${g.why ?? ""}`)).toEqual([
      "c2:filled:",
      "c3:unfilled:not_attempted",
    ]);
    expect(all(result)).toContain(
      "      fetch: not attempted: past the 1 gap(s) one fetch is given (fill.max_gaps)",
    );
  });

  test("a fetched passage does not make a claim explained: the re-check says, and the host looks its quote up", async () => {
    fillOn();
    draftAgent(world, {
      played: [],
      claims: CLAIMS,
      recheck: (asked) => [
        // c2: the reviewer cites words the fetched file does not hold.
        {
          id: "c2",
          status: "explained",
          material: asked.material,
          quote: "The ritual takes exactly nine minutes every evening.",
        },
        { id: "c3", status: "gap", missing: "The passage repeats the word and never says why." },
      ],
    });
    const result = await draft();
    const data = result.data as { material_check: Checked[]; fill: { recheck: string } };
    expect(data.fill.recheck).toBe("done");
    expect(data.material_check.map((c) => `${c.id}:${c.status}:${c.why ?? ""}`)).toEqual([
      "c1:explained:",
      "c2:gap:quote_not_found",
      "c3:gap:brief",
    ]);
    const text = all(result);
    expect(text).toContain(
      `      missing: the passage cited for it is not in ${FETCHED}: "The ritual takes exactly nine minutes every evening."`,
    );
    expect(text).toContain("      missing: The passage repeats the word and never says why.");
    expect(text).toContain(
      "      fetch: 1 passage(s) were fetched, and the re-check found they still do not explain it",
    );
    expect(text).toContain(`      looked in: ${NOTES}, ${FETCHED}`);
  });

  test("a re-check that does not come back within the cap leaves the gaps as gaps; what was fetched stays attached", async () => {
    fillOn({ max_attempts: 1, max_gaps: 3 });
    const script = draftAgent(world, {
      played: [],
      claims: CLAIMS,
      recheck: () => [{ id: "c9", status: "explained", material: "nowhere.md", quote: "x" }],
    });
    const result = await draft();
    expect(script.played).toEqual(["brief", "fill", "recheck", "write", "review"]);
    expect(shown()).toContain('"c9" is not one of the gaps to re-check');
    const data = result.data as { fill: { recheck: string }; gaps: unknown[] };
    expect(data.fill.recheck).toBe("nothing_usable");
    expect(data.gaps).toHaveLength(2);
    expect(all(result)).toContain(
      "No re-check of the fetched passages came back, so no gap is marked explained from them. They are attached as material all the same.",
    );
    expect(all(result)).toContain(
      "      fetch: 1 passage(s) were fetched; no re-check of them came back, so it stays a gap",
    );
    expect((readStoryOf(world, QUICK).material ?? []).some((m) => m["kind"] === "fetched")).toBe(
      true,
    );
  });

  test("when the brief finds no gap, nobody is sent anywhere", async () => {
    fillOn();
    const script = draftAgent(world, { played: [], claims: [CLAIMS[0]] });
    const result = await draft();
    expect(script.played).toEqual(["brief", "write", "review"]);
    expect(shown()).toContain("fill: the brief found no gap, so nothing is fetched");
    expect(result.data["fill"]).toBeNull();
    expect((readStoryOf(world, QUICK).records.at(-1) as Record<string, unknown>)["fill"]).toBe(
      undefined,
    );
  });
});

describe("the fill step is a module, and what it may spend is the project's", () => {
  test("off unless a layer switches it on: the gaps are listed and nothing is fetched", async () => {
    const script = draftAgent(world, { played: [], claims: CLAIMS });
    const result = await draft();
    expect(script.played).toEqual(["brief", "write", "review"]);
    expect(shown()).toContain("  fill:        off: gaps are listed, and nothing is fetched");
    expect(all(result)).toContain(
      "Nothing was fetched for these: the fill module is off for this piece",
    );
    expect(result.data["fill"]).toBeNull();
  });

  test("a genre can rule it out for everything written in it", async () => {
    editShared(world, (layer) => {
      layer["modules"] = { ...(layer["modules"] as Record<string, boolean>), fill: true };
      layer["fill"] = { max_attempts: 1, max_gaps: 2 };
      const genres = layer["genres"] as Record<string, { modules?: Record<string, boolean> }>;
      genres["explainer"]!.modules = { ...genres["explainer"]!.modules, fill: false };
    });
    const script = draftAgent(world, { played: [], claims: CLAIMS });
    await draft();
    expect(script.played).toEqual(["brief", "write", "review"]);
    expect(shown()).toContain("fill off (genre explainer)");
  });

  test("switched on without caps, no round is written: bungo has no number of its own", async () => {
    editLayer(world, "story/quick-story.json", (layer) => {
      layer["modules"] = { ...(layer["modules"] as Record<string, boolean>), fill: true };
    });
    draftAgent(world, { played: [], claims: CLAIMS });
    expect(await code(() => draft())).toBe("no_fill_cap/2");
    expect(runsOf()).toEqual([]);
    // Half a setting is not one.
    editShared(world, (layer) => {
      layer["fill"] = { max_attempts: 2 };
    });
    expect(await code(() => draft())).toBe("invalid_layer/2");
  });

  test("switched on without a route for the role that fetches, nothing is dispatched: bungo picks no model", async () => {
    fillOn();
    editShared(world, (layer) => {
      delete (layer["routing"] as Record<string, unknown>)["researcher"];
    });
    draftAgent(world, { played: [], claims: CLAIMS });
    expect(await code(() => draft())).toBe("no_route/2");
    expect(runsOf()).toEqual([]);
  });

  test("a dry run shows the fill step: its caps, its route and how its agent would be started", async () => {
    fillOn();
    const result = await draft(true);
    const text = all(result);
    expect(text).toContain(
      "  fill:        on: when the brief finds gaps, an agent fetches the original sources for up to 3 of them, in at most 2 attempt(s) (fill, shared:shared); then the material check is made again",
    );
    expect(text).toContain("fill: codex example-research-model (medium, auto)*");
    expect(text).toContain("recheck: claude example-writing-model (high, auto)*");
    expect(text).toContain("* only when the brief finds a gap");
    expect(text).toContain(
      "Then, when the brief finds a gap, the fill step: codex example-research-model (medium, auto) as researcher, with network access, started without permission prompts.",
    );
    const data = result.data as {
      fill: { argv: string[]; network: boolean; max_attempts: number; max_gaps: number };
      assembly: { steps: { step: string; network: boolean; only_when?: string }[] };
    };
    expect(data.fill).toMatchObject({ network: true, max_attempts: 2, max_gaps: 3 });
    expect(data.fill.argv).toEqual(
      expect.arrayContaining(["codex", "-s", "workspace-write", "-a", "never", "--search"]),
    );
    expect(data.assembly.steps.map((s) => s.step)).toEqual([
      "brief",
      "fill",
      "recheck",
      "write",
      "review",
    ]);
    expect(data.assembly.steps.find((s) => s.step === "fill")).toMatchObject({
      network: true,
      only_when: "the brief finds a gap",
    });
    expect(runsOf()).toEqual([]);
  });

  test("the kind `fetched` is bungo's own: a person's file is not attached under it", async () => {
    const file = path.join(world.root, "notes", "mine.md");
    fs.writeFileSync(file, "My own notes.\n");
    expect(
      await code(() =>
        cmdStory(world.deps, world.root, "add-material", {
          story: QUICK,
          material: [file],
          kind: "fetched",
        }),
      ),
    ).toBe("material_kind_reserved/2");
    editLayer(world, "story/quick-story.json", (layer) => {
      layer["material"] = [{ path: "notes/mine.md", kind: "fetched" }];
    });
    expect(await code(() => draft(true))).toBe("invalid_layer/2");
  });
});

describe("a round with a fill step can be run again", () => {
  test("finished steps are kept: nothing is fetched twice, nothing is attached twice, and the brief is still the one made before the fetch", async () => {
    fillOn();
    const script: DraftScript = draftAgent(world, {
      played: [],
      claims: CLAIMS,
      fetch: fetchOne,
      badReview: true,
    });
    expect(await code(() => draft())).toBe("draft_step_rejected/1");
    expect(script.played).toEqual(["brief", "fill", "recheck", "write", "review"]);
    // The round is not on record, and what was fetched is the story's material already.
    const before = readStoryOf(world, QUICK);
    expect(before.records).toEqual([]);
    expect((before.material ?? []).filter((m) => m["kind"] === "fetched")).toHaveLength(1);

    script.badReview = false;
    world.progress.length = 0;
    const result = await draft();
    expect(result.exit).toBe(0);
    // Only the review ran again.
    expect(script.played).toEqual(["brief", "fill", "recheck", "write", "review", "review"]);
    for (const step of ["brief", "fill", "recheck", "write"])
      expect(shown()).toContain(`${step}: using the result already collected`);
    expect(stepsRun()).toEqual([
      "brief:a1:adopted",
      "fill:a1:adopted",
      "recheck:a1:adopted",
      "write:a1:adopted",
      "review:a1:invalid",
      "review:a2:adopted",
    ]);
    const after = readStoryOf(world, QUICK);
    expect((after.material ?? []).filter((m) => m["kind"] === "fetched")).toHaveLength(1);
    // The fetch and the updated check are shown again, and the record holds them.
    expect(shown()).toContain("Filled: 1 of 2 gap(s)");
    expect(all(result)).toContain("── Material check, after the fetch");
    expect((result.data as { gaps: { id: string }[] }).gaps.map((g) => g.id)).toEqual(["c3"]);
    // The brief of this round was made from the material the round started from.
    const brief = packetOf(world, runOf("brief")?.run_id as string) as {
      draft: { material: { input: string }[] };
    };
    expect(brief.draft.material).toEqual([{ input: `material/${NOTES}`, kind: "notes" }]);
  });

  test("attempts that were used up stay used up when the command is run again", async () => {
    fillOn({ max_attempts: 1, max_gaps: 3 });
    const script = draftAgent(world, {
      played: [],
      claims: CLAIMS,
      fetch: () => ({ doc: { schema: "bungo-fill/v1" } }),
      badReview: true,
    });
    expect(await code(() => draft())).toBe("draft_step_rejected/1");
    expect(script.played).toEqual(["brief", "fill", "write", "review"]);
    script.badReview = false;
    const result = await draft();
    // No second fetch: the cap is the project's, and running the command again does not reset it.
    expect(script.played).toEqual(["brief", "fill", "write", "review", "review"]);
    expect((result.data as { fill: { state: string } }).fill.state).toBe("nothing_usable");
    // Raising the cap is how a person asks for another try.
    expect(all(result)).toContain("To try again, raise fill.max_attempts in a rules layer");
  });

  test("what one round fetched is material for the next: its brief reads it, and its fetch is not sent for what is now explained", async () => {
    fillOn();
    const script = draftAgent(world, { played: [], claims: CLAIMS, fetch: fetchOne });
    await draft();
    world.human.answers.push("The ritual part finally makes sense.", "", "y");
    await cmdFeel(world.deps, world.root, QUICK);
    // In round 2 the brief finds c2 explained in the fetched file, and one gap left.
    script.claims = [
      CLAIMS[0],
      {
        ...CLAIMS[1],
        status: "explained",
        material: FETCHED,
        quote: fetchedLine("c2"),
        looked_in: [NOTES, FETCHED],
      },
      CLAIMS[2],
    ];
    script.played = [];
    const result = await draft();
    expect(script.played).toEqual(["brief", "fill", "write", "review"]);
    const brief = packetOf(world, runOf("brief", 2)?.run_id as string) as {
      draft: { material: { input: string; kind: string }[] };
    };
    expect(brief.draft.material).toEqual([
      { input: `material/${NOTES}`, kind: "notes" },
      { input: `material/${FETCHED}`, kind: "fetched" },
    ]);
    const fill = packetOf(world, runOf("fill", 2)?.run_id as string) as {
      draft: { fill: { gaps: FakeGap[] } };
    };
    expect(fill.draft.fill.gaps.map((g) => g.id)).toEqual(["c3"]);
    const data = result.data as { material_check: Checked[] };
    expect(data.material_check.map((c) => `${c.id}:${c.status}`)).toEqual([
      "c1:explained",
      "c2:explained",
      "c3:gap",
    ]);
  });
});

describe("a round can be read again", () => {
  test("`bungo round` prints the latest round from the record: the card, what was fetched, the check, the variants and the notes", async () => {
    fillOn();
    expect(await code(() => cmdRound(world.deps, world.root, QUICK))).toBe("no_draft/3");
    draftAgent(world, { claims: CLAIMS, fetch: fetchOne });
    const written = await draft();
    const before = readStoryOf(world, QUICK).revision;
    const again = cmdRound(world.deps, world.root, QUICK);
    expect(again.exit).toBe(0);
    const text = all(again);
    expect(text).toContain("Round 1 of 3, story quick-story. Recorded ");
    // The round itself, line for line, as `draft` printed it.
    const from = (lines: string[]): string =>
      lines.slice(lines.findIndex((l) => l.startsWith("── Reader card"))).join("\n");
    const round = from(written.text).split("\nDirections the next round could take:")[0] as string;
    expect(from(again.text)).toContain(round);
    expect(text).toContain("Draft loop: round 1 of 3 waits for you.");
    for (const key of ["variants", "review", "reader", "material_check", "gaps", "fill"])
      expect(again.data[key], key).toEqual(written.data[key]);
    expect(again.data["next"]).toEqual({
      state: "feel",
      command: "bungo feel --story quick-story",
    });
    // It reads; it writes nothing and starts nothing.
    expect(readStoryOf(world, QUICK).revision).toBe(before);
    expect(world.human.asked).toEqual([]);
  });
});

describe("a fetch agent that never started spends no attempt (D-60)", () => {
  test("two starts that redraw their boot screen and exit leave fill.max_attempts untouched: the next draft fetches", async () => {
    fillOn({ max_attempts: 1, max_gaps: 3 });
    draftAgent(world, { claims: CLAIMS });
    const play = world.hc.onRun;
    let failing = 2;
    world.hc.onRun = (params, terminal) => {
      if (terminal.labels["bungo_step"] !== "fill" || failing <= 0) return play?.(params, terminal);
      failing -= 1;
      // Its boot screen changes, so it looks started; at the next look it has exited.
      terminal.status = null;
      let reads = 0;
      let looks = 0;
      const read = world.hc.read.bind(world.hc);
      const get = world.hc.get.bind(world.hc);
      world.hc.read = (...args: Parameters<typeof world.hc.read>) => {
        if ((args as unknown[])[0] !== terminal.address) return read(...args);
        reads += 1;
        return Promise.resolve({ text: `booting ${".".repeat(reads)}`, complete: true });
      };
      world.hc.get = (address: string) => {
        if (address === terminal.address && ++looks === 4) {
          terminal.state = "exited";
          terminal.exit_code = 1;
        }
        return get(address);
      };
    };
    expect(await code(() => draft())).toBe("agent_not_started/1");
    const fill = runOf("fill");
    expect(fill?.state).toBe("failed");
    expect(fill?.start_failures?.map((f) => f.kind)).toEqual(["boot_error", "boot_error"]);
    expect(fill?.terminal.started_by).toBeUndefined();

    // The cause is fixed; the next draft sends the fetch, not "1 attempt(s) handed in nothing usable".
    const result = await draft();
    expect(result.exit).toBe(0);
    expect(all(result)).not.toContain("handed in nothing usable");
    expect(runOf("fill")?.state).toBe("adopted");
    expect((result.data as { fill: { gaps: { status: string }[] } }).fill.gaps[0]?.status).toBe(
      "filled",
    );
  });
});
