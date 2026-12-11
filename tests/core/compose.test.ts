import { describe, expect, test } from "vite-plus/test";
import {
  addedGatesFor,
  composeRules,
  invocationLayer,
  type LayerRules,
  parseLayer,
  resolveScriptType,
} from "../../src/core/compose.ts";
import { BungoError } from "../../src/core/errors.ts";

function layer(kind: LayerRules["layer"], rest: Partial<LayerRules> = {}): LayerRules {
  return { schema: "bungo-layer/v1", layer: kind, id: `${kind}-1`, ...rest };
}

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof BungoError) return error.code;
    throw error;
  }
  return "no error";
}

describe("three-axis composition", () => {
  test("lists are unions across layers and scopes, in first-seen order, with provenance", () => {
    const layers = [
      layer("shared", {
        skills: { principles: ["p/unslop"], route: ["r/pipeline"] },
        stages: {
          copy: {
            skills: { route: ["r/copy-draft"] },
            roles: { writer: { skills: { principles: ["p/title"] } } },
          },
        },
      }),
      layer("brand", { skills: { style: ["s/voice"], principles: ["p/unslop"] } }),
      layer("series", { stages: { copy: { skills: { style: ["s/short-format"] } } } }),
      layer("story", {
        stages: { copy: { roles: { writer: { skills: { route: ["r/extra"] } } } } },
      }),
    ];
    const out = composeRules(layers, "copy", "writer");
    expect(out.skills.map((s) => `${s.axis}:${s.id}`)).toEqual([
      "route:r/pipeline",
      "principles:p/unslop",
      "route:r/copy-draft",
      "principles:p/title",
      "style:s/voice",
      "style:s/short-format",
      "route:r/extra",
    ]);
    expect(out.skills.find((s) => s.id === "p/unslop")?.provenance.map((p) => p.layer)).toEqual([
      "shared",
      "brand",
    ]);
  });

  test("role settings apply only to that role", () => {
    const layers = [
      layer("shared", {
        stages: {
          copy: {
            roles: {
              writer: { skills: { route: ["r/copy-draft"] } },
              reviewer: { skills: { route: ["r/review"] } },
            },
          },
        },
      }),
    ];
    expect(composeRules(layers, "copy", "writer").skills.map((s) => s.id)).toEqual([
      "r/copy-draft",
    ]);
    expect(composeRules(layers, "copy", "reviewer").skills.map((s) => s.id)).toEqual(["r/review"]);
  });

  test("a skill missing from a later layer is not removed", () => {
    const layers = [
      layer("shared", { skills: { principles: ["p/facts"] } }),
      layer("story", { skills: { style: ["s/voice"] } }),
    ];
    expect(composeRules(layers, "copy", "writer").skills.map((s) => s.id)).toEqual([
      "p/facts",
      "s/voice",
    ]);
  });

  test("removal needs skills_remove with a reason", () => {
    const layers = [
      layer("shared", { skills: { principles: ["p/a", "p/b"] } }),
      layer("series", {
        skills_remove: [{ id: "p/a", reason: "This series has no on-screen text." }],
      }),
    ];
    const out = composeRules(layers, "copy", "writer");
    expect(out.skills.map((s) => s.id)).toEqual(["p/b"]);
    expect(out.removed).toEqual([
      expect.objectContaining({
        id: "p/a",
        reason: "This series has no on-screen text.",
        applied: true,
      }),
    ]);
    expect(
      code(() =>
        parseLayer(
          {
            schema: "bungo-layer/v1",
            layer: "series",
            id: "x",
            skills_remove: [{ id: "p/a", reason: " " }],
          },
          "x",
        ),
      ),
    ).toBe("removal_needs_reason");
    expect(
      code(() =>
        parseLayer(
          { schema: "bungo-layer/v1", layer: "series", id: "x", skills_remove: [{ id: "p/a" }] },
          "x",
        ),
      ),
    ).toBe("removal_needs_reason");
  });

  test("a skill marked not removable cannot be removed", () => {
    const layers = [
      layer("shared", { skills: { principles: ["p/facts"] } }),
      layer("story", { skills_remove: [{ id: "p/facts", reason: "in a hurry" }] }),
    ];
    const locked = {
      "p/facts": { axis: "principles" as const, removable: false, tree_sha256: "a" },
    };
    expect(code(() => composeRules(layers, "copy", "writer", locked))).toBe("skill_not_removable");
  });

  test("the same skill with two digests is a conflict, not a choice", () => {
    const layers = [
      layer("shared", { skills: { principles: [{ id: "p/a", digest: "111" }] } }),
      layer("brand", { skills: { principles: [{ id: "p/a", digest: "222" }] } }),
    ];
    expect(code(() => composeRules(layers, "copy", "writer"))).toBe("skill_digest_conflict");
  });

  test("a pinned digest that differs from the lock is a conflict", () => {
    const layers = [layer("shared", { skills: { principles: [{ id: "p/a", digest: "111" }] } })];
    expect(
      code(() =>
        composeRules(layers, "copy", "writer", {
          "p/a": { axis: "principles", removable: true, tree_sha256: "999" },
        }),
      ),
    ).toBe("skill_digest_conflict");
  });

  test("a skill on two axes, or on a different axis than the lock says, is a conflict", () => {
    const twice = [
      layer("shared", { skills: { principles: ["x/a"] } }),
      layer("brand", { skills: { style: ["x/a"] } }),
    ];
    expect(code(() => composeRules(twice, "copy", "writer"))).toBe("skill_axis_conflict");
    const one = [layer("shared", { skills: { style: ["x/a"] } })];
    expect(
      code(() =>
        composeRules(one, "copy", "writer", {
          "x/a": { axis: "route", removable: true, tree_sha256: "1" },
        }),
      ),
    ).toBe("skill_axis_conflict");
  });

  test("hard rules only grow: adding is fine, redefining is an error", () => {
    const ok = [
      layer("shared", { hard_rules: [{ id: "h1", text: "A" }] }),
      layer("story", {
        hard_rules: [
          { id: "h2", text: "B" },
          { id: "h1", text: "A" },
        ],
      }),
    ];
    expect(composeRules(ok, "copy", "writer").hard_rules.map((r) => r.id)).toEqual(["h1", "h2"]);
    const bad = [
      layer("shared", { hard_rules: [{ id: "h1", text: "A" }] }),
      layer("story", { hard_rules: [{ id: "h1", text: "weaker" }] }),
    ];
    expect(code(() => composeRules(bad, "copy", "writer"))).toBe("hard_rule_conflict");
  });

  test("required gates only grow, and no key can turn independent review off", () => {
    const layers = [
      layer("shared", { required_gates: { copy: ["legal-check"] } }),
      layer("story", { required_gates: { copy: ["legal-check", "brand-check"] } }),
    ];
    expect(addedGatesFor(layers, "copy")).toEqual(["legal-check", "brand-check"]);
    for (const key of [
      "independent_review",
      "adopt_after_independent_review",
      "gates_remove",
      "required_gates_remove",
      "hard_rules_remove",
      "skip_review",
    ]) {
      expect(
        code(() =>
          parseLayer({ schema: "bungo-layer/v1", layer: "story", id: "x", [key]: false }, "x"),
        ),
      ).toBe("gate_cannot_be_weakened");
    }
    expect(
      code(() =>
        parseLayer(
          {
            schema: "bungo-layer/v1",
            layer: "story",
            id: "x",
            stages: { copy: { independent_review: false } },
          },
          "x",
        ),
      ),
    ).toBe("gate_cannot_be_weakened");
  });

  test("unknown stages, roles and role names that do not belong to the stage are config errors", () => {
    const base = { schema: "bungo-layer/v1", layer: "shared", id: "x" };
    expect(code(() => parseLayer({ ...base, stages: { S2: {} } }, "x"))).toBe("unknown_stage");
    expect(
      code(() => parseLayer({ ...base, stages: { copy: { roles: { research: {} } } } }, "x")),
    ).toBe("unknown_role");
    expect(
      code(() => parseLayer({ ...base, stages: { outline: { roles: { recommender: {} } } } }, "x")),
    ).toBe("unknown_role");
    expect(
      code(() =>
        parseLayer(
          { ...base, routing: { research: { kind: "codex", model: "m", effort: "medium" } } },
          "x",
        ),
      ),
    ).toBe("unknown_role");
    expect(
      code(() =>
        parseLayer(
          {
            ...base,
            routing: { "copy.researcher": { kind: "codex", model: "m", effort: "medium" } },
          },
          "x",
        ),
      ),
    ).toBe("no error");
  });

  test("routing is a value: the most specific, latest layer wins", () => {
    const layers = [
      layer("shared", { routing: { writer: { kind: "claude", model: "a", effort: "high" } } }),
      layer("brand", {
        routing: { "copy.writer": { kind: "agy", model: "b", effort: "model-encoded" } },
      }),
    ];
    expect(composeRules(layers, "copy", "writer").route).toMatchObject({ kind: "agy", model: "b" });
    expect(composeRules(layers, "script", "writer").route).toMatchObject({
      kind: "claude",
      model: "a",
    });
    expect(composeRules(layers, "copy", "reviewer").route).toBeUndefined();
  });

  test("permission_mode is carried by a route when named, and an unknown value is refused", () => {
    const base = { schema: "bungo-layer/v1", layer: "shared", id: "x" };
    expect(
      code(() =>
        parseLayer(
          {
            ...base,
            routing: {
              "copy.writer": {
                kind: "claude",
                model: "m",
                effort: "high",
                permission_mode: "bogus",
              },
            },
          },
          "x",
        ),
      ),
    ).toBe("invalid_layer");
    const layers = [
      layer("shared", {
        routing: {
          "copy.writer": {
            kind: "claude",
            model: "a",
            effort: "high",
            permission_mode: "bypassPermissions",
          },
        },
      }),
    ];
    expect(composeRules(layers, "copy", "writer").route).toMatchObject({
      kind: "claude",
      permission_mode: "bypassPermissions",
    });
    // A route that names none carries no permission_mode; the host resolves auto.
    const plain = [
      layer("shared", {
        routing: { "copy.writer": { kind: "claude", model: "a", effort: "high" } },
      }),
    ];
    expect(composeRules(plain, "copy", "writer").route?.permission_mode).toBeUndefined();
  });

  test("layers must come once each, outside in", () => {
    expect(code(() => composeRules([layer("brand"), layer("shared")], "copy", "writer"))).toBe(
      "layer_order",
    );
    expect(code(() => composeRules([layer("shared"), layer("shared")], "copy", "writer"))).toBe(
      "layer_order",
    );
  });

  test("--with adds for one role and can never remove", () => {
    const extra = invocationLayer(["principles=p/extra"], "copy", "writer") as LayerRules;
    const out = composeRules(
      [layer("shared", { skills: { principles: ["p/facts"] } }), extra],
      "copy",
      "writer",
    );
    expect(out.skills.map((s) => s.id)).toEqual(["p/facts", "p/extra"]);
    expect(code(() => invocationLayer(["tone=x"], "copy", "writer"))).toBe("invalid_with");
    expect(code(() => invocationLayer(["principles"], "copy", "writer"))).toBe("invalid_with");
    expect(
      code(() =>
        parseLayer(
          {
            schema: "bungo-layer/v1",
            layer: "invocation",
            id: "cli",
            skills_remove: [{ id: "p/facts", reason: "x" }],
          },
          "x",
        ),
      ),
    ).toBe("invocation_cannot_remove");
  });

  test("the composition digest changes when a locked skill's content changes", () => {
    const layers = [layer("shared", { skills: { principles: ["p/a"] } })];
    const a = composeRules(layers, "copy", "writer", {
      "p/a": { axis: "principles", removable: true, tree_sha256: "1" },
    }).sha256;
    const b = composeRules(layers, "copy", "writer", {
      "p/a": { axis: "principles", removable: true, tree_sha256: "2" },
    }).sha256;
    expect(a).not.toBe(b);
  });
});

