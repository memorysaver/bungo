import { describe, expect, test } from "vite-plus/test";
import { BOOLEAN_FLAGS, COMMAND_FLAGS, HELP, main, VALUE_FLAGS } from "../src/cli.ts";
import { DRAFT_STEP_IDS, DRAFT_STEPS, draftStep } from "../src/core/draft.ts";
import { FEEDBACK_FIELDS } from "../src/core/feedback.ts";
import { UNFILLED_REASONS } from "../src/core/fill.ts";
import { MODULES, STAGES } from "../src/core/model.ts";
import { agentBlock, COMMAND_GROUPS, COMMANDS, renderCommandHelp } from "../src/help.ts";
import { GOAL_FLAGS } from "../src/host/commands.ts";
import { MAIN_SKILL, PROCEDURES, REFERENCES, type SkillDoc } from "../src/skill/index.ts";
import { makeWorld } from "./helpers.ts";

async function run(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const world = makeWorld({ lock: false });
  const out: string[] = [];
  const err: string[] = [];
  try {
    const code = await main(
      argv,
      world.deps,
      (l) => out.push(l),
      (l) => err.push(l),
    );
    return { code, out: out.join("\n"), err: err.join("\n") };
  } finally {
    world.cleanup();
  }
}

const DOCS: readonly SkillDoc[] = [MAIN_SKILL, ...PROCEDURES, ...REFERENCES];

