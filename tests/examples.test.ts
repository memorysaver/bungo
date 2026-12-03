import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { composeRules, resolveGenre } from "../src/core/compose.ts";
import { sha256 } from "../src/core/digest.ts";
import { lockedInfo } from "../src/core/lock.ts";
import {
  cmdLock,
  cmdNext,
  cmdSetup,
  cmdStatus,
  cmdStory,
  type Deps,
} from "../src/host/commands.ts";
import { HcTransportError } from "../src/hc/client.ts";
import { loadLayers, loadLock, loadStory, openProject } from "../src/host/project.ts";
import { FakeHuman } from "./helpers.ts";

/** examples/ is public: every example runs, and none of it identifies a person or a channel. */

const EXAMPLES = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "examples");

const names = (): string[] =>
  fs
    .readdirSync(EXAMPLES, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name);

function filesUnder(dir: string): string[] {
  return (fs.readdirSync(dir, { recursive: true, withFileTypes: true }) as fs.Dirent[])
    .filter((e) => e.isFile())
    .map((e) => path.join(e.parentPath, e.name));
}

function digests(dir: string): Record<string, string> {
  return Object.fromEntries(
    filesUnder(dir).map((f) => [path.relative(dir, f), sha256(fs.readFileSync(f))]),
  );
}

describe("every example runs through bungo without writing", () => {
  let base: string;
  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), "bungo-examples-"));
  });
  afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

  const depsFor = (root: string): Deps => ({
    cwd: root,
    env: {},
    home: base,
    now: () => new Date(Date.UTC(2026, 11, 3)),
    randomHex: (length) => "0".repeat(length),
    connectHc: () => Promise.reject(new HcTransportError("an example never contacts hc")),
    human: Object.assign(new FakeHuman(), { interactive: false }),
    sleep: () => Promise.resolve(),
    progress: () => {},
    timeZone: "UTC",
  });

  test("there is at least one example", () => {
    expect(names().length).toBeGreaterThan(0);
  });

  for (const name of names()) {
    test(`${name}: status, lock --check, setup status, next and story show exit 0`, async () => {
      const root = path.join(base, name);
      fs.cpSync(path.join(EXAMPLES, name), root, { recursive: true });
      expect(fs.existsSync(path.join(root, ".bungo"))).toBe(false);
      expect(fs.existsSync(path.join(root, "README.md"))).toBe(true);
      const before = digests(root);
      const deps = depsFor(root);
      expect(cmdStatus(deps, root, {}).exit).toBe(0);
      expect(cmdLock(deps, root, { check: true }).exit).toBe(0);
      expect((await cmdSetup(deps, root, "status", {})).exit).toBe(0);
      const stories = fs.existsSync(path.join(root, "story-ledger", "stories"))
        ? fs.readdirSync(path.join(root, "story-ledger", "stories")).map((f) => f.slice(0, -5))
        : [];
      for (const story of stories) {
        expect(cmdNext(deps, root, story).exit).toBe(0);
        expect(cmdStory(deps, root, "show", { story, material: [] }).exit).toBe(0);
      }
      expect(digests(root)).toEqual(before);
    });
  }
});

describe("indiehack-in: a format is chosen per story by a series layer", () => {
  const root = path.join(EXAMPLES, "indiehack-in");
  const compose = (story: string, role: "writer" | "reviewer"): string[] => {
    const project = openProject(root);
    const layers = loadLayers(project, loadStory(project, story));
    return composeRules(layers, "copy", role, lockedInfo(loadLock(project))).skills.map(
      (s) => s.id,
    );
  };
  const YOUTUBE = ["ih/question-title", "ih/youtube-ops"];

  test("the carousel story composes the carousel route skills and the voice, not the YouTube ones", () => {
    const writer = compose("password-out-of-chat", "writer");
    const reviewer = compose("password-out-of-chat", "reviewer");
    expect(writer).toContain("ih/carousel-cards");
    expect(writer).not.toContain("ih/carousel-review-axes");
    expect(reviewer).toEqual(
      expect.arrayContaining(["ih/carousel-cards", "ih/carousel-review-axes"]),
    );
    for (const skills of [writer, reviewer]) {
      expect(skills).toContain("ih/voice");
      for (const id of YOUTUBE) expect(skills).not.toContain(id);
    }
    const project = openProject(root);
    const genre = resolveGenre(loadLayers(project, loadStory(project, "password-out-of-chat")));
    expect(genre?.id).toBe("social-carousel");
  });

  test("the other story keeps the YouTube route skills and no carousel ones", () => {
    for (const role of ["writer", "reviewer"] as const) {
      const skills = compose("newsletter-handoff", role);
      expect(skills).toEqual(expect.arrayContaining([...YOUTUBE, "ih/voice"]));
      expect(skills).not.toContain("ih/carousel-cards");
      expect(skills).not.toContain("ih/carousel-review-axes");
    }
  });

  test("a story with no brand still composes the confirmed voice", () => {
    const project = openProject(root);
    const layers = loadLayers(project, {
      ...loadStory(project, "password-out-of-chat"),
      brand: undefined,
      series: undefined,
    } as ReturnType<typeof loadStory>);
    for (const role of ["writer", "reviewer"] as const)
      expect(composeRules(layers, "copy", role).skills.map((s) => s.id)).toContain("ih/voice");
  });
});

describe("nothing in examples/ identifies a person, a channel or a machine", () => {
  // Kept encoded so that this file does not itself hold the strings it looks for.
  const decode = (b64: string): string => Buffer.from(b64, "base64").toString("utf8");
  const TERMS = [
    "L3dvcmtzcGFjZQ==",
    "L2hvbWUv",
    "fi9Xb3Jr",
    "c2lieWw=",
    "bWZh",
    "5piO5pS/",
    "55Gq5rOV",
    "dm9pY2UtaWQ=",
    "Y2xvbmU=",
    "aWNoZWY=",
    "OTFhcHA=",
    "YmVlbGluaw==",
    "bmF0c3VtZQ==",
    "ZG9jcy1kcmFmdA==",
    "bWVtb3J5c2F2ZXI=",
    "QGluZGllaGFja2lu",
    "6YGg5pa55pyJ5pmC",
    "ZWFydGhzaWRl",
    "b25lZm9yYWxs",
    "d2F2ZXNwZWVk",
    "bWluaW1heA==",
  ].map(decode);
  const PATTERNS: [string, RegExp][] = [
    ["an email address", /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/],
    ["a channel id", /\bUC[A-Za-z0-9_-]{22}\b/],
    ["the owner's name", new RegExp(`\\b${decode("TWluZw==")}\\b`, "i")],
    ["an absolute path", /(?:^|[\s"'`(])\/(?:Users|tmp|var|private|root|mnt|opt)\//m],
    ["a Windows path", /\b[A-Z]:\\/],
  ];

  const files = filesUnder(EXAMPLES);

  test("examples/ holds files to scan", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    const rel = path.relative(EXAMPLES, file);
    test(`${rel} is clean`, () => {
      const text = fs.readFileSync(file, "utf8");
      const lower = text.toLowerCase();
      const found = [
        ...TERMS.filter((t) => lower.includes(t.toLowerCase())).map((t) => `"${t}"`),
        ...PATTERNS.filter(([, re]) => re.test(text)).map(([what]) => what),
      ];
      expect(found).toEqual([]);
    });
  }
});
