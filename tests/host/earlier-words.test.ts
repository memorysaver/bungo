/**
 * What the person said earlier about the piece reaches the later steps
 * (D-105), and a round shows what the writer was not sure about and what
 * every variant does that nobody asked for (D-106). Issue 84.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import {
  cmdAccept,
  cmdDirection,
  cmdDraft,
  cmdFeel,
  cmdRewrite,
  cmdRound,
  type CommandResult,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { type DraftRunFile, listDraftRuns } from "../../src/host/runs.ts";
import {
  draftAgent,
  type DraftScript,
  editShared,
  makeWorld,
  promptOf,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  scriptAgent,
  type World,
} from "../helpers.ts";

let world: World;
let script: DraftScript;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
  script = draftAgent(world);
  editShared(world, (layer) => {
    layer["review_loop"] = { max_rounds: 6 };
  });
});
afterEach(() => world.cleanup());

const HEADING = "## What the person said earlier about this piece";
const said = (words: string) => ({ relayedFrom: "chat", verbatim: words });
const all = (result: CommandResult): string => result.text.join("\n");
const draft = () => cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
const feel = (words: string, extra: Record<string, unknown> = {}) =>
  cmdFeel(world.deps, world.root, QUICK, { ...said(words), ...extra });
const accept = (variant: string, words: string) =>
  cmdAccept(world.deps, world.root, QUICK, { variant, ...said(words) });
const lastRun = (step: string): DraftRunFile => {
  const run = listDraftRuns(openProject(world.root), QUICK).findLast((r) => r.step === step);
  if (!run) throw new Error(`no ${step} run`);
  return run;
};
const prompt = (step: string): string => promptOf(world, lastRun(step).run_id);
/** The section of a step's prompt about earlier words, or "" when it has none. */
const earlier = (step: string): string => {
  const text = prompt(step);
  const at = text.indexOf(HEADING);
  if (at === -1) return "";
  const end = text.indexOf("\n## ", at + 1);
  return text.slice(at, end === -1 ? undefined : end);
};
const input = <T>(step: string, name: string): T =>
  JSON.parse(
    fs.readFileSync(path.join(lastRun(step).run_dir, "packet", "inputs", `${name}.json`), "utf8"),
  ) as T;

describe("a later round is given everything the person said about the piece", () => {
  test("the third round's brief, writer and reviewer have the first round's words and the text they were about", async () => {
    const first = await draft();
    const variants = first.data["variants"] as { id: string; text: string }[];
    await feel("開頭留著，我有感。", { direction: "1" });
    await draft();
    expect(earlier("write")).toBe("");
    await feel("結尾太整齊了。");
    await draft();
    for (const step of ["brief", "write", "review"]) {
      expect(earlier(step)).toContain("- Round 1: how it read (v1, v2)");
      expect(earlier(step)).toContain("> 開頭留著，我有感。");
      expect(earlier(step)).toContain("The direction they chose then:");
      // The words this round answers are said once, in their own section, and outrank the rest.
      expect(earlier(step)).not.toContain("結尾太整齊了。");
      expect(earlier(step)).toContain("outranks all of it");
      expect(prompt(step)).toContain("> 結尾太整齊了。");
      expect(input<{ variants: unknown }>(step, "earlier/round-1").variants).toMatchObject(
        variants.map(({ id, text }) => ({ id, text })),
      );
    }
    expect(earlier("write")).toContain("What they liked stays");
    expect(earlier("review")).toContain("loses something they said they liked");
    expect(earlier("brief")).toContain("Who they said the reader is");
  });

  test("two reactions to one round: the one that is not answered on its own is not lost", async () => {
    await draft();
    await feel("第一句：場景很好。");
    await feel("再補一句：別用問句開頭。");
    await draft();
    expect(prompt("write")).toContain("> 再補一句：別用問句開頭。");
    expect(earlier("write")).toContain("> 第一句：場景很好。");
    // That round's variants are an input already, so they are named, not copied again.
    expect(earlier("write")).toContain("input `previous/write/variants.json`");
  });

  test("what they took and passed over is told when the piece is opened again, without a reason they did not give", async () => {
    await draft();
    await accept("v2", "就這版");
    await feel("想了一下，還是太長。");
    await draft();
    expect(earlier("write")).toContain("- Round 1: they took v2 as the piece and passed over v1.");
    expect(earlier("write")).toContain("> 就這版");
    expect(earlier("write")).toContain("do not make up a reason they did not give");
  });

  test("a first round, and a round after one reaction, are told nothing more than before", async () => {
    await draft();
    expect(prompt("write")).not.toContain(HEADING);
    await feel("短一點。");
    await draft();
    for (const step of ["brief", "write", "review"]) expect(prompt(step)).not.toContain(HEADING);
  });

  test("a text the host cannot vouch for any more is left out and said to be; the round is written", async () => {
    await draft();
    await feel("開頭留著。");
    await draft();
    await feel("結尾再收。");
    const run = listDraftRuns(openProject(world.root), QUICK).find((r) => r.step === "write");
    for (const dir of [
      path.join(
        world.root,
        "story-roadmap",
        "stories",
        QUICK,
        "evidence",
        "runs",
        String(run?.run_id),
      ),
      path.join(world.root, ".bungo", "runs"),
    ])
      for (const file of fs.readdirSync(dir, { recursive: true }) as string[])
        if (
          file.endsWith("variants.json") &&
          (dir.includes(String(run?.run_id)) || file.includes(String(run?.run_id)))
        ) {
          const target = path.join(dir, file);
          fs.chmodSync(target, 0o644);
          fs.writeFileSync(target, "{}");
        }
    expect((await draft()).exit).toBe(0);
    expect(earlier("write")).toContain("> 開頭留著。");
    expect(earlier("write")).toContain("no copy of that text it can vouch for");
  });
});