/** Everything a document puts in code: fenced blocks and `inline` spans. That is where commands and flags are named. */
function code(text: string): string[] {
  const fenced = [...text.matchAll(/```[a-z]*\n([\s\S]*?)```/g)].map((m) => m[1] ?? "");
  const inline = [...text.replace(/```[\s\S]*?```/g, "").matchAll(/`([^`\n]+)`/g)].map(
    (m) => m[1] ?? "",
  );
  return [...fenced, ...inline];
}

/** The commands a text names in code: the word after `bungo`. */
function commandsNamed(text: string): string[] {
  return [
    ...new Set(
      code(text).flatMap((c) => [...c.matchAll(/\bbungo ([a-z][a-z-]*)/g)].map((m) => m[1] ?? "")),
    ),
  ];
}

/** The long flags a text names in code. */
function flagsNamed(text: string): string[] {
  return [
    ...new Set(
      code(text).flatMap((c) =>
        [...c.matchAll(/(?<![\w-])--([a-z][a-z0-9-]*)/g)].map((m) => m[1] ?? ""),
      ),
    ),
  ];
}

const KNOWN_FLAGS = new Set([...VALUE_FLAGS, ...BOOLEAN_FLAGS, "skills", "skill-id"]);

describe("bungo --help: a command map for the agent that drives bungo", () => {
  test("it ends with the block that says where an agent reads the rest", () => {
    const block = agentBlock().join("\n");
    expect(HELP.trimEnd().endsWith(block)).toBe(true);
    expect(block).toContain("For coding agents:");
    expect(block).toMatch(
      /bungo --skill\s+Read the bundled SKILL\.md and discover project procedures/,
    );
    for (const doc of [...PROCEDURES, ...REFERENCES]) expect(block).toContain(doc.name);
  });

  test("it is grouped by stage, one line per command, and starts with where to start", () => {
    expect(COMMAND_GROUPS[0]?.title).toBe("Start here");
    expect(COMMAND_GROUPS[0]?.commands.map((c) => c.name)).toEqual(["next", "status"]);
    for (const group of COMMAND_GROUPS) {
      expect(HELP).toContain(`${group.title}:`);
      for (const command of group.commands) {
        const line = HELP.split("\n").find((l) => l.startsWith(`  ${command.name} `));
        expect(line, command.name).toContain(command.summary);
      }
    }
    // A map, not a tutorial: nothing in it runs over a line or two per command.
    expect(HELP.split("\n").length).toBeLessThan(62);
  });

  test("every command on the map is one the CLI has, and `<command> --help` gives its exact arguments", async () => {
    for (const command of COMMANDS) {
      const help = await run([command.name, "--help"]);
      expect(help.code, command.name).toBe(0);
      expect(help.out).toBe(renderCommandHelp(command));
      for (const usage of command.usage) expect(help.out).toContain(usage);
      expect(help.out.trimEnd().endsWith(agentBlock().slice(1).join("\n"))).toBe(true);
      // Without its arguments the command answers for itself; it is never an unknown one.
      const bare = await run([command.name]);
      expect(`${bare.out}\n${bare.err}`, command.name).not.toContain("Unknown command");
    }
    const unknown = await run(["frobnicate", "--help"]);
    expect(unknown.code).toBe(2);
    expect(unknown.err).toContain('Unknown command "frobnicate"');
  });

  test("every command that takes relayed words says they are the person's exact words, never a summary", () => {
    const relaying = COMMANDS.filter((c) => c.usage.some((u) => u.includes("--relayed-from")));
    expect(relaying.map((c) => c.name)).toEqual([
      "setup",
      "story",
      "goal",
      "technique",
      "series",
      "feel",
      "direction",
      "reframe",
      "accept",
      "workflow",
      "production",
      "approve",
    ]);
    for (const command of relaying)
      expect(command.notes.join(" "), command.name).toContain(
        "the person's exact words, never a summary",
      );
  });

  test("every flag a usage line names is one the CLI takes", () => {
    for (const command of COMMANDS)
      for (const flag of flagsNamed(`\`${command.usage.join(" ")}\``))
        expect(KNOWN_FLAGS.has(flag), `${command.name}: --${flag}`).toBe(true);
    for (const flag of Object.values(GOAL_FLAGS)) expect(VALUE_FLAGS.has(flag)).toBe(true);
  });

  test("each usage line names only flags its command takes, and each flag a command takes is in its help", () => {
    const every = new Set(["project", "json", "help", "version"]);
    const named = new Map<string, Set<string>>();
    for (const command of COMMANDS) {
      for (const line of command.usage) {
        const words = /^bungo ([a-z-]+)(?: ([a-z-]+))?/.exec(line.trim());
        if (!words) continue;
        const key =
          words[1] === "setup"
            ? `setup ${words[2] ?? "status"}`
            : words[1] === "technique"
              ? `technique ${words[2] ?? "list"}`
              : words[1] === "production"
                ? `production ${words[2] ?? "list"}`
                : words[1] === "workflow"
                  ? `workflow ${words[2] ?? "show"}`
                  : words[1] === "reframe" && words[2] === "terms"
                    ? "reframe terms"
                    : words[1] === "story" && words[2] === "limits"
                      ? "story limits"
                      : (words[1] as string);
        const own = COMMAND_FLAGS[key];
        expect(own, key).toBeDefined();
        for (const typed of flagsNamed(`\`${line}\``)) {
          const flag = typed === "skill" ? "skill-id" : typed;
          expect(every.has(flag) || own?.includes(flag), `${key}: --${typed}`).toBe(true);
          named.set(key, new Set([...(named.get(key) ?? []), flag]));
        }
      }
    }
    for (const [key, own] of Object.entries(COMMAND_FLAGS)) {
      const command = COMMANDS.find((c) => c.name === key.split(" ")[0]);
      expect(command, key).toBeDefined();
      const notes = command?.notes.join(" ") ?? "";
      for (const flag of own) {
        const shown = flag === "skill-id" ? "skill" : flag;
        expect(
          named.get(key)?.has(flag) === true || notes.includes(`--${shown}`),
          `${key} takes --${shown}, and its help does not say so`,
        ).toBe(true);
      }
    }
  });
});