describe("script type pairings (D-45)", () => {
  test("routes resolve latest-layer-wins, lists union, and the digest follows the models", () => {
    const layers = [
      layer("shared", {
        script_types: {
          screenplay: {
            writer: { kind: "agy", model: "writer-model", effort: "high" },
            cinematographer: { kind: "claude", model: "camera-model", effort: "high" },
            vfx_techniques: ["layered-parallax"],
            reference_images: ["refs/opening.png"],
          },
        },
      }),
      layer("brand", {
        script_types: {
          screenplay: {
            reviewer: { kind: "claude", model: "review-model", effort: "high" },
            vfx_techniques: ["rack-focus", "layered-parallax"],
          },
        },
      }),
    ];
    const pairing = resolveScriptType(layers, "screenplay");
    expect(pairing?.writer?.model).toBe("writer-model");
    expect(pairing?.cinematographer?.model).toBe("camera-model");
    expect(pairing?.reviewer?.model).toBe("review-model");
    expect(pairing?.vfx_techniques).toEqual(["layered-parallax", "rack-focus"]);
    expect(pairing?.reference_images).toEqual(["refs/opening.png"]);
    expect(resolveScriptType(layers, "narration-script")).toBeNull();
    const changed = resolveScriptType(
      [
        ...layers,
        layer("story", {
          script_types: {
            screenplay: {
              cinematographer: { kind: "claude", model: "other-camera", effort: "high" },
            },
          },
        }),
      ],
      "screenplay",
    );
    expect(changed?.cinematographer?.model).toBe("other-camera");
    expect(changed?.digest).not.toBe(pairing?.digest);
  });

  test("a shot book resolves latest path wins, kinds union, digest follows it (D-50)", () => {
    const layers = [
      layer("shared", {
        script_types: {
          screenplay: {
            cinematographer: { kind: "claude", model: "camera-model", effort: "high" },
            shot_book: { lock_cards: "rules/cards.json", transition_kinds: ["continuous-move"] },
          },
        },
      }),
      layer("brand", {
        script_types: {
          screenplay: {
            shot_book: { lock_cards: "rules/cards-v2.json", transition_kinds: ["match-cut"] },
          },
        },
      }),
    ];
    const pairing = resolveScriptType(layers, "screenplay");
    expect(pairing?.shot_book).toEqual({
      lock_cards: "rules/cards-v2.json",
      transition_kinds: ["continuous-move", "match-cut"],
    });
    const without = resolveScriptType([layers[0] as never], "screenplay");
    expect(without?.digest).not.toBe(pairing?.digest);
    expect(
      code(() =>
        parseLayer(
          {
            schema: "bungo-layer/v1",
            layer: "shared",
            id: "shared",
            script_types: { screenplay: { shot_book: { transition_kinds: ["cut"] } } },
          },
          "shared.json",
        ),
      ),
    ).toBe("invalid_layer");
  });

  test("a pairing with an unknown key or a route missing its model is refused", () => {
    expect(
      code(() =>
        parseLayer(
          {
            schema: "bungo-layer/v1",
            layer: "shared",
            id: "shared",
            script_types: {
              screenplay: { director: { kind: "claude", model: "m", effort: "high" } },
            },
          },
          "shared.json",
        ),
      ),
    ).toBe("invalid_layer");
    expect(
      code(() =>
        parseLayer(
          {
            schema: "bungo-layer/v1",
            layer: "shared",
            id: "shared",
            script_types: { screenplay: { cinematographer: { kind: "claude", effort: "high" } } },
          },
          "shared.json",
        ),
      ),
    ).toBe("invalid_layer");
  });
});