describe("a rewrite is given what the person said about the copy", () => {
  const rewrite = (options: Record<string, unknown> = {}) =>
    cmdRewrite(world.deps, world.root, QUICK, "screenplay", options);

  test("the first rewrite of the copy they took: its brief, writer and reviewer", async () => {
    await draft();
    await feel("週日晚上那個場景我有感。");
    await draft();
    await accept("v2", "場景先出來就對了");
    scriptAgent(world);
    await rewrite();
    for (const step of ["brief", "rewrite", "align"]) {
      expect(earlier(step)).toContain("> 週日晚上那個場景我有感。");
      expect(earlier(step)).toContain("- Round 2: they took v2 as the piece and passed over v1.");
      expect(earlier(step)).toContain("> 場景先出來就對了");
      expect(earlier(step)).toContain("the later one holds");
    }
    expect(earlier("rewrite")).toContain("it is no reason to change its words");
  });

  test("a rewrite from a rewrite answers the last reaction, and knows the ones before it", async () => {
    await draft();
    await accept("v2", "場景先出來就對了");
    scriptAgent(world);
    const one = ((await rewrite()).data["rewrite"] as { id: string }).id;
    await cmdFeel(world.deps, world.root, QUICK, { ...said("別講成新聞稿。"), rewrite: one });
    const two = ((await rewrite({ fromRewrite: one })).data["rewrite"] as { id: string }).id;
    await cmdFeel(world.deps, world.root, QUICK, { ...said("第二段再慢一點。"), rewrite: two });
    await rewrite({ fromRewrite: two });
    expect(prompt("rewrite")).toContain("> 第二段再慢一點。");
    expect(earlier("rewrite")).toContain(`- Rewrite ${one}, in the style screenplay: how it read.`);
    expect(earlier("rewrite")).toContain("> 別講成新聞稿。");
    expect(earlier("rewrite")).not.toContain("第二段再慢一點。");
    expect(input<{ rewrite: string }>("rewrite", `earlier/${one}`).rewrite).toBe(one);
  });

  test("an instruction and an agent's decision stay material; only what they said of the piece is here", async () => {
    await draft();
    await cmdDirection(world.deps, world.root, QUICK, {
      decidedBy: "the agent",
      text: "Use slides.",
    });
    await accept("v1", "好");
    scriptAgent(world);
    await rewrite();
    expect(earlier("rewrite")).not.toContain("Use slides.");
  });
});

describe("a round shows what the writer was not sure about", () => {
  test("in the text and in --json, and it holds nothing up", async () => {
    const question = "Should the ending name the part nobody has tried?";
    script.openQuestions = [question, "  "];
    const made = await draft();
    expect(all(made)).toContain("What the writer was not sure about (nothing waits for an answer)");
    expect(all(made)).toContain(`  - ${question}`);
    expect(made.data["open_questions"]).toEqual([question]);
    const again = cmdRound(world.deps, world.root, QUICK);
    expect(all(again)).toContain(`  - ${question}`);
    expect(again.data["open_questions"]).toEqual([question]);
    script.openQuestions = [];
    await feel("短一點。");
    const next = await draft();
    expect(next.exit).toBe(0);
    expect(all(next)).not.toContain("not sure about");
    expect(next.data["open_questions"]).toEqual([]);
  });
});

describe("a round shows what every variant does and nobody asked for", () => {
  const habit = (lines: { variant: string; line: string }[]) => [
    {
      id: "d1",
      label: "結尾別預告",
      change: "兩版都用預告收尾；改停在選錯那件事。",
      in_every_variant: lines,
    },
    { id: "d2", label: "規則放後面", change: "先講故事。" },
    { id: "d3", label: "講明限制", change: "加一句範圍。" },
  ];
  const texts = [
    "先講規則。\n這集講哪些工作可以交出去。",
    "週日晚上十一點。\n看完你會知道哪一件可以交出去。",
  ];

  test("the words of each variant are looked up and printed under the direction", async () => {
    script.texts = texts;
    script.directions = habit([
      { variant: "v1", line: "這集講哪些工作可以交出去。" },
      { variant: "v2", line: "看完你會知道哪一件可以交出去。" },
    ]);
    const made = await draft();
    expect(all(made)).toContain(
      "     Every variant does this, and the reviewer found nothing that asked for it:",
    );
    expect(all(made)).toContain('       v2: "看完你會知道哪一件可以交出去。"');
    expect(made.data["in_every_variant"]).toMatchObject({ direction: "d1", holds: true });
    // Picking it is an ordinary pick of a direction.
    await feel("對，結尾那句拿掉。", { direction: "1" });
    expect(readStoryOf(world, QUICK).records[1]).toMatchObject({
      direction: { from: "reviewer", id: "d1", label: "結尾別預告" },
    });
  });

  test("words that are not in a variant, or a variant left out, are said; the round stands", async () => {
    script.texts = texts;
    script.directions = habit([{ variant: "v1", line: "這句不在裡面喔。" }]);
    const made = await draft();
    expect(made.exit).toBe(0);
    expect(all(made)).toContain("bungo did not find the words it gave for v2, v1.");
    expect(all(made)).not.toContain("nothing that asked for it");
    expect(made.data["in_every_variant"]).toMatchObject({ holds: false, missing: ["v2"] });
  });

  test("the reviewer is asked for it, and may find none", async () => {
    const made = await draft();
    expect(prompt("review")).toContain("it is the writer's habit and nobody's choice");
    expect(made.data["in_every_variant"]).toBeNull();
    expect(all(made)).not.toContain("Every variant does this");
  });
});
