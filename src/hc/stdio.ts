/**
 * Line transport over `hc connect`: stdin and stdout pipes, no shell.
 * Connecting may start the hc core, so nothing that is only a preview may
 * call this.
 */
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import type { LineTransport } from "./jsonrpc.ts";

export interface HcProcessConfig {
  /** Path or name of the hc executable. */
  executable: string;
  /** Arguments before nothing else; defaults to ["connect"]. */
  args?: string[];
}

export function connectHc(config: HcProcessConfig): LineTransport {
  const child = spawn(config.executable, config.args ?? ["connect"], {
    stdio: ["pipe", "pipe", "ignore"],
    shell: false,
  });
  const lineHandlers: ((line: string) => void)[] = [];
  const closeHandlers: ((reason: string) => void)[] = [];
  let closed = false;
  const fireClose = (reason: string): void => {
    if (closed) return;
    closed = true;
    for (const handler of closeHandlers) handler(reason);
  };
  createInterface({ input: child.stdout }).on("line", (line) => {
    for (const handler of lineHandlers) handler(line);
  });
  child.on("error", (error) => fireClose(error.message));
  child.on("exit", (code, signal) =>
    fireClose(signal ? `signal ${signal}` : `exit ${code ?? "unknown"}`),
  );
  child.stdin.on("error", (error) => fireClose(error.message));

  return {
    send(line: string): void {
      if (closed) throw new Error("hc connection is closed");
      child.stdin.write(`${line}\n`);
    },
    onLine(handler): void {
      lineHandlers.push(handler);
    },
    onClose(handler): void {
      closeHandlers.push(handler);
    },
    close(): Promise<void> {
      return new Promise((resolve) => {
        if (closed) {
          resolve();
          return;
        }
        child.once("exit", () => resolve());
        child.stdin.end();
      });
    },
  };
}
