import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../src/core/errors.ts";
import { cmdNext, cmdRun } from "../src/host/commands.ts";
import { advance, makeWorld, STORY, type World } from "./helpers.ts";

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src");

let world: World;
beforeEach(() => {
  world = makeWorld();
});
afterEach(() => world.cleanup());

function sourceFiles(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? sourceFiles(path.join(dir, e.name)) : [path.join(dir, e.name)],
    );
}

function editLayer(rel: string, change: (routing: Record<string, unknown>) => void): void {
  const file = path.join(world.root, "story-rules", "layers", rel);
  const layer = JSON.parse(fs.readFileSync(file, "utf8")) as { routing: Record<string, unknown> };
  change(layer.routing);
  fs.writeFileSync(file, JSON.stringify(layer));
}

async function runCode(dryRun: boolean, stage = "topic"): Promise<string> {
  try {
    await cmdRun(world.deps, world.root, stage, STORY, { with: [], dryRun });
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

describe("model choice belongs to each project's routing; bungo has no default", () => {
  test("a role with no route in any layer is not dispatched, and nothing is started or written", async () => {
    editLayer("shared.json", (routing) => delete routing["researcher"]);
    const next = cmdNext(world.deps, world.root, STORY);
    expect(next.data["next_action"]).toMatchObject({ kind: "dispatch", role: "researcher" });
    expect(next.data["route"]).toBeNull();
    // next does not recommend running it: the staged path is not set up there.
    expect(next.data["staged"]).toMatchObject({
      set_up: false,
      missing_routes: ["topic.researcher"],
    });
    expect(next.text.join("\n")).toContain(
      "not set up for stage topic: no route for topic.researcher",
    );
    expect(next.text.join("\n")).not.toContain("bungo run topic");
    expect((next.data["warnings"] as string[]).join()).toContain("bungo does not pick a model");
    expect(await runCode(true)).toBe("no_route/2");
    expect(await runCode(false)).toBe("no_route/2");
    expect(world.hc.calls).toEqual([]);
    expect(fs.existsSync(path.join(world.root, ".bungo", "runs"))).toBe(false);
    expect(fs.existsSync(world.runsRoot)).toBe(false);
  });

  test("the model in the packet and the argv is the one the layers name, and changes only when they do", async () => {
    const dry = async (): Promise<{ route: unknown; argv: string[] }> => {
      const result = await cmdRun(world.deps, world.root, "topic", STORY, {
        with: [],
        dryRun: true,
      });
      return {
        route: (result.data["packet"] as { route: unknown }).route,
        argv: result.data["argv"] as string[],
      };
    };
    expect((await dry()).route).toEqual({
      kind: "codex",
      model: "example-research-model",
      effort: "medium",
    });
    editLayer("shared.json", (routing) => {
      routing["topic.researcher"] = { kind: "claude", model: "a-project-choice", effort: "low" };
    });
    const changed = await dry();
    expect(changed.route).toEqual({ kind: "claude", model: "a-project-choice", effort: "low" });
    expect(changed.argv.slice(0, 7)).toEqual([
      "claude",
      "--permission-mode",
      "auto",
      "--model",
      "a-project-choice",
      "--effort",
      "low",
    ]);
  });

  test("an agent the project names but bungo has no adapter for is refused, never swapped", async () => {
    editLayer("shared.json", (routing) => {
      routing["researcher"] = { kind: "some-other-agent", model: "m", effort: "high" };
    });
    expect(await runCode(true)).toBe("unknown_agent/2");
  });

  test("a brand layer's route for one role does not leak to other roles or stages", async () => {
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "copy" && s.role === "writer");
    const result = await cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: true });
    expect((result.data["packet"] as { route: unknown }).route).toEqual({
      kind: "agy",
      model: "example-draft-model-high",
      effort: "model-encoded",
    });
    editLayer("brand/demo-channel.json", (routing) => delete routing["copy.writer"]);
    editLayer("shared.json", (routing) => delete routing["writer"]);
    expect(await runCode(true, "copy")).toBe("no_route/2");
  });

  test("the source names no model: the only model words are the ones the voice lint looks for", () => {
    const families = /\b(?:opus|sonnet|haiku|gpt|gemini-|grok|hydrogen|llama|mistral)/i;
    for (const file of sourceFiles(SRC)) {
      if (file.endsWith(path.join("core", "axislint.ts"))) continue;
      const hit = families.exec(fs.readFileSync(file, "utf8"));
      expect(hit?.[0], `${path.relative(SRC, file)} names a model`).toBeUndefined();
    }
  });
});
