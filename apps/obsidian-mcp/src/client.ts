import { getConfig, type ObsidianMcpConfig } from "./config.js";
import {
  formatIdentifier,
  isPathLikeIdentifier,
  matchesBasename,
  parseIdentifier,
  scopeFolder,
  scopeIdentifier,
  scopeNotePath,
  type NoteReference,
} from "./project-scope.js";

type BridgeResponse = {
  error?: {
    code: string;
    details?: unknown;
    message: string;
  };
  ok: boolean;
  result?: Record<string, unknown>;
};

type RequestPayload = Record<string, unknown>;

export class ObsidianBridgeClient {
  private readonly config: ObsidianMcpConfig;

  constructor(config: ObsidianMcpConfig = getConfig()) {
    this.config = config;
  }

  private async request(path: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(`${this.config.baseUrl}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${this.config.token}`,
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...(init.headers ?? {}),
        },
        signal: controller.signal,
      });

      const payload = (await response.json()) as BridgeResponse;
      if (!response.ok || !payload.ok || !payload.result) {
        const error = payload.error;
        throw new Error(
          error
            ? `Bridge request failed (${error.code}): ${error.message}`
            : `Bridge request failed (${response.status} ${response.statusText})`,
        );
      }

      return payload.result;
    } finally {
      clearTimeout(timer);
    }
  }

  private post(path: string, payload?: RequestPayload): Promise<Record<string, unknown>> {
    return this.request(path, {
      method: "POST",
      body: payload ? JSON.stringify(payload) : undefined,
    });
  }

  private getRequiredString(value: unknown, label: string): string {
    if (typeof value !== "string") {
      throw new Error(`${label} must be a string`);
    }

    return value;
  }

  private getScopedFolder(folder: unknown): string | undefined {
    return scopeFolder(typeof folder === "string" ? folder : undefined, this.config.projectRoot);
  }

  private getScopedNotePath(notePath: unknown): string {
    return scopeNotePath(this.getRequiredString(notePath, "Path"), this.config.projectRoot);
  }

  private async resolveScopedIdentifier(identifier: string): Promise<string> {
    if (!this.config.projectRoot) {
      return identifier;
    }

    if (isPathLikeIdentifier(identifier)) {
      return scopeIdentifier(identifier, this.config.projectRoot);
    }

    const { heading, note } = parseIdentifier(identifier);
    const result = await this.post("/v1/notes/search", {
      folder: this.getScopedFolder(undefined),
      limit: 200,
      query: note,
    });

    const matches = (Array.isArray(result.matches) ? result.matches : [])
      .flatMap((entry) => {
        if (typeof entry !== "object" || !entry || !("note" in entry)) {
          return [];
        }

        const noteValue = (entry as { note?: unknown }).note;
        if (typeof noteValue !== "object" || !noteValue) {
          return [];
        }

        const path = "path" in noteValue && typeof noteValue.path === "string" ? noteValue.path : undefined;
        if (!path) {
          return [];
        }

        const basename = "basename" in noteValue && typeof noteValue.basename === "string" ? noteValue.basename : undefined;
        const noteRef: NoteReference = { path, basename };
        return matchesBasename(noteRef, identifier) ? [noteRef] : [];
      });

    if (matches.length === 0) {
      throw new Error(`Scoped note not found inside ${this.config.projectRoot}: ${identifier}`);
    }

    const uniqueMatches = Array.from(new Map(matches.map((match) => [match.path.toLowerCase(), match])).values());
    if (uniqueMatches.length > 1) {
      throw new Error(`Scoped identifier is ambiguous inside ${this.config.projectRoot}: ${identifier}`);
    }

    return formatIdentifier(uniqueMatches[0].path, heading);
  }

  async getHealth(): Promise<Record<string, unknown>> {
    const result = await this.request("/health");
    return this.config.projectRoot ? { ...result, project_root: this.config.projectRoot } : result;
  }

  async listNotes(payload: RequestPayload): Promise<Record<string, unknown>> {
    return this.post("/v1/notes/list", {
      ...payload,
      folder: this.getScopedFolder(payload.folder),
    });
  }

  async resolveNote(identifier: string): Promise<Record<string, unknown>> {
    return this.post("/v1/notes/resolve", { identifier: await this.resolveScopedIdentifier(identifier) });
  }

  async readNote(identifier: string): Promise<Record<string, unknown>> {
    return this.post("/v1/notes/read", { identifier: await this.resolveScopedIdentifier(identifier) });
  }

  async searchNotes(payload: RequestPayload): Promise<Record<string, unknown>> {
    return this.post("/v1/notes/search", {
      ...payload,
      folder: this.getScopedFolder(payload.folder),
    });
  }

  async upsertNote(payload: RequestPayload): Promise<Record<string, unknown>> {
    return this.post("/v1/notes/upsert", {
      ...payload,
      path: this.getScopedNotePath(payload.path),
    });
  }

  async patchHeading(payload: RequestPayload): Promise<Record<string, unknown>> {
    return this.post("/v1/notes/patch-heading", {
      ...payload,
      identifier: await this.resolveScopedIdentifier(this.getRequiredString(payload.identifier, "Identifier")),
    });
  }

  async patchFrontmatter(payload: RequestPayload): Promise<Record<string, unknown>> {
    return this.post("/v1/notes/patch-frontmatter", {
      ...payload,
      identifier: await this.resolveScopedIdentifier(this.getRequiredString(payload.identifier, "Identifier")),
    });
  }
}
