import { loadNodeModule } from "./runtime-compat";

type NodeFsModule = {
  appendFileSync(path: string, data: string): void;
  mkdirSync(path: string, options?: { recursive?: boolean }): void;
};

type NodeOsModule = {
  tmpdir(): string;
};

type NodePathModule = {
  dirname(path: string): string;
  join(...parts: string[]): string;
};

function getLogFilePath(): string | null {
  const os = loadNodeModule<NodeOsModule>(["os", "node:os"]);
  const path = loadNodeModule<NodePathModule>(["path", "node:path"]);
  if (!os?.tmpdir || !path?.join) {
    return null;
  }

  return path.join(os.tmpdir(), "obsidian-local-bridge-debug.log");
}

export function appendStartupDiagnostic(message: string, error?: unknown): void {
  try {
    const fs = loadNodeModule<NodeFsModule>(["fs", "node:fs"]);
    const path = loadNodeModule<NodePathModule>(["path", "node:path"]);
    const logFilePath = getLogFilePath();
    if (!fs?.appendFileSync || !path?.dirname || !fs.mkdirSync || !logFilePath) {
      return;
    }

    fs.mkdirSync(path.dirname(logFilePath), { recursive: true });
    const timestamp = new Date().toISOString();
    const serializedError =
      error instanceof Error ? `\n${error.name}: ${error.message}\n${error.stack ?? ""}` : error ? `\n${String(error)}` : "";
    fs.appendFileSync(logFilePath, `[${timestamp}] ${message}${serializedError}\n`);
  } catch {
    // Diagnostics must never break plugin loading.
  }
}
