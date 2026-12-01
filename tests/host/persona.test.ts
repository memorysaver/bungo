import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { cmdDraft, cmdFeel, cmdLock, type CommandResult } from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { listDraftRuns, listFeelRuns } from "../../src/host/runs.ts";
import {
  draftAgent,
  editLayer,
  editShared,
  FIXTURE,
  makeWorld,
  packetOf,
  promptOf,
  QUICK,
  recordSetupGoal,
  routeExtractor,
  STORY,
  type World,
} from "../helpers.ts";

const FRIEND = "house/persona-friend";
const FORMAL = "house/persona-formal";
const PERSONA_NOTE = "A skill marked [persona] is about how you talk to the person";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
  routeExtractor(world);
  draftAgent(world);
});
afterEach(() => world.cleanup());

const draft = (story = QUICK, dryRun = false): Promise<CommandResult> =>
  cmdDraft(world.deps, world.root, story, { dryRun });

interface Packet {
  skills: { id: string; axis: string; why: string; path: string }[];
}
const skillsOf = (runId: string): string[] =>
  (packetOf(world, runId) as unknown as Packet).skills
    .filter((s) => s.why === "selected")
    .map((s) => `${s.axis}:${s.id}`);

/** The personas each step of the next round would be given. */
async function personas(story = QUICK): Promise<Record<string, string[]>> {
  const assembly = (await draft(story, true)).data["assembly"] as {
    steps: { step: string; skills: { id: string; axis: string }[] }[];
  };
  return Object.fromEntries(
    assembly.steps.map((s) => [
      s.step,
      s.skills.filter((k) => k.axis === "persona").map((k) => k.id),
    ]),
  );
}

/** Put a second persona into this world's project and lock it, as a project owner would. */
function addFormalPersona(): void {
  const dir = path.join(world.root, "story-rules", "skills", "persona-formal");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "SKILL.md"),
    "---\nname: persona-formal\ndescription: A plain, formal register for notes on technical documents.\nmetadata:\n  axis: persona\n---\n# Persona: formal\n\nWrite notes in complete sentences, in the register of a technical review.\n",
  );
  const file = path.join(world.root, "story-rules", "skill-sources.json");
  const sources = JSON.parse(fs.readFileSync(file, "utf8")) as {
    skills: Record<string, unknown>;
  };
  sources.skills[FORMAL] = { root: "house", path: "persona-formal", axis: "persona" };
  fs.writeFileSync(file, JSON.stringify(sources, null, 2));
  cmdLock(world.deps, world.root, { check: false });
}

