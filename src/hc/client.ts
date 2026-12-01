/**
 * The part of hc that bungo uses, behind an interface. Tests use a fake.
 * hc opens terminals and reports their state; it never decides whether an
 * output is usable. "done" from hc only means the agent finished its turn.
 */

export interface HcTerminal {
  address: string;
  name: string | null;
  /** Lifecycle of the terminal's program, e.g. "live" or "finished". */
  state: string;
  /** Status the program reported about itself, when it reports any. */
  status: string | null;
  turn: number;
  labels: Record<string, string>;
  exit_code: number | null;
}

export interface HcRunParams {
  argv: string[];
  cwd: string;
  name: string;
  labels: Record<string, string>;
  env: Record<string, string>;
}

export interface HcRunResult extends HcTerminal {
  first_message: { sent: boolean; started: boolean | null; turn: number | null } | null;
}

export interface HcHello {
  version: string;
  generation: number;
  core_id: string | null;
  methods: string[];
}

export interface HcClient {
  hello(): Promise<HcHello>;
  run(params: HcRunParams): Promise<HcRunResult>;
  get(address: string): Promise<HcTerminal>;
  list(labels: Record<string, string>): Promise<HcTerminal[]>;
  read(address: string, lines: number): Promise<{ text: string; complete: boolean }>;
  /** Press named keys in a terminal, e.g. ["enter"]. */
  keys(address: string, keys: string[]): Promise<void>;
  interrupt(address: string): Promise<void>;
  kill(address: string): Promise<void>;
  close(): Promise<void>;
}

/**
 * Methods a run needs. A core that lacks one cannot be used; bungo does not
 * guess. `terminal.read` is how the host sees that an agent really started,
 * `terminal.keys` answers a folder-trust dialog, and `terminal.kill` ends an
 * agent the host gave up on, so none is left behind.
 */
export const REQUIRED_METHODS = [
  "hello",
  "terminal.run",
  "terminal.get",
  "terminal.list",
  "terminal.read",
  "terminal.keys",
  "terminal.kill",
] as const;

/** hc answered with a JSON-RPC error. `kind` is hc's stable `data.kind`. */
export class HcRpcError extends Error {
  readonly kind: string;
  readonly rpcCode: number;

  constructor(kind: string, rpcCode: number, message: string) {
    super(message);
    this.name = "HcRpcError";
    this.kind = kind;
    this.rpcCode = rpcCode;
  }
}

/**
 * The connection ended before an answer arrived. Whatever was sent may or may
 * not have happened: the caller must reconcile, never blindly resend.
 */
export class HcTransportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HcTransportError";
  }
}
