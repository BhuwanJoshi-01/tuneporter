import { spawn } from "node:child_process";

export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
}

/**
 * Injectable process runner. Tests pass a fake executor that never touches the network;
 * production uses `realExecutor`, which streams every output line as it arrives.
 */
export type Executor = (
  command: string,
  args: readonly string[],
  onLine: (line: string) => void,
) => Promise<CommandResult>;

export function createLineSink(onLine: (line: string) => void): {
  feed: (chunk: Buffer) => void;
  flush: () => void;
} {
  let buffer = "";
  return {
    feed(chunk: Buffer): void {
      buffer += chunk.toString("utf8");
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) onLine(line);
    },
    flush(): void {
      if (buffer.trim().length > 0) onLine(buffer);
      buffer = "";
    },
  };
}

export const realExecutor: Executor = (command, args, onLine) =>
  new Promise<CommandResult>((resolve, reject) => {
    const child = spawn(command, [...args], {
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });
    let stdout = "";
    let stderr = "";
    const out = createLineSink((line) => {
      stdout += `${line}\n`;
      onLine(line);
    });
    const err = createLineSink((line) => {
      stderr += `${line}\n`;
      onLine(line);
    });
    child.stdout?.on("data", (chunk: Buffer) => out.feed(chunk));
    child.stderr?.on("data", (chunk: Buffer) => err.feed(chunk));
    child.once("error", reject);
    child.once("close", (code) => {
      out.flush();
      err.flush();
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