describe("feel holds only the person's own words; direction has its own path (D-58)", () => {
  const feelDoc = (): string => (PROCEDURES.find((d) => d.name === "feel") as SkillDoc).text;
  const GUARD = "Only the person's own words go in feel";

  test("bungo feel --help, the main skill and the feel procedure say it, and name bungo direction", async () => {
    const help = await run(["feel", "--help"]);
    expect(help.code).toBe(0);
    const flat = (text: string): string => text.replace(/\s+/g, " ");
    for (const [where, text] of [
      ["feel --help", help.out],
      ["SKILL.md", MAIN_SKILL.text],
      ["feel procedure", feelDoc()],
    ] as const) {
      expect(flat(text), where).toMatch(/only (the|your) person's own words go in feel/i);
      expect(flat(text), where).toContain("bungo direction");
      expect(flat(text), where).toContain("you decide");
      expect(flat(text), where).toMatch(/never in feel/);
    }
    expect(help.out).toContain(GUARD);
  });

  test("bungo direction --help says who decided it, and that an agent's direction is never the person's words", async () => {
    const help = await run(["direction", "--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toContain("--decided-by person");
    expect(help.out).toContain("--decided-by <agent name>");
    expect(help.out).toContain("never in feel");
    expect(help.out).toContain("direction_not_person");
  });
});

describe("bungo --skill: the guidance an agent reads straight from the executable", () => {
  test("--skill prints the bundled SKILL.md, frontmatter first; --skills is the same", async () => {
    const skill = await run(["--skill"]);
    expect(skill.code).toBe(0);
    expect(skill.out).toBe(MAIN_SKILL.text.trimEnd());
    expect(skill.out.startsWith("---\nname: bungo\ndescription: ")).toBe(true);
    expect((await run(["--skills"])).out).toBe(skill.out);
    // It needs no project: the temp dir it ran in is not one.
    expect(skill.err).toBe("");
  });

  test("--skill NAME prints a procedure, --ref NAME or PATH a reference, and a name that is not there is refused with the list", async () => {
    for (const doc of PROCEDURES) {
      const shown = await run(["--skill", doc.name]);
      expect(shown.code, doc.name).toBe(0);
      expect(shown.out).toBe(doc.text.trimEnd());
      expect(shown.out).toMatch(/^---\nname: bungo-[a-z]+\ndescription: /);
    }
    for (const doc of REFERENCES) {
      expect((await run(["--skill", "--ref", doc.name])).out).toBe(doc.text.trimEnd());
      expect((await run(["--skill", "--ref", doc.path])).out).toBe(doc.text.trimEnd());
    }
    expect((await run(["--skills", "feel"])).out).toBe(
      (PROCEDURES.find((d) => d.name === "feel") as SkillDoc).text.trimEnd(),
    );
    expect((await run(["--skill", "--ref", "procedures/draft.md"])).out).toContain("# Draft");
    const none = await run(["--skill", "frobnicate"]);
    expect(none.code).toBe(2);
    expect(none.err).toContain(
      "Procedures: setup, material, technique, draft, feel, reframe, rewrite, series, production, workflow, accept",
    );
    const noRef = await run(["--skill", "--ref", "nope"]);
    expect(noRef.code).toBe(2);
    expect(noRef.err).toContain("References: settings, json, worker");
  });

  test("the main skill lists every procedure and every reference, and says how to read one", () => {
    const text = MAIN_SKILL.text;
    for (const doc of PROCEDURES) expect(text).toContain(`- \`${doc.name}\`: `);
    for (const doc of REFERENCES) expect(text).toContain(`- \`${doc.name}\`: `);
    expect(text).toContain("bungo --skill <name>");
    expect(text).toContain("bungo --skill --ref <name>");
    // What it tells the agent first, and what it tells it about its person.
    expect(text).toContain("Read the project's own `AGENTS.md` and `README.md` first.");
    expect(text).toContain("`bungo next --story <id>` and `bungo status`");
    expect(text).toContain("Add `--json` when you need what the lines");
    expect(text).toContain("Pass on exactly what they said. Not a summary");
    expect(text).toContain("## When to stop and ask your person");
    // The agent is the one the person talks to: nobody stands in between.
    expect(text).toContain("there is no editor in between and no other agent");
  });

  test("every command and every flag the skills name exists", () => {
    const commands = new Set(COMMANDS.map((c) => c.name));
    for (const doc of DOCS) {
      for (const name of commandsNamed(doc.text))
        expect(commands.has(name), `${doc.path} names \`bungo ${name}\``).toBe(true);
      for (const flag of flagsNamed(doc.text))
        expect(KNOWN_FLAGS.has(flag), `${doc.path} names --${flag}`).toBe(true);
    }
    // The loop the main skill draws is made of real commands, and none of them is left out.
    for (const name of ["goal", "draft", "round", "feel", "accept", "next", "status"])
      expect(
        DOCS.some((doc) => commandsNamed(doc.text).includes(name)),
        name,
      ).toBe(true);
  });

  test("what the skills say about the code is what the code has", () => {
    const text = (name: string): string =>
      ([...PROCEDURES, ...REFERENCES].find((d) => d.name === name) as SkillDoc).text;
    // The states `next` reports, as the main skill's table reads them.
    for (const state of ["draft", "feel", "cap", "accepted"])
      expect(MAIN_SKILL.text).toContain(`| \`${state}\``);
    // The steps of a round: the draft procedure and the worker reference name the ones a round has.
    const steps = [...text("draft").matchAll(/^\| `([a-z-]+)`/gm)].map((m) => m[1]);
    expect(steps).toEqual(["brief", "fill", "recheck", "write", "review"]);
    for (const step of steps) expect(DRAFT_STEP_IDS).toContain(step);
    for (const step of steps) expect(text("worker")).toContain(`- \`${step}\`: `);
    // Modules, fields, reasons and stages are the code's own lists.
    for (const module of MODULES) expect(text("settings")).toContain(`"${module}"`);
    for (const field of FEEDBACK_FIELDS) expect(text("feel")).toContain(`\`${field}\``);
    expect(UNFILLED_REASONS).toContain("editorial");
    expect(MAIN_SKILL.text).toContain('("editorial")');
    const stages = COMMANDS.find((c) => c.name === "run")?.notes.join(" ") ?? "";
    for (const stage of STAGES) expect(stages).toContain(stage);
    // The roles the settings reference routes are the roles the steps run as.
    for (const step of DRAFT_STEPS.filter((s) => steps.includes(s.id)))
      expect(text("settings")).toContain(`"${step.stage}.${step.role}"`);
    expect(text("settings")).toContain('"feel.extractor"');
    expect(text("settings")).toContain('"fill": { "max_attempts": 2, "max_gaps": 8 }');
  });

  test("the worker reference defers to the packet, and agrees with what a packet tells a worker", () => {
    const worker = (REFERENCES.find((d) => d.name === "worker") as SkillDoc).text;
    expect(worker).toContain("Where\nanything here differs from your packet, the packet is right.");
    // The same rules, in the words the step definitions and the prompt use.
    expect(draftStep("brief").task).toContain("Write no copy.");
    expect(worker).toContain("Write no copy");
    expect(draftStep("fill").task).toContain("take nothing from memory");
    expect(worker).toContain("Never write a passage from memory.");
    expect(draftStep("review").task).toContain("Give short notes, not a verdict");
    expect(worker).toContain("`review`: notes, not a verdict.");
    expect(draftStep("write").task).toContain("two or three variants");
    expect(worker).toContain("`write`: two or three variants.");
    // Only the fill step, and the optional lookups, reach the network; the worker reference says the brief looks nothing up.
    expect(draftStep("brief").network).toBe(false);
    expect(worker).toContain("look nothing up");
    expect(draftStep("fill").network).toBe(true);
  });
});

describe("the stance, the start retry and story limits are in the help and the skills (D-60)", () => {
  const doc = (name: string): string =>
    ([...PROCEDURES, ...REFERENCES].find((d) => d.name === name) as SkillDoc).text.replace(
      /\s+/g,
      " ",
    );
  const flat = (text: string): string => text.replace(/\s+/g, " ");

  test("bungo story --help names story limits, what it writes and who decides", async () => {
    const help = await run(["story", "--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toContain("bungo story limits --story <id> [--max-rounds <n>]");
    expect(help.out).toContain('"review_loop": {"max_rounds": <n>}');
    expect(help.out).toContain('"timeouts": {"start_seconds", "wait_seconds"}');
    expect(help.out).toContain("limits_need_delegation");
    expect(help.out).toContain("The kind `verbatim` marks the person's own text");
    expect(help.out.replace(/\s+/g, " ")).toContain(
      "is refused when either kind is verbatim or direction, also when --kind is left out (material_kind_differs",
    );
    expect((await run(["--help"])).out).toContain("its round cap and agent timeouts");
  });

  test("bungo draft --help and rewrite --help name the timeouts, the retry and the command at the cap", async () => {
    const draft = await run(["draft", "--help"]);
    expect(draft.out).toContain("[--start-timeout <seconds>] [--wait-timeout <seconds>]");
    expect(draft.out).toContain("is started once more");
    expect(draft.out).toContain("bungo story limits --story <id> --max-rounds <n>");
    expect(draft.out).toContain("never a gap");
    expect((await run(["rewrite", "--help"])).out).toContain("--start-timeout <seconds>");
  });

  test("the main skill, the draft and material procedures and the references say the same", () => {
    expect(flat(MAIN_SKILL.text)).toContain("bungo story limits --story <id> --max-rounds <n>");
    expect(flat(MAIN_SKILL.text)).toContain("--kind verbatim");
    expect(doc("draft")).toContain("bungo story limits --story <id> --max-rounds <n>");
    expect(doc("draft")).toContain("--wait-timeout <seconds>");
    expect(doc("material")).toContain("`--kind verbatim` is your person's own text");
    // The refusal is for either kind, in either direction, also with no --kind.
    expect(doc("material")).toContain(
      "another kind is refused when either kind is `verbatim` or `direction`, also when `--kind` is left out (`material_kind_differs`",
    );
    expect(doc("material")).toContain("is never a gap");
    expect(doc("settings")).toContain('"timeouts": { "start_seconds": 300, "wait_seconds": 3600 }');
    expect(doc("json")).toContain("`stance`");
    expect(doc("worker")).toContain("is a `stance`, never a gap");
  });

  test("the main flow says how to attach material and names the four kinds a person's file can have", () => {
    // The loop, before the rules about the person's words and what an agent never does.
    const loop = MAIN_SKILL.text.slice(
      MAIN_SKILL.text.indexOf("## The loop"),
      MAIN_SKILL.text.indexOf("## Your person's words"),
    );
    expect(loop).toContain("bungo story add-material --story <id> <path> [--kind <word>]");
    expect(flat(loop)).toContain("bungo story add-material --story <id> <path> --kind verbatim");
    expect(loop.indexOf("add-material")).toBeLessThan(loop.indexOf("`bungo draft` runs"));
    for (const kind of ["verbatim", "direction", "prior-draft", "base-draft"]) {
      expect(loop).toContain(`- \`${kind}\`: `);
      expect(doc("material")).toContain(`--kind ${kind}`);
    }
    expect(loop).toContain("bungo direction --decided-by person");
    expect(loop).toContain("See the procedure `material`");
  });
  test("the main skill and the accept procedure say what accept does by itself, how to go on when it is cut off, and to run next (D-107)", () => {
    expect(flat(MAIN_SKILL.text)).toContain(
      "When your person accepts a piece, bungo does it by itself: `bungo accept` records the acceptance, then has an agent propose edits from those words and another review them",
    );
    expect(flat(doc("accept"))).toContain(
      "do not accept again: run `bungo setup converge`, which goes on where it stopped.",
    );
    expect(flat(doc("accept"))).toContain("Run `bungo next --story <id>`.");
    expect(flat(MAIN_SKILL.text)).toContain("Show each conflict in full");
    // After an acceptance, recommended is the next recorded stage (D-63): run it when it is not null.
    expect(MAIN_SKILL.text).toMatch(
      /\| `accepted` +\| `recommended` if it is not null \(the next recorded stage\); otherwise nothing +\|/,
    );
    expect(flat(doc("accept"))).toContain(
      "Run its `recommended` if it is not null: the next recorded stage, from the workflow of the series or the project (see the procedure `workflow`). Otherwise there is nothing for the piece.",
    );
    expect(doc("json")).toContain("`proposed_at` (when the proposal it answers was made");
  });
  test("review 3: the skill, the workflow procedure and the json reference say what the recorded process does now", () => {
    // A handoff answers a reaction to the rewrite, as an acceptance does (D-65).
    expect(flat(MAIN_SKILL.text)).toContain(
      "When your person reacted to the latest rewrite and neither accepted it nor handed it off, it is that rewrite again (`--from-rewrite`).",
    );
    // A stage with no record to name has no command (D-66).
    expect(flat(MAIN_SKILL.text)).toContain("there is no command: `recommended` stays null");
    expect(flat(doc("workflow"))).toContain("`workflow.next.missing` names the record");
    expect(doc("json")).toContain("`missing` (`record`, `skipped`");
    // The chain starts at the copy or the rewrite the person accepted, not only at the copy.
    expect(doc("json")).toContain(
      "`at` (the latest process stage the piece reached, on its live chain: what it has from the copy or rewrite the person accepted and did not reopen)",
    );
    expect(doc("json")).not.toContain("what it has after the copy accepted now");
  });
});
