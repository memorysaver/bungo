import { describe, expect, test } from "vite-plus/test";
import { sha256, treeDigest } from "../../src/core/digest.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  buildLock,
  type ObservedSkill,
  scanRelativeLinks,
  skillClosure,
  verifyLock,
} from "../../src/core/lock.ts";

function skill(
  name: string,
  files: Record<string, string>,
  rest: Partial<ObservedSkill> = {},
): ObservedSkill {
  return {
    id: `house/${name}`,
    axis: "principles",
    removable: true,
    source: { kind: "in-repo", root: "house", path: `skills/${name}` },
    entry: "SKILL.md",
    files: Object.entries(files).map(([path, text]) => ({
      path,
      size: text.length,
      sha256: sha256(text),
      text,
    })),
    ...rest,
  };
}

describe("lock entries", () => {
  test("record the entry sha256, the tree digest and every file inside the skill folder", () => {
    const { lock } = buildLock([
      skill("a", { "SKILL.md": "# a", "references/x.md": "x", "scripts/run.sh": "echo" }),
    ]);
    const entry = lock.skills["house/a"];
    expect(entry?.skill_sha256).toBe(sha256("# a"));
    expect(entry?.files.map((f) => f.path)).toEqual([
      "SKILL.md",
      "references/x.md",
      "scripts/run.sh",
    ]);
    expect(entry?.tree_sha256).toBe(treeDigest(entry?.files ?? []));
    expect(lock.written_by).toBe("bungo lock");
  });

  test("an in-repo skill is pinned by content only; a git source also records its commit", () => {
    const { lock } = buildLock([
      skill("a", { "SKILL.md": "# a" }),
      skill(
        "b",
        { "SKILL.md": "# b" },
        { source: { kind: "git", root: "shared", path: "b", commit: "c0ffee" } },
      ),
    ]);
    expect(lock.skills["house/a"]?.source).toEqual({
      kind: "in-repo",
      root: "house",
      path: "skills/a",
    });
    expect(lock.skills["house/b"]?.source).toMatchObject({ kind: "git", commit: "c0ffee" });
  });

  test("the tree digest ignores file order and changes with any byte", () => {
    const a = treeDigest([
      { path: "b", size: 1, sha256: "2" },
      { path: "a", size: 1, sha256: "1" },
    ]);
    const b = treeDigest([
      { path: "a", size: 1, sha256: "1" },
      { path: "b", size: 1, sha256: "2" },
    ]);
    expect(a).toBe(b);
    expect(treeDigest([{ path: "a", size: 1, sha256: "x" }])).not.toBe(
      treeDigest([{ path: "a", size: 1, sha256: "y" }]),
    );
  });
});

