/**
 * Small process helpers used by the release command.
 *
 * Everything is spawned in its own process group so Ctrl+C / aborts also stop
 * Gradle daemons and xcodebuild children instead of leaving them behind.
 */

import { spawn } from "node:child_process";

/** Matches ANSI CSI sequences and OSC hyperlinks emitted by CLI tools. */
const ANSI_PATTERN =
  /\u001b\][^\u0007]*(?:\u0007|\u001b\\)|\u001b\[[0-9;?]*[ -/]*[@-~]/g;

/**
 * Strips ANSI escape sequences and terminal hyperlinks from a string.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function stripAnsi(value) {
  return String(value ?? "").replace(ANSI_PATTERN, "");
}

/** Error raised when a spawned child process fails, times out, or is aborted. */
export class CommandError extends Error {
  constructor(message, { command, code, signal, tail } = {}) {
    super(message);
    this.name = "CommandError";
    this.command = command;
    this.code = code;
    this.signal = signal;
    this.tail = tail ?? [];
  }
}

/**
 * Runs a command, streaming parsed output lines to `onLine`.
 *
 * @param {object} options
 * @param {string} options.command
 * @param {string[]} options.args
 * @param {string} [options.cwd]
 * @param {Record<string, string|undefined>} [options.env]
 * @param {(line: string, stream: "stdout"|"stderr") => void} [options.onLine]
 * @param {(line: string) => void} [options.onLog]  called with every cleaned line (log file)
 * @param {AbortSignal} [options.signal]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<void>}
 */
export function runStreaming({
  command,
  args = [],
  cwd,
  env,
  onLine,
  onLog,
  signal,
  timeoutMs,
}) {
  return new Promise((resolve, reject) => {
    const printable = [command, ...args].join(" ");
    let child;
    try {
      child = spawn(command, args, {
        cwd,
        env: { ...process.env, ...env },
        stdio: ["ignore", "pipe", "pipe"],
        detached: process.platform !== "win32",
      });
    } catch (error) {
      reject(
        new CommandError(`Não consegui executar "${command}".`, {
          command: printable,
          tail: [error.message],
        })
      );
      return;
    }

    const tail = [];
    const remember = (line) => {
      if (!line) return;
      tail.push(line);
      if (tail.length > 60) tail.shift();
    };

    let finished = false;
    let timedOut = false;
    let aborted = false;
    let timeoutHandle = null;

    const cleanup = () => {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      signal?.removeEventListener("abort", onAbort);
    };

    const killTree = (sig = "SIGTERM") => {
      if (!child.pid) return;
      try {
        if (process.platform === "win32") child.kill(sig);
        else process.kill(-child.pid, sig);
      } catch {
        try {
          child.kill(sig);
        } catch {
          /** Ignore errors when the process has already exited. */
        }
      }
    };

    const onAbort = () => {
      aborted = true;
      killTree("SIGTERM");
      setTimeout(() => killTree("SIGKILL"), 4000).unref?.();
    };

    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }

    if (timeoutMs && timeoutMs > 0) {
      timeoutHandle = setTimeout(() => {
        timedOut = true;
        killTree("SIGTERM");
        setTimeout(() => killTree("SIGKILL"), 4000).unref?.();
      }, timeoutMs);
      timeoutHandle.unref?.();
    }

    const attach = (stream, name) => {
      let buffer = "";
      stream.setEncoding("utf8");
      stream.on("data", (chunk) => {
        buffer += chunk;
        let index;
        /** Splits on CR, LF, and CRLF so terminal progress rewrites are handled cleanly. */
        while ((index = buffer.search(/\r\n|\n|\r/)) !== -1) {
          const rawLine = buffer.slice(0, index);
          buffer = buffer.slice(
            index + (buffer.startsWith("\r\n", index) ? 2 : 1)
          );
          const line = stripAnsi(rawLine).replace(/\s+$/, "");
          if (!line) continue;
          onLog?.(line);
          remember(line);
          onLine?.(line, name);
        }
      });
      stream.on("end", () => {
        const line = stripAnsi(buffer).trim();
        if (line) {
          onLog?.(line);
          remember(line);
          onLine?.(line, name);
        }
      });
    };

    attach(child.stdout, "stdout");
    attach(child.stderr, "stderr");

    child.on("error", (error) => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(
        new CommandError(
          error.code === "ENOENT"
            ? `Comando não encontrado: ${command}`
            : `Falha ao executar ${command}: ${error.message}`,
          { command: printable, tail }
        )
      );
    });

    child.on("close", (code, sig) => {
      if (finished) return;
      finished = true;
      cleanup();

      if (aborted) {
        reject(
          new CommandError("Operação cancelada.", {
            command: printable,
            code,
            signal: sig,
            tail,
          })
        );
        return;
      }
      if (timedOut) {
        reject(
          new CommandError(
            `Timeout ao executar ${command} (${Math.round(timeoutMs / 1000)}s).`,
            { command: printable, code, signal: sig, tail }
          )
        );
        return;
      }
      if (code === 0) {
        resolve();
        return;
      }
      reject(
        new CommandError(`${command} terminou com código ${code}.`, {
          command: printable,
          code,
          signal: sig,
          tail,
        })
      );
    });
  });
}

/**
 * Runs a command and returns its output. Use only for short commands.
 */
export async function runCapture({
  command,
  args = [],
  cwd,
  env,
  timeoutMs = 120_000,
  allowFailure = false,
}) {
  let stdout = "";
  let stderr = "";
  try {
    await runStreaming({
      command,
      args,
      cwd,
      env,
      timeoutMs,
      onLine: (line, stream) => {
        if (stream === "stdout") stdout += `${line}\n`;
        else stderr += `${line}\n`;
      },
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    if (allowFailure) {
      return { code: error.code ?? 1, stdout, stderr, error };
    }
    throw error;
  }
}

/**
 * Picks the most relevant error lines from the tail, preserving up to 2 lines
 * of preceding context (e.g. EAS quota messages before `Error: GraphQL request failed.`)
 * so the real root cause is never hidden.
 */
export function summarizeFailure(tail = []) {
  const pattern =
    /error|erro|failed|falhou|exception|cannot|não foi possível|invalid|denied|free plan|local builds|quota|limit|reset in|patch-package|ARCHIVE FAILED|GraphQL/i;
  const indices = new Set();
  for (let i = 0; i < tail.length; i++) {
    if (pattern.test(tail[i])) {
      if (i >= 2) indices.add(i - 2);
      if (i >= 1) indices.add(i - 1);
      indices.add(i);
    }
  }
  const candidates =
    indices.size > 0
      ? [...indices].sort((a, b) => a - b).map((idx) => tail[idx])
      : tail;
  return candidates.slice(-8).join("\n");
}
