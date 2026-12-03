import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { BungoError } from "../../src/core/errors.ts";
import { cmdDraft, cmdLock, cmdStory, type CommandResult } from "../../src/host/commands.ts";
import {
  draftAgent,
  makeWorld,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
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

const all = (result: CommandResult): string => result.text.join("\n");
const remove = (...refs: string[]): CommandResult =>
  cmdStory(world.deps, world.root, "remove-material", { story: QUICK, material: refs });
const materialNames = (): string[] =>
  ((readStoryOf(world, QUICK).material ?? []) as { name: string }[]).map((m) => m.name);

/** Attach files of the test's own to the quick story; returns their entries. */
function attach(
  files: Record<string, string>,
  kind = "notes",
): { name: string; sha256: string; path: string }[] {
  const dir = path.join(world.root, "..", "attach");
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  const added = cmdStory({ ...world.deps, cwd: dir }, world.root, "add-material", {
    story: QUICK,
    material: Object.keys(files),
    kind,
  });
  return added.data["added"] as { name: string; sha256: string; path: string }[];
}

/** Two files whose digests share their first four hex digits, so that prefix is ambiguous. */
function twoWithSharedStart(): { name: string; sha256: string; path: string }[] {
  const seen = new Map<string, string>();
  for (let i = 0; ; i++) {
    const text = `old notes ${i}\n`;
    const start = createHash("sha256").update(text).digest("hex").slice(0, 4);
    const other = seen.get(start);
    if (other !== undefined) return attach({ "a.md": other, "b.md": text });
    seen.set(start, text);
  }
}

describe("bungo story remove-material", () => {
  test("by name: a new revision, a removal record that keeps the entry, the copy kept, history intact", () => {
    const [old] = attach({ "about-draft-v2.md": "an earlier draft\n" });
    const before = readStoryOf(world, QUICK);
    const result = remove("about-draft-v2.md");
    expect(result.exit).toBe(0);
    const after = readStoryOf(world, QUICK);
    expect(after.revision).toBe(before.revision + 1);
    expect(materialNames()).toEqual([]);
    const record = after.records.find((r) => r["type"] === "material-removal");
    expect(record).toMatchObject({
      type: "material-removal",
      asked: ["about-draft-v2.md"],
      removed: [(before.material ?? [])[0]],
      cited_by: [],
      revision: after.revision,
    });
    // Earlier records are untouched: the removal is appended.
    expect(after.records.slice(0, before.records.length)).toEqual(before.records);
    // The host's copy stays in the evidence, for the record.
    expect(fs.existsSync(path.join(world.root, ...(old?.path ?? "").split("/")))).toBe(true);
    const text = all(result);
    expect(text).toContain(
      `Took 1 file(s) out of story ${QUICK}'s material (revision ${after.revision}, ${String(record?.["id"])}). Later rounds are not given them.`,
    );
    expect(text).toContain(
      "The host's copies stay in story-roadmap/stories/quick-story/evidence/material/",
    );
    // story show lists it as removed.
    const show = all(cmdStory(world.deps, world.root, "show", { story: QUICK, material: [] }));
    expect(show).toContain(
      `removed: about-draft-v2.md (notes, sha256 ${old?.sha256.slice(0, 12)}) at revision ${after.revision}`,
    );
  });

  test("by sha256: the full digest or an unambiguous prefix; an ambiguous prefix and an unknown name are refused with nothing written", async () => {
    const [a, b] = twoWithSharedStart();
    const revision = readStoryOf(world, QUICK).revision;
    const shared = a?.sha256.slice(0, 4) as string;
    expect(await code(() => remove(shared))).toBe("ambiguous_material/2");
    expect(await code(() => remove("no-such-file.md"))).toBe("unknown_material/2");
    // One bad reference among good ones: nothing at all is taken out.
    expect(await code(() => remove(a?.name as string, "no-such-file.md"))).toBe(
      "unknown_material/2",
    );
    expect(readStoryOf(world, QUICK).revision).toBe(revision);
    expect(materialNames()).toEqual([a?.name, b?.name]);

    let at = 4;
    while (a?.sha256.slice(0, at) === b?.sha256.slice(0, at)) at++;
    expect(remove(a?.sha256.slice(0, at) as string).exit).toBe(0);
    expect(remove(b?.sha256 as string).exit).toBe(0);
    expect(materialNames()).toEqual([]);
  });

  test("removing it again changes nothing and says when it was taken out", () => {
    attach({ "notes-v1.md": "first notes\n" });
    remove("notes-v1.md");
    const story = readStoryOf(world, QUICK);
    const again = remove("notes-v1.md");
    expect(again.exit).toBe(0);
    expect(readStoryOf(world, QUICK)).toEqual(story);
    expect(all(again)).toContain(`"notes-v1.md": notes-v1.md (sha256 `);
    expect(all(again)).toContain(`was already taken out at revision ${story.revision}`);
    expect(all(again)).toContain(
      `Nothing changed: story ${QUICK} stays at revision ${story.revision}.`,
    );
    expect(again.data["removed"]).toEqual([]);
  });

  test("material named by the story's rules layer is not the ledger's to remove", async () => {
    expect(await code(() => remove("quick-story-notes.md"))).toBe("material_from_layer/2");
  });

  test("--json through the CLI, no terminal needed, and a flag it does not take is refused", async () => {
    attach({ "about-draft-v2.md": "an earlier draft\n" });
    world.human.asked.length = 0;
    const out: string[] = [];
    const exit = await main(
      [
        "story",
        "remove-material",
        "--story",
        QUICK,
        "about-draft-v2.md",
        "--json",
        "--project",
        world.root,
      ],
      world.deps,
      (line) => out.push(line),
      () => undefined,
    );
    expect(exit).toBe(0);
    const json = JSON.parse(out.join("\n")) as {
      ok: boolean;
      revision: number;
      removed: { name: string }[];
      record: string;
      material: unknown[];
    };
    expect(json.ok).toBe(true);
    expect(json.removed.map((m) => m.name)).toEqual(["about-draft-v2.md"]);
    expect(json.record).toMatch(/^material-removal-/);
    expect(json.material).toEqual([]);
    // Nobody was asked anything.
    expect(world.human.asked).toEqual([]);
    const err: string[] = [];
    expect(
      await main(
        [
          "story",
          "remove-material",
          "--story",
          QUICK,
          "x.md",
          "--kind",
          "notes",
          "--project",
          world.root,
        ],
        world.deps,
        () => undefined,
        (line) => err.push(line),
      ),
    ).toBe(2);
    expect(err.join("\n")).toContain("story remove-material takes --story <id>");
  });

  test("a past round keeps its citation; lock --check still passes; the next round is not given the file", async () => {
    attach({
      "old-review.md": "The old review says the tagline works because it is short and plain.\n",
    });
    draftAgent(world, {
      claims: [
        {
          id: "c1",
          claim: "The tagline works",
          who: "an earlier review",
          status: "explained",
          material: "old-review.md",
          quote: "the tagline works because it is short and plain",
          looked_in: ["old-review.md"],
        },
        {
          // Looked in it and found nothing: that is no citation.
          id: "c2",
          claim: "The logo",
          who: null,
          status: "gap",
          missing: "Not described.",
          get: "The brand sheet.",
          looked_in: ["old-review.md"],
        },
      ],
    });
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    const round = readStoryOf(world, QUICK).records.find((r) => r["type"] === "draft");
    const result = remove("old-review.md");
    expect(result.data["cited_by"]).toEqual([{ draft: round?.["id"], round: 1, claims: ["c1"] }]);
    expect(all(result)).toContain(
      `Round 1 (${String(round?.["id"])}) cites it in its material check (c1); that record keeps it, as history.`,
    );
    // The round's record is as it was.
    expect(readStoryOf(world, QUICK).records.find((r) => r["type"] === "draft")).toEqual(round);
    expect(cmdLock(world.deps, world.root, { check: true }).exit).toBe(0);
    const dry = await cmdDraft(world.deps, world.root, QUICK, { dryRun: true }).catch(
      (error: unknown) => error,
    );
    // Round 1 waits for the person; the material the next round would get is what show lists.
    expect(dry instanceof BungoError ? dry.code : "").toBe("waiting_for_reaction");
    const show = cmdStory(world.deps, world.root, "show", { story: QUICK, material: [] });
    expect((show.data["material"] as { name: string }[]).map((m) => m.name)).toEqual([
      "quick-story-notes.md",
    ]);
  });

  test("draft --dry-run after a removal does not carry the removed file", async () => {
    attach({ "about-draft-v2.md": "an earlier draft\n" });
    const before = await cmdDraft(world.deps, world.root, QUICK, { dryRun: true });
    const names = (r: CommandResult): string[] =>
      (r.data["assembly"] as { material: { name: string }[] }).material.map((m) => m.name);
    expect(names(before)).toContain("about-draft-v2.md");
    remove("about-draft-v2.md");
    const after = await cmdDraft(world.deps, world.root, QUICK, { dryRun: true });
    expect(names(after)).not.toContain("about-draft-v2.md");
    expect(after.data["prompt"]).not.toContain("about-draft-v2.md");
    const inputs = (after.data["packet"] as { inputs: { name: string }[] }).inputs.map(
      (i) => i.name,
    );
    expect(inputs).not.toContain("material/about-draft-v2.md");
  });
});
