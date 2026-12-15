import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { BungoError } from "../../src/core/errors.ts";
import { cmdProduction } from "../../src/host/commands.ts";
import { makeWorld, readStoryOf, STORY, type World } from "../helpers.ts";

let world: World;
beforeEach(() => {
  world = makeWorld();
  // A rewrite on the ledger, as `bungo rewrite` would have filed it. The
  // production commands only look its id up; they run no build.
  const file = path.join(world.root, "story-ledger", "stories", `${STORY}.json`);
  const story = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  story["records"] = [
    {
      type: "rewrite",
      id: "rewrite-r1",
      style: "screenplay",
      align_to: null,
      base: { draft: "draft-r1", variant: "v1" },
      script: { scenes: 7, timing_seconds: "60" },
      alignment: null,
      runs: [],
      evidence: "story-roadmap/runs/rewrite-r1",
    },
  ];
  fs.writeFileSync(file, JSON.stringify(story, null, 2));
});
afterEach(() => world.cleanup());

const TOKENS = "a".repeat(64);
const ARTIFACT = "b".repeat(64);

async function code(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

function records(): Record<string, unknown>[] {
  return readStoryOf(world, STORY).records;
}

async function handoff(): Promise<string> {
  const result = await cmdProduction(world.deps, world.root, STORY, "handoff", {
    rewrite: "rewrite-r1",
    designTokensSha256: TOKENS,
    producer: "the render pipeline",
  });
  return (result.data["production"] as { id: string }).id;
}

async function build(handoffId: string, mode = "production"): Promise<string> {
  const result = await cmdProduction(world.deps, world.root, STORY, "build", {
    handoff: handoffId,
    artifactSha256: ARTIFACT,
    sourceRef: "repo@0123abc",
    producer: "the render pipeline",
    mode,
  });
  return (result.data["production"] as { id: string }).id;
}

describe("bungo production: records after copy, builds nothing", () => {
  test("handoff, build, reaction and release land on the ledger in order, and list reads them back", async () => {
    const handoffId = await handoff();
    const buildId = await build(handoffId);
    const reaction = await cmdProduction(world.deps, world.root, STORY, "reaction", {
      build: buildId,
      relayedFrom: "chat",
      verbatim: "The seam at scene 4 jumps.",
    });
    expect(reaction.text.join("\n")).toContain("The seam at scene 4 jumps.");
    const release = await cmdProduction(world.deps, world.root, STORY, "release", {
      build: buildId,
      url: "https://example.invalid/watch/abc",
      visibility: "private",
    });
    expect(release.exit).toBe(0);

    expect(records().map((r) => r["type"])).toEqual([
      "rewrite",
      "production-handoff",
      "production-build",
      "production-reaction",
      "production-release",
    ]);
    const reactionRecord = records()[3] as Record<string, unknown>;
    expect(reactionRecord["words"]).toBe("The seam at scene 4 jumps.");
    expect(reactionRecord["source"]).toMatchObject({ kind: "relayed", said_at: "chat" });
    // Apart from a copy reaction: no draft reaction was recorded.
    expect(records().some((r) => r["type"] === "reaction")).toBe(false);

    const list = await cmdProduction(world.deps, world.root, STORY, "list", {});
    expect(list.exit).toBe(0);
    expect((list.data["production"] as unknown[]).length).toBe(4);
    expect(list.text.join("\n")).toContain("https://example.invalid/watch/abc");
    // list records nothing.
    expect(records().length).toBe(5);
  });

  test("a reaction typed at a terminal is the person's words, confirmed before recording", async () => {
    const buildId = await build(await handoff());
    world.human.answers = ["Much better. Ship it private.", "y"];
    const result = await cmdProduction(world.deps, world.root, STORY, "reaction", {
      build: buildId,
    });
    expect(result.exit).toBe(0);
    const record = records().at(-1) as Record<string, unknown>;
    expect(record["type"]).toBe("production-reaction");
    expect(record["words"]).toBe("Much better. Ship it private.");
    expect(record["source"]).toMatchObject({ kind: "human" });
  });

  test("a reaction with no terminal and no relay records nothing", async () => {
    const buildId = await build(await handoff());
    world.human.interactive = false;
    expect(
      await code(() =>
        cmdProduction(world.deps, world.root, STORY, "reaction", { build: buildId }),
      ),
    ).toBe("needs_person/3");
    expect(records().some((r) => r["type"] === "production-reaction")).toBe(false);
  });

  test("validation failures record nothing: bad digest, unknown rewrite, unknown handoff, unknown build", async () => {
    expect(
      await code(() =>
        cmdProduction(world.deps, world.root, STORY, "handoff", {
          rewrite: "rewrite-r1",
          designTokensSha256: "short",
          producer: "someone",
        }),
      ),
    ).toBe("invalid_sha256/2");
    expect(
      await code(() =>
        cmdProduction(world.deps, world.root, STORY, "handoff", {
          rewrite: "rewrite-nope",
          designTokensSha256: TOKENS,
          producer: "someone",
        }),
      ),
    ).toBe("unknown_rewrite/2");
    expect(
      await code(() =>
        cmdProduction(world.deps, world.root, STORY, "build", {
          handoff: "production-handoff-nope",
          artifactSha256: ARTIFACT,
          sourceRef: "repo@0123abc",
          producer: "someone",
          mode: "production",
        }),
      ),
    ).toBe("unknown_handoff/2");
    expect(
      await code(() =>
        cmdProduction(world.deps, world.root, STORY, "release", {
          build: "production-build-nope",
          url: "https://example.invalid/x",
          visibility: "public",
        }),
      ),
    ).toBe("unknown_build/2");
    expect(records().length).toBe(1);
  });

  test("an exploration build is recorded and its release is refused", async () => {
    const buildId = await build(await handoff(), "exploration");
    expect(
      await code(() =>
        cmdProduction(world.deps, world.root, STORY, "release", {
          build: buildId,
          url: "https://example.invalid/watch/abc",
          visibility: "private",
        }),
      ),
    ).toBe("exploration_not_releasable/2");
    expect(records().some((r) => r["type"] === "production-release")).toBe(false);
  });

  test("the CLI takes each action with its own flags, and refuses another action's", async () => {
    const out: string[] = [];
    const err: string[] = [];
    const run = (argv: string[]) =>
      main(
        argv,
        world.deps,
        (l) => out.push(l),
        (l) => err.push(l),
      );
    expect(
      await run([
        "production",
        "handoff",
        "--story",
        STORY,
        "--rewrite",
        "rewrite-r1",
        "--design-tokens-sha256",
        TOKENS,
        "--producer",
        "the render pipeline",
        "--json",
      ]),
    ).toBe(0);
    const handoffId = (records().at(-1) as { id: string }).id;
    expect(
      await run([
        "production",
        "build",
        "--story",
        STORY,
        "--handoff",
        handoffId,
        "--artifact-sha256",
        ARTIFACT,
        "--source-ref",
        "repo@0123abc",
        "--producer",
        "the render pipeline",
        "--mode",
        "exploration",
      ]),
    ).toBe(0);
    const buildId = (records().at(-1) as { id: string }).id;
    // Releasing the exploration build through the CLI is refused too.
    expect(
      await run([
        "production",
        "release",
        "--story",
        STORY,
        "--build",
        buildId,
        "--url",
        "https://example.invalid/watch/abc",
        "--visibility",
        "private",
      ]),
    ).toBe(2);
    expect(err.join("\n")).toContain("exploration build can never be released");
    // A flag of another action is refused before anything is recorded.
    const before = records().length;
    expect(await run(["production", "list", "--story", STORY, "--mode", "production"])).toBe(2);
    expect(records().length).toBe(before);
    expect(await run(["production", "list", "--story", STORY])).toBe(0);
    expect(out.join("\n")).toContain("exploration");
  });
});
