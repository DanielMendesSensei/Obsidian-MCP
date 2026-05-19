import { normalizeProjectRoot } from "./project-scope.js";

export type ObsidianMcpConfig = {
  baseUrl: string;
  projectRoot?: string;
  token: string;
  timeoutMs: number;
};

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, "");
}

export function getConfig(env: NodeJS.ProcessEnv = process.env): ObsidianMcpConfig {
  const baseUrl = env.OBSIDIAN_BRIDGE_BASE_URL?.trim();
  const token = env.OBSIDIAN_BRIDGE_TOKEN?.trim();
  const timeoutMs = Number.parseInt(env.OBSIDIAN_BRIDGE_TIMEOUT_MS ?? "10000", 10);
  const projectRoot = env.OBSIDIAN_BRIDGE_PROJECT_ROOT?.trim() || env.OBSIDIAN_PROJECT_ROOT?.trim();

  if (!baseUrl) {
    throw new Error("Missing OBSIDIAN_BRIDGE_BASE_URL");
  }

  if (!token) {
    throw new Error("Missing OBSIDIAN_BRIDGE_TOKEN");
  }

  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000) {
    throw new Error("OBSIDIAN_BRIDGE_TIMEOUT_MS must be an integer >= 1000");
  }

  let normalizedProjectRoot: string | undefined;
  try {
    normalizedProjectRoot = normalizeProjectRoot(projectRoot);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid project root";
    throw new Error(message.replace("OBSIDIAN_BRIDGE_PROJECT_ROOT", "OBSIDIAN_BRIDGE_PROJECT_ROOT / OBSIDIAN_PROJECT_ROOT"));
  }

  return {
    baseUrl: normalizeBaseUrl(baseUrl),
    projectRoot: normalizedProjectRoot,
    token,
    timeoutMs,
  };
}