describe("references between skills", () => {
  test.each(["skills/a", "."])("missing in-folder links warn and stay unresolved at %s", (path) => {
    const { lock, warnings } = buildLock(
      [
        skill(
          "a",
          {
            "SKILL.md": "See [missing](notes/moved.md) and [present](notes/ok.md).",
            "notes/ok.md": "See [also missing](../gone.md).",
          },
          { source: { kind: "in-repo", root: "house", path } },
        ),
      ],
      { policy: { missing_skill_ref: "error", out_of_root_ref: "error" } },
    );
    expect(lock.skills["house/a"]?.unresolved_refs).toEqual(["../gone.md", "notes/moved.md"]);
    expect(lock.skills["house/a"]?.external_refs).toEqual([]);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain('"notes/moved.md" in SKILL.md');
    expect(warnings[1]).toContain('"../gone.md" in notes/ok.md');
  });

  test("a missing non-skill file in the same root warns and keeps its external reference", () => {
    const { lock, warnings } = buildLock(
      [skill("a", { "SKILL.md": "See [missing](../../gone.md)." })],
      { digestOf: () => null },
    );
    expect(lock.skills["house/a"]?.external_refs).toEqual([{ path: "gone.md", sha256: null }]);
    expect(warnings).toEqual(['house/a: referenced file "gone.md" was not found.']);
  });

  test("a missing file in another registered skill warns and keeps the skill edge", () => {
    const { lock, warnings } = buildLock([
      skill("a", { "SKILL.md": "See [missing](../b/gone.md)." }),
      skill("b", { "SKILL.md": "# b" }),
    ]);
    expect(lock.skills["house/a"]?.skill_refs).toEqual(["house/b"]);
    expect(warnings).toEqual([
      'house/a: "../b/gone.md" in SKILL.md is not in the locked files of "house/b".',
    ]);
  });

  test.each([".", "./", "skills/.."])(
    "a skill at %s keeps sibling references in its files and rejects links outside the root",
    (path) => {
      const rootSkill = skill(
        "root",
        {
          "README.md":
            "See [host](host.md), [mark](mark/README.md) and [social](../../social/SOCIAL.md).",
          "host.md": "Host notes.",
          "mark/README.md": "Mark notes.",
        },
        { source: { kind: "in-repo", root: "house", path }, entry: "README.md" },
      );
      const { lock, warnings } = buildLock([rootSkill]);
      const entry = lock.skills["house/root"];
      expect(entry?.external_refs).toEqual([]);
      expect(entry?.skill_refs).toEqual([]);
      expect(entry?.files.map((file) => file.path)).toEqual([
        "README.md",
        "host.md",
        "mark/README.md",
      ]);
      expect(entry?.unresolved_refs).toEqual(["../../social/SOCIAL.md"]);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain('points outside root "house"');
      expect(() =>
        buildLock([rootSkill], { policy: { missing_skill_ref: "warn", out_of_root_ref: "error" } }),
      ).toThrow(BungoError);
    },
  );

  const a = skill("a", {
    "SKILL.md":
      "See [b](../b/SKILL.md#part) and [the voice](../../social/voice.md) and [x](references/x.md).",
    "references/x.md": "x",
  });
  const b = skill("b", { "SKILL.md": "# b\nBack to [a](../a/SKILL.md)." });

  test("a link to another skill becomes an edge to that skill's own entry; its files are not inlined", () => {
    const { lock, warnings } = buildLock([a, b], {
      digestOf: (_root, path) => (path === "social/voice.md" ? "voice-digest" : null),
    });
    expect(lock.skills["house/a"]?.skill_refs).toEqual(["house/b"]);
    expect(lock.skills["house/b"]?.skill_refs).toEqual(["house/a"]);
    expect(lock.skills["house/a"]?.files.map((f) => f.path)).toEqual([
      "SKILL.md",
      "references/x.md",
    ]);
    expect(lock.skills["house/a"]?.external_refs).toEqual([
      { path: "social/voice.md", sha256: "voice-digest" },
    ]);
    expect(warnings).toEqual([]);
  });

  test("changing a referenced skill does not change the referring skill's digest", () => {
    const first = buildLock([a, b]).lock.skills["house/a"]?.tree_sha256;
    const second = buildLock([a, skill("b", { "SKILL.md": "# b rewritten" })]).lock.skills[
      "house/a"
    ]?.tree_sha256;
    expect(first).toBe(second);
  });

  test("a link to an unregistered skill, or outside every root, is a warning or an error by policy", () => {
    const stray = skill("c", {
      "SKILL.md": "See [gone](../gone/SKILL.md) and [far](../../../../elsewhere/notes.md).",
    });
    const warned = buildLock([stray]);
    expect(warned.warnings).toHaveLength(2);
    expect(warned.lock.skills["house/c"]?.unresolved_refs).toEqual([
      "../../../../elsewhere/notes.md",
      "../gone/SKILL.md",
    ]);
    expect(() =>
      buildLock([stray], { policy: { missing_skill_ref: "error", out_of_root_ref: "warn" } }),
    ).toThrow(BungoError);
    expect(() =>
      buildLock([stray], { policy: { missing_skill_ref: "warn", out_of_root_ref: "error" } }),
    ).toThrow(BungoError);
  });

  test("a name used in prose resolves through the alias table", () => {
    const named = skill("d", { "SKILL.md": "Follows shared `ih-principles` section 4." });
    const { lock } = buildLock([named, b], { nameAliases: { "ih-principles": "house/b" } });
    expect(lock.skills["house/d"]?.skill_refs).toEqual(["house/b"]);
    const missing = buildLock([named], {
      nameAliases: { "ih-principles": "shared/ih-principles" },
    });
    expect(missing.lock.skills["house/d"]?.unresolved_refs).toEqual(["ih-principles"]);
    expect(missing.warnings[0]).toContain("not registered");
  });

  test("links are found without anchors, schemes or absolute targets", () => {
    expect(
      scanRelativeLinks(
        "[a](../a/SKILL.md#x) [b](https://example.com) [c](#top) [d](/abs) [e](refs/e.md)",
      ),
    ).toEqual(["../a/SKILL.md", "refs/e.md"]);
  });

  test("closure follows edges; a missing referenced skill warns or errors by policy; a missing selected skill always errors", () => {
    const { lock } = buildLock([a, b]);
    expect(skillClosure(lock, ["house/a"])).toMatchObject({
      selected: ["house/a"],
      referenced: ["house/b"],
      missing: [],
    });
    const partial = {
      ...lock,
      skills: { "house/a": lock.skills["house/a"] as NonNullable<(typeof lock.skills)[string]> },
    };
    expect(skillClosure(partial, ["house/a"]).warnings[0]).toContain("house/b");
    expect(() =>
      skillClosure(
        { ...partial, policy: { missing_skill_ref: "error", out_of_root_ref: "warn" } },
        ["house/a"],
      ),
    ).toThrow(BungoError);
    expect(() => skillClosure(lock, ["house/zzz"])).toThrow(BungoError);
  });
});

describe("verifying a lock", () => {
  const a = skill("a", { "SKILL.md": "# a", "references/x.md": "x" });

  test("matching content has no drift", () => {
    expect(verifyLock(buildLock([a]).lock, [a])).toEqual([]);
  });

  test("a changed file, a missing folder and an unlocked skill are each reported", () => {
    const { lock } = buildLock([a]);
    const changed = skill("a", {
      "SKILL.md": "# a",
      "references/x.md": "changed",
      "references/new.md": "n",
    });
    expect(verifyLock(lock, [changed])).toEqual([
      expect.objectContaining({
        id: "house/a",
        kind: "tree_changed",
        detail: "Changed files: references/new.md, references/x.md",
      }),
    ]);
    expect(
      verifyLock(lock, [skill("a", { "SKILL.md": "# edited", "references/x.md": "x" })]).map(
        (d) => d.kind,
      ),
    ).toEqual(["entry_changed", "tree_changed"]);
    expect(verifyLock(lock, [])).toEqual([expect.objectContaining({ kind: "missing_source" })]);
    expect(verifyLock(lock, [a], ["house/a", "house/other"])).toEqual([
      expect.objectContaining({ id: "house/other", kind: "not_locked" }),
    ]);
  });

  test("a git source at another commit is drift even when the bytes match", () => {
    const at = (commit: string): ObservedSkill =>
      skill(
        "g",
        { "SKILL.md": "# g" },
        { source: { kind: "git", root: "shared", path: "g", commit } },
      );
    expect(verifyLock(buildLock([at("aaa")]).lock, [at("bbb")])).toEqual([
      expect.objectContaining({ kind: "source_changed" }),
    ]);
  });
});