describe("a persona is a skill a project composes, not a rule of bungo", () => {
  test("where a layer composes one, it travels in the packets of the roles a person reads: writer, reviewer and extractor", async () => {
    world.progress.length = 0;
    await draft();
    expect(world.progress.join("\n")).toContain(`persona:     ${FRIEND}`);
    // The brief is a run of the reviewer's role, so it is given the same persona.
    const [briefer, writer, reviewer] = listDraftRuns(openProject(world.root), QUICK);
    for (const run of [briefer, writer, reviewer]) {
      expect(skillsOf(run?.run_id as string)).toContain(`persona:${FRIEND}`);
      const prompt = promptOf(world, run?.run_id as string);
      expect(prompt).toContain(
        `- [persona] \`${FRIEND}\` (selected): read \`packet/skills/house/persona-friend/SKILL.md\``,
      );
      expect(prompt).toContain(PERSONA_NOTE);
      expect(prompt).toContain(
        "It is not about the copy, which follows the style and principles skills.",
      );
      // The skill's own text is what carries the rules; the packet holds the locked copy.
      const copy = fs.readFileSync(
        path.join(
          run?.run_dir as string,
          "packet",
          "skills",
          "house",
          "persona-friend",
          "SKILL.md",
        ),
        "utf8",
      );
      expect(copy).toContain("## The rule: loose in form, strict in facts");
      expect(copy).toContain("口語自然，但描述必須正確。");
    }
    world.human.answers.push("It drags.", "", "y", "", "", "", "", "", "", "y");
    await cmdFeel(world.deps, world.root, QUICK);
    const [extractor] = listFeelRuns(openProject(world.root), QUICK);
    // The extractor writes no copy: it is given the persona, and none of the principles or the voice.
    expect(skillsOf(extractor?.run_id as string)).toEqual([`persona:${FRIEND}`]);
    expect(promptOf(world, extractor?.run_id as string)).toContain(PERSONA_NOTE);
  });

  test("where no layer composes one, there is none: no packet carries a persona and no prompt mentions one", async () => {
    // The sample's other story is composed without a persona.
    expect(await personas(STORY)).toEqual({
      brief: [],
      research: [],
      outline: [],
      write: [],
      "fact-check": [],
      review: [],
    });
    world.progress.length = 0;
    await draft(STORY);
    expect(world.progress.join("\n")).not.toContain("persona:");
    for (const run of listDraftRuns(openProject(world.root), STORY)) {
      expect(skillsOf(run.run_id).some((s) => s.startsWith("persona:"))).toBe(false);
      expect(promptOf(world, run.run_id)).not.toContain("persona");
    }
    // Taking it out of the layer switches it off for that story too.
    editLayer(world, `story/${QUICK}.json`, (layer) => delete layer["skills"]);
    expect(await personas()).toEqual({ brief: [], write: [], review: [] });
    await draft();
    world.human.answers.push("It drags.", "", "y", "", "", "", "", "", "", "y");
    await cmdFeel(world.deps, world.root, QUICK);
    const [extractor] = listFeelRuns(openProject(world.root), QUICK);
    expect(skillsOf(extractor?.run_id as string)).toEqual([]);
    expect(promptOf(world, extractor?.run_id as string)).not.toContain("persona");
  });

  test("it is swapped like any skill: another persona by layer, by genre or for one role, or removed with a reason", async () => {
    addFormalPersona();
    // Another persona for this story.
    editLayer(world, `story/${QUICK}.json`, (layer) => {
      layer["skills"] = { persona: [FORMAL] };
    });
    expect(await personas()).toEqual({ brief: [FORMAL], write: [FORMAL], review: [FORMAL] });
    // By genre: everything written in it, the other story included.
    editLayer(world, `story/${QUICK}.json`, (layer) => delete layer["skills"]);
    editShared(world, (layer) => {
      const genres = layer["genres"] as Record<string, { skills: Record<string, string[]> }>;
      (genres["explainer"] as { skills: Record<string, string[]> }).skills["persona"] = [FRIEND];
    });
    expect(await personas()).toEqual({ brief: [FRIEND], write: [FRIEND], review: [FRIEND] });
    expect((await personas(STORY))["review"]).toEqual([FRIEND]);
    // A story takes the genre's persona out again, with a stated reason, like any other skill.
    editLayer(world, `story/${QUICK}.json`, (layer) => {
      layer["skills_remove"] = [{ id: FRIEND, reason: "this one is a formal report" }];
      layer["skills"] = { persona: [FORMAL] };
    });
    expect(await personas()).toEqual({ brief: [FORMAL], write: [FORMAL], review: [FORMAL] });
    // For one role only: the reviewer's notes, and nobody else's.
    editLayer(world, `story/${QUICK}.json`, (layer) => {
      delete layer["skills"];
      delete layer["skills_remove"];
    });
    editShared(world, (layer) => {
      const genres = layer["genres"] as Record<string, { skills: Record<string, string[]> }>;
      delete (genres["explainer"] as { skills: Record<string, string[]> }).skills["persona"];
      const stages = layer["stages"] as Record<
        string,
        { roles: Record<string, { skills: Record<string, string[]> }> }
      >;
      const reviewer = stages["copy"]?.roles["reviewer"];
      if (reviewer) reviewer.skills["persona"] = [FORMAL];
    });
    // The brief is a run of that role, so it talks the same way.
    expect(await personas()).toEqual({ brief: [FORMAL], write: [], review: [FORMAL] });
  });

  test("bungo ships none: the example lives in the sample project, and no source file holds a persona or assumes one", () => {
    const text = fs.readFileSync(
      path.join(FIXTURE, "story-rules", "skills", "persona-friend", "SKILL.md"),
      "utf8",
    );
    // The example carries the tension as its rule, with examples both ways, in two languages.
    for (const part of [
      "loose in form, strict in facts",
      "口語自然，但描述必須正確。",
      "### Friendly and short, and still exact (good)",
      "### Chatty, and it exaggerates (bad)",
      "### Exact, and it reads like a report (bad)",
      "### After a step: the conclusion first (good)",
      'Say "not sure" when you are not sure',
      "It is not about the copy.",
    ])
      expect(text).toContain(part);
    const src = path.join(path.dirname(FIXTURE), "..", "..", "src");
    const files = (dir: string): string[] =>
      fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((e) =>
          e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)],
        );
    for (const file of files(src)) {
      const source = fs.readFileSync(file, "utf8");
      expect(source, path.basename(file)).not.toContain("persona-friend");
      expect(source, path.basename(file)).not.toMatch(
        /loose in form|strict in facts|chatting with a friend/i,
      );
    }
  });
});
