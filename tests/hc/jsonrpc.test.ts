import { describe, expect, test } from "vite-plus/test";
import {
  adapterFor,
  HEADLESS_FLAGS,
  MODEL_ENCODED,
  resolvePermissionMode,
  TRUST_PROMPT_TEXTS,
} from "../../src/adapters/index.ts";
import { BungoError } from "../../src/core/errors.ts";
import { HcRpcError, HcTransportError } from "../../src/hc/client.ts";
import { JsonRpcHcClient, type LineTransport } from "../../src/hc/jsonrpc.ts";

/** An in-memory transport. No hc process is started by any test. */
class FakeTransport implements LineTransport {
  sent: Record<string, unknown>[] = [];
  private lines: ((line: string) => void)[] = [];
  private closes: ((reason: string) => void)[] = [];
  reply: (message: Record<string, unknown>) => unknown = () => ({});

  send(line: string): void {
    const message = JSON.parse(line) as Record<string, unknown>;
    this.sent.push(message);
    const result = this.reply(message);
    if (result === undefined) return;
    queueMicrotask(() =>
      this.push(JSON.stringify({ jsonrpc: "2.0", id: message["id"], ...(result as object) })),
    );
  }
  push(line: string): void {
    for (const handler of this.lines) handler(line);
  }
  drop(reason: string): void {
    for (const handler of this.closes) handler(reason);
  }
  onLine(handler: (line: string) => void): void {
    this.lines.push(handler);
  }
  onClose(handler: (reason: string) => void): void {
    this.closes.push(handler);
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
}

describe("hc client over stdio JSON-RPC", () => {
  test("hello negotiates plain mode, generation 1 (an older 0.1.21 core)", async () => {
    const transport = new FakeTransport();
    transport.reply = () => ({
      result: {
        generation: 1,
        version: "0.1.21",
        core: { id: "core-1" },
        framed: false,
        methods: ["hello", "terminal.run"],
        features: [],
      },
    });
    const hello = await new JsonRpcHcClient(transport).hello();
    expect(transport.sent[0]).toMatchObject({
      jsonrpc: "2.0",
      id: 1,
      method: "hello",
      params: { generation: 1, framed: false },
    });
    expect(hello).toEqual({
      version: "0.1.21",
      generation: 1,
      core_id: "core-1",
      methods: ["hello", "terminal.run"],
    });
  });

  test("run starts a background terminal that is neither kept nor tied to a parent", async () => {
    const transport = new FakeTransport();
    transport.reply = () => ({
      result: {
        address: "t7",
        name: "n",
        state: "live",
        turn: 0,
        labels: { bungo_run: "r" },
        status: { state: "working" },
        first_message: { sent: true, started: true, turn: 0 },
      },
    });
    const result = await new JsonRpcHcClient(transport).run({
      argv: ["agent", "hi"],
      cwd: "run-dir",
      name: "n",
      labels: { bungo_run: "r" },
      env: { A: "" },
    });
    expect(transport.sent[0]).toMatchObject({
      method: "terminal.run",
      params: {
        argv: ["agent", "hi"],
        cwd: "run-dir",
        name: "n",
        labels: { bungo_run: "r" },
        env: { A: "" },
        wait: false,
        no_parent: true,
        keep: false,
        rm: false,
      },
    });
    expect(result).toMatchObject({
      address: "t7",
      state: "live",
      status: "working",
      first_message: { sent: true, started: true, turn: 0 },
    });
  });

  test("list asks for finished terminals too and filters by label; get reads one", async () => {
    const transport = new FakeTransport();
    transport.reply = (m) =>
      m["method"] === "terminal.list"
        ? {
            result: {
              terminals: [{ address: "t1", state: "finished", labels: {}, turn: 3 }],
              hidden_finished: 0,
              machines: [],
            },
          }
        : { result: { address: "t1", state: "live", labels: {}, turn: 2, status: null } };
    const client = new JsonRpcHcClient(transport);
    expect(await client.list({ bungo_attempt: "a" })).toEqual([
      expect.objectContaining({ address: "t1", state: "finished", turn: 3, status: null }),
    ]);
    expect(transport.sent[0]).toMatchObject({
      params: { all: true, labels: { bungo_attempt: "a" } },
    });
    expect(await client.get("t1")).toMatchObject({ address: "t1", turn: 2, status: null });
  });

  test("an hc error carries its stable kind", async () => {
    const transport = new FakeTransport();
    transport.reply = () => ({
      error: { code: -32000, message: "name already used", data: { kind: "name_taken" } },
    });
    const error = await new JsonRpcHcClient(transport).get("t1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HcRpcError);
    expect((error as HcRpcError).kind).toBe("name_taken");
  });

  test("hello from hc 0.1.23: generation 1, the version as it says it; extra methods and features are ignored", async () => {
    const transport = new FakeTransport();
    transport.reply = () => ({
      result: {
        generation: 1,
        version: "0.1.23",
        core: { id: "core-2", name: "box" },
        framed: false,
        methods: [
          "hello",
          "terminal.run",
          "terminal.get",
          "terminal.list",
          "terminal.read",
          "terminal.keys",
          "terminal.kill",
          "terminal.wait",
          "terminal.put_begin",
          "terminal.put_chunk",
          "terminal.put_abort",
          "terminal.put_finish",
        ],
        features: ["framed", "events", "put_chunks", "restart_environment"],
        keeps_running_after_logout: null,
      },
    });
    const hello = await new JsonRpcHcClient(transport).hello();
    expect(hello.version).toBe("0.1.23");
    expect(hello.generation).toBe(1);
    expect(hello.core_id).toBe("core-2");
    expect(hello.methods).toContain("terminal.put_chunk");
  });

  test("hc 0.1.23's error kinds: unavailable (-32000) and an internal error (-32603) keep their kind and code", async () => {
    const transport = new FakeTransport();
    const client = new JsonRpcHcClient(transport);
    transport.reply = () => ({
      error: { code: -32000, message: "terminal is recovering", data: { kind: "unavailable" } },
    });
    const unavailable = (await client.get("t1").catch((e: unknown) => e)) as HcRpcError;
    expect(unavailable).toBeInstanceOf(HcRpcError);
    expect([unavailable.kind, unavailable.rpcCode]).toEqual(["unavailable", -32000]);
    transport.reply = () => ({
      error: { code: -32603, message: "could not save the registry", data: { kind: "internal" } },
    });
    const internal = (await client
      .run({ argv: ["x"], cwd: ".", name: "n", labels: {}, env: {} })
      .catch((e: unknown) => e)) as HcRpcError;
    expect([internal.kind, internal.rpcCode]).toEqual(["internal", -32603]);
    transport.reply = () => ({ error: { code: -32603, message: "no kind" } });
    expect(((await client.list({}).catch((e: unknown) => e)) as HcRpcError).kind).toBe("unknown");
  });

  test("a connection that closes mid-call is a transport error, distinct from an hc answer", async () => {
    const transport = new FakeTransport();
    transport.reply = () => undefined;
    const client = new JsonRpcHcClient(transport);
    const pending = client
      .run({ argv: ["x"], cwd: ".", name: "n", labels: {}, env: {} })
      .catch((e: unknown) => e);
    transport.drop("exit 1");
    expect(await pending).toBeInstanceOf(HcTransportError);
    expect(await client.hello().catch((e: unknown) => e)).toBeInstanceOf(HcTransportError);
  });

  test("notifications and unrelated lines are ignored", async () => {
    const transport = new FakeTransport();
    transport.reply = () => {
      transport.push(JSON.stringify({ jsonrpc: "2.0", method: "event", params: { seq: 1 } }));
      transport.push("not json");
      return { result: { address: "t1", state: "live", labels: {}, turn: 0 } };
    };
    expect(await new JsonRpcHcClient(transport).get("t1")).toMatchObject({ address: "t1" });
  });
});

describe("agent adapters", () => {
  const launch = {
    model: "some-model",
    effort: "high",
    permissions: { sandbox: "agent-default" as const, network: false },
    firstMessage: "Read packet/prompt.md",
    cwd: "run-dir-of-this-run",
  };

  test("claude: no permission prompts, model and effort explicit, interactive, prompt as the first message after --", () => {
    // Default permission mode is auto, never silently bypass.
    expect(adapterFor("claude").buildArgv(launch)).toEqual([
      "claude",
      "--permission-mode",
      "auto",
      "--model",
      "some-model",
      "--effort",
      "high",
      "--",
      "Read packet/prompt.md",
    ]);
  });

  test("permission_mode is configurable per route, default auto, invalid refused", () => {
    expect(resolvePermissionMode(undefined)).toBe("auto");
    expect(resolvePermissionMode("acceptEdits")).toBe("acceptEdits");
    expect(resolvePermissionMode("bypassPermissions")).toBe("bypassPermissions");
    expect(() => resolvePermissionMode("bogus")).toThrow(/permission_mode/);
    expect(adapterFor("claude").buildArgv({ ...launch, permissionMode: "acceptEdits" })).toEqual([
      "claude",
      "--permission-mode",
      "acceptEdits",
      "--model",
      "some-model",
      "--effort",
      "high",
      "--",
      "Read packet/prompt.md",
    ]);
    // Bypass is explicit only: a route that names it gets the old argv.
    expect(
      adapterFor("claude").buildArgv({ ...launch, permissionMode: "bypassPermissions" }),
    ).toContain("--dangerously-skip-permissions");
    expect(
      adapterFor("codex").buildArgv({ ...launch, permissionMode: "bypassPermissions" }),
    ).toContain("--dangerously-bypass-approvals-and-sandbox");
    expect(
      adapterFor("agy").buildArgv({
        ...launch,
        effort: MODEL_ENCODED,
        permissionMode: "bypassPermissions",
      }),
    ).toContain("--dangerously-skip-permissions");
    expect(
      adapterFor("agy").buildArgv({
        ...launch,
        effort: MODEL_ENCODED,
        permissionMode: "acceptEdits",
      }),
    ).toEqual([
      "agy",
      "--mode",
      "accept-edits",
      "--settings",
      '{"trustedWorkspaces":["run-dir-of-this-run"],"permissions":{"allow":["command(*)"]}}',
      "--model",
      "some-model",
      "--output-format",
      "stream-json",
      "--print",
      "Read packet/prompt.md",
    ]);
  });

  test("codex: no daemon, effort as config, no approval prompts, search only when the role may use the network", () => {
    expect(adapterFor("codex").buildArgv(launch)).toEqual([
      "codex",
      "--no-daemon",
      "-m",
      "some-model",
      "-c",
      "model_reasoning_effort=high",
      "-s",
      "workspace-write",
      "-a",
      "never",
      "Read packet/prompt.md",
    ]);
    const argv = adapterFor("codex").buildArgv({
      ...launch,
      permissions: { sandbox: "workspace-write", network: true },
    });
    expect(argv).toEqual([
      "codex",
      "--no-daemon",
      "-m",
      "some-model",
      "-c",
      "model_reasoning_effort=high",
      "-s",
      "workspace-write",
      "-a",
      "never",
      "--search",
      "Read packet/prompt.md",
    ]);
  });

  test("agy: one prompt, non-interactive, the run dir trusted for this session only, effort carried by the model id", () => {
    expect(adapterFor("agy").buildArgv({ ...launch, effort: MODEL_ENCODED })).toEqual([
      "agy",
      "--mode",
      "auto",
      "--settings",
      '{"trustedWorkspaces":["run-dir-of-this-run"],"permissions":{"allow":["command(*)"]}}',
      "--model",
      "some-model",
      "--output-format",
      "stream-json",
      "--print",
      "Read packet/prompt.md",
    ]);
    expect(() => adapterFor("agy").buildArgv(launch)).toThrow(BungoError);
  });

  test("every adapter passes its CLI's own flag for running unattended; claude and agy declare the trust dialog the host may answer", () => {
    for (const kind of ["claude", "codex", "agy"]) {
      const adapter = adapterFor(kind);
      const argv = adapter.buildArgv({
        ...launch,
        effort: kind === "agy" ? MODEL_ENCODED : "high",
      });
      expect(argv, kind).toContain(adapter.unattendedFlag);
      // The default is auto, never silently bypass: no dangerously flag.
      expect(argv, kind).not.toContain("--dangerously-skip-permissions");
      expect(argv, kind).not.toContain("--dangerously-bypass-approvals-and-sandbox");
    }
    // Claude Code puts its cursor on "No, exit": plain enter would end the agent.
    expect(adapterFor("claude").trustDialog).toEqual({
      text: "trust this folder",
      option: "Yes, I trust this folder",
      cursor: "❯",
      move: ["down"],
      keys: ["enter"],
    });
    expect(adapterFor("agy").trustDialog).toEqual({
      text: "trust this folder",
      option: "Yes, I trust this folder",
      cursor: ">",
      move: ["down"],
      keys: ["enter"],
    });
    expect(adapterFor("codex").trustDialog).toBeUndefined();
  });

  test("claude is still started interactively, with no trust flag of its own: the dialog is answered on screen", () => {
    const argv = adapterFor("claude").buildArgv({ ...launch, effort: "high" });
    expect(argv).toEqual([
      "claude",
      "--permission-mode",
      "auto",
      "--model",
      launch.model,
      "--effort",
      "high",
      "--",
      launch.firstMessage,
    ]);
    for (const flag of HEADLESS_FLAGS) expect(argv).not.toContain(flag);
  });

  test("the known trust and permission dialogs include the ones claude, agy and codex show", () => {
    for (const text of ["trust this folder", "quick safety check", "do you trust the contents"])
      expect(TRUST_PROMPT_TEXTS).toContain(text);
    for (const text of TRUST_PROMPT_TEXTS) expect(text).toBe(text.toLowerCase());
  });

  test("no sandbox flag is emitted by default, and no adapter ever emits a one-shot mode", () => {
    for (const kind of ["claude"]) {
      const argv = adapterFor(kind).buildArgv({ ...launch, effort: "high" });
      expect(argv).not.toContain("-s");
      expect(argv).not.toContain("--sandbox");
      for (const flag of HEADLESS_FLAGS) expect(argv.slice(0, -1)).not.toContain(flag);
    }
    // Agy runs with --print by design (D-30): --prompt-interactive showed
    // a first-run onboarding picker nobody can press. It emits --print and
    // no other one-shot flag.
    const agyArgv = adapterFor("agy").buildArgv({ ...launch, effort: MODEL_ENCODED });
    expect(agyArgv).not.toContain("-s");
    expect(agyArgv).not.toContain("--sandbox");
    expect(agyArgv).toContain("--print");
    for (const flag of ["-p", "--prompt", "exec"]) expect(agyArgv).not.toContain(flag);
    // Codex auto runs sandboxed to the workspace: that is its -s flag.
    expect(adapterFor("codex").buildArgv(launch)).toContain("workspace-write");
  });

  test("an adapter never claims a sandbox it does not have, picks a model, or stands in for another agent", () => {
    expect(() =>
      adapterFor("claude").buildArgv({
        ...launch,
        permissions: { sandbox: "read-only", network: false },
      }),
    ).toThrow(/sandbox/);
    expect(() =>
      adapterFor("agy").buildArgv({
        ...launch,
        effort: MODEL_ENCODED,
        permissions: { sandbox: "workspace-write", network: false },
      }),
    ).toThrow(/sandbox/);
    expect(() => adapterFor("codex").buildArgv({ ...launch, model: " " })).toThrow(
      /model is required/,
    );
    expect(() => adapterFor("grok")).toThrow(/No adapter/);
  });

  test("each adapter says what its agent discovers on its own", () => {
    expect(adapterFor("claude").discovery.ancestorFiles).toContain("CLAUDE.md");
    expect(adapterFor("codex").discovery.ancestorFiles).toContain("AGENTS.md");
    expect(adapterFor("agy").discovery.ancestorDirs).toContain(".agents/skills");
  });
});
