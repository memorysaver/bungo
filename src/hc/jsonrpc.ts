/**
 * HcClient over a line transport: plain mode, one JSON-RPC 2.0 message per
 * line. Notifications on the same connection are ignored; bungo judges
 * completion from terminal state and the result file, not from events.
 */
import {
  type HcClient,
  type HcHello,
  HcRpcError,
  type HcRunParams,
  type HcRunResult,
  type HcTerminal,
  HcTransportError,
} from "./client.ts";

export interface LineTransport {
  send(line: string): void;
  onLine(handler: (line: string) => void): void;
  onClose(handler: (reason: string) => void): void;
  close(): Promise<void>;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function toTerminal(raw: unknown): HcTerminal {
  const t = record(raw);
  const status = record(t["status"]);
  const labels: Record<string, string> = {};
  for (const [key, value] of Object.entries(record(t["labels"]))) {
    if (typeof value === "string") labels[key] = value;
  }
  return {
    address: typeof t["address"] === "string" ? t["address"] : "",
    name: typeof t["name"] === "string" ? t["name"] : null,
    state: typeof t["state"] === "string" ? t["state"] : "unknown",
    status: typeof status["state"] === "string" ? status["state"] : null,
    turn: typeof t["turn"] === "number" ? t["turn"] : 0,
    labels,
    exit_code: typeof t["exit_code"] === "number" ? t["exit_code"] : null,
  };
}

export class JsonRpcHcClient implements HcClient {
  private readonly transport: LineTransport;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  private closed: string | null = null;

  constructor(transport: LineTransport) {
    this.transport = transport;
    transport.onLine((line) => this.handleLine(line));
    transport.onClose((reason) => {
      this.closed = reason;
      for (const waiter of this.pending.values())
        waiter.reject(new HcTransportError(`hc connection closed: ${reason}`));
      this.pending.clear();
    });
  }

  private handleLine(line: string): void {
    if (line.trim() === "") return;
    let message: Record<string, unknown>;
    try {
      message = record(JSON.parse(line));
    } catch {
      return;
    }
    const id = message["id"];
    if (typeof id !== "number") return;
    const waiter = this.pending.get(id);
    if (!waiter) return;
    this.pending.delete(id);
    if (message["error"] !== undefined) {
      const error = record(message["error"]);
      const kind = record(error["data"])["kind"];
      waiter.reject(
        new HcRpcError(
          typeof kind === "string" ? kind : "unknown",
          typeof error["code"] === "number" ? error["code"] : 0,
          typeof error["message"] === "string" ? error["message"] : "hc error",
        ),
      );
      return;
    }
    waiter.resolve(message["result"]);
  }

  private call(method: string, params: Record<string, unknown>): Promise<unknown> {
    if (this.closed !== null)
      return Promise.reject(new HcTransportError(`hc connection closed: ${this.closed}`));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.transport.send(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
      } catch (error) {
        this.pending.delete(id);
        reject(new HcTransportError(error instanceof Error ? error.message : String(error)));
      }
    });
  }

  async hello(): Promise<HcHello> {
    const result = record(await this.call("hello", { generation: 1, framed: false }));
    const methods = Array.isArray(result["methods"])
      ? result["methods"].filter((m) => typeof m === "string")
      : [];
    const coreId = record(result["core"])["id"];
    return {
      version: typeof result["version"] === "string" ? result["version"] : "unknown",
      generation: typeof result["generation"] === "number" ? result["generation"] : 0,
      core_id: typeof coreId === "string" ? coreId : null,
      methods,
    };
  }

  async run(params: HcRunParams): Promise<HcRunResult> {
    const raw = await this.call("terminal.run", {
      argv: params.argv,
      cwd: params.cwd,
      name: params.name,
      labels: params.labels,
      env: params.env,
      wait: false,
      no_parent: true,
      keep: false,
      rm: false,
    });
    const first = record(raw)["first_message"];
    const fm = record(first);
    return {
      ...toTerminal(raw),
      first_message:
        first === null || first === undefined
          ? null
          : {
              sent: fm["sent"] === true,
              started: typeof fm["started"] === "boolean" ? fm["started"] : null,
              turn: typeof fm["turn"] === "number" ? fm["turn"] : null,
            },
    };
  }

  async get(address: string): Promise<HcTerminal> {
    return toTerminal(await this.call("terminal.get", { terminal: address }));
  }

  async list(labels: Record<string, string>): Promise<HcTerminal[]> {
    const result = record(await this.call("terminal.list", { all: true, labels }));
    const terminals = Array.isArray(result["terminals"]) ? result["terminals"] : [];
    return terminals.map(toTerminal);
  }

  async read(address: string, lines: number): Promise<{ text: string; complete: boolean }> {
    const result = record(await this.call("terminal.read", { terminal: address, lines }));
    return {
      text: typeof result["text"] === "string" ? result["text"] : "",
      complete: result["complete"] === true,
    };
  }

  async keys(address: string, keys: string[]): Promise<void> {
    await this.call("terminal.keys", { terminal: address, keys });
  }

  async interrupt(address: string): Promise<void> {
    await this.call("terminal.interrupt", { terminal: address });
  }

  async kill(address: string): Promise<void> {
    await this.call("terminal.kill", { terminal: address });
  }

  async close(): Promise<void> {
    await this.transport.close();
  }
}
