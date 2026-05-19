import type { IncomingMessage, Server, ServerResponse } from "http";

import type {
  BridgeService,
  ListNotesInput,
  PatchFrontmatterInput,
  PatchHeadingInput,
  SearchNotesInput,
  UpsertNoteInput,
} from "../lib/bridge-service";
import { asBridgeError, bridgeError } from "../lib/errors";
import { loadNodeModule } from "../lib/runtime-compat";

export type BridgeRuntimeConfig = {
  allowedClientCidrs: string[];
  host: string;
  port: number;
  token: string;
};

export type BridgeJsonResponse = {
  error?: {
    code: string;
    details?: unknown;
    message: string;
  };
  ok: boolean;
  result?: Record<string, unknown>;
};

export type BridgeDispatchInput = {
  body?: Record<string, unknown>;
  headers?: Record<string, string | undefined>;
  method: string;
  remoteAddress?: string;
  url: string;
};

export type BridgeDispatchResult = {
  payload: BridgeJsonResponse;
  statusCode: number;
};

function normalizeRemoteAddress(address: string | undefined): string {
  if (!address) {
    return "";
  }

  return address.startsWith("::ffff:") ? address.slice("::ffff:".length) : address;
}

function isLoopbackAddress(address: string | undefined): boolean {
  const normalized = normalizeRemoteAddress(address);
  return !normalized || normalized === "127.0.0.1" || normalized === "::1";
}

function parseIpv4(address: string): number | null {
  const segments = address.split(".");
  if (segments.length !== 4) {
    return null;
  }

  let value = 0;
  for (const segment of segments) {
    if (!/^\d+$/u.test(segment)) {
      return null;
    }

    const octet = Number.parseInt(segment, 10);
    if (octet < 0 || octet > 255) {
      return null;
    }

    value = (value << 8) | octet;
  }

  return value >>> 0;
}

function isAllowedByCidrs(address: string | undefined, cidrs: string[]): boolean {
  const normalized = normalizeRemoteAddress(address);
  if (!normalized) {
    return false;
  }

  const addressValue = parseIpv4(normalized);
  if (addressValue === null) {
    return false;
  }

  return cidrs.some((entry) => {
    const trimmed = entry.trim();
    if (!trimmed) {
      return false;
    }

    if (!trimmed.includes("/")) {
      return trimmed === normalized;
    }

    const [base, prefixText] = trimmed.split("/", 2);
    const prefix = Number.parseInt(prefixText, 10);
    const baseValue = parseIpv4(base);
    if (baseValue === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
      return false;
    }

    const mask = prefix === 0 ? 0 : ((0xffffffff << (32 - prefix)) >>> 0);
    return (addressValue & mask) === (baseValue & mask);
  });
}

function sendJson(response: ServerResponse, statusCode: number, payload: BridgeJsonResponse): void {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 1_000_000) {
      throw bridgeError("payload_too_large", 413, "Request body exceeded the 1MB limit");
    }
    chunks.push(buffer);
  }

  if (chunks.length === 0) {
    return {};
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
  } catch (error) {
    throw bridgeError("invalid_json", 400, "Request body must be valid JSON", error);
  }
}

function requireString(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== "string" || !value.trim()) {
    throw bridgeError("invalid_request", 400, `Field "${key}" must be a non-empty string`);
  }
  return value;
}

export class LocalBridgeServer {
  private server: Server | null = null;

  constructor(
    private readonly bridgeService: BridgeService,
    private readonly configProvider: () => BridgeRuntimeConfig,
  ) {}

  getBaseUrl(): string {
    const config = this.configProvider();
    return `http://${config.host}:${config.port}`;
  }

  async start(): Promise<void> {
    if (this.server) {
      return;
    }

    const config = this.configProvider();
    const httpModule = loadNodeModule<{ createServer: typeof import("http").createServer }>(["http", "node:http"]);
    if (!httpModule?.createServer) {
      throw new Error("The Obsidian runtime does not expose the Node HTTP module.");
    }

    this.server = httpModule.createServer((request, response) => {
      this.handleRequest(request, response).catch((error) => {
        const bridgeErrorValue = asBridgeError(error);
        sendJson(response, bridgeErrorValue.statusCode, {
          ok: false,
          error: {
            code: bridgeErrorValue.code,
            details: bridgeErrorValue.details,
            message: bridgeErrorValue.message,
          },
        });
      });
    });

    await new Promise<void>((resolve, reject) => {
      this.server?.once("error", reject);
            this.server?.listen(config.port, config.host, () => resolve());
        });
  }

  async stop(): Promise<void> {
    if (!this.server) {
      return;
    }

    const server = this.server;
    this.server = null;

    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  private assertAuthorized(headers: Record<string, string | undefined>, remoteAddress: string | undefined): void {
    const allowedCidrs = this.configProvider().allowedClientCidrs;
    if (!isLoopbackAddress(remoteAddress) && !isAllowedByCidrs(remoteAddress, allowedCidrs)) {
      throw bridgeError(
        "forbidden_origin",
        403,
        "Bridge accepts loopback connections only unless an explicit client CIDR allowlist is configured",
      );
    }

    const header = headers.authorization;
    const expected = `Bearer ${this.configProvider().token}`;
    if (!header || header !== expected) {
      throw bridgeError("unauthorized", 401, "Missing or invalid bridge token");
    }
  }

  async dispatch(input: BridgeDispatchInput): Promise<BridgeDispatchResult> {
    try {
      if (!input.url || !input.method) {
        throw bridgeError("invalid_request", 400, "Missing request metadata");
      }

      if (input.method === "GET" && input.url === "/health") {
        this.assertAuthorized(input.headers ?? {}, input.remoteAddress);
        const result = await this.bridgeService.execute(() => this.bridgeService.getHealth());
        return { statusCode: 200, payload: { ok: true, result } };
      }

      if (input.method !== "POST") {
        throw bridgeError("method_not_allowed", 405, `Unsupported method: ${input.method}`);
      }

      this.assertAuthorized(input.headers ?? {}, input.remoteAddress);
      const body = input.body ?? {};

      const routeHandlers: Record<string, () => Promise<Record<string, unknown>>> = {
        "/v1/notes/list": () => this.bridgeService.listNotes(body as ListNotesInput),
        "/v1/notes/resolve": () => this.bridgeService.resolveNote(requireString(body, "identifier")),
        "/v1/notes/read": () => this.bridgeService.readNote(requireString(body, "identifier")),
        "/v1/notes/search": () =>
          this.bridgeService.searchNotes({
            folder: typeof body.folder === "string" ? body.folder : undefined,
            limit: typeof body.limit === "number" ? body.limit : undefined,
            query: requireString(body, "query"),
          } as SearchNotesInput),
        "/v1/notes/upsert": () =>
          this.bridgeService.upsertNote({
            content: requireString(body, "content"),
            createFolders: Boolean(body.createFolders),
            path: requireString(body, "path"),
          } as UpsertNoteInput),
        "/v1/notes/patch-heading": () =>
          this.bridgeService.patchHeading({
            content: requireString(body, "content"),
            heading: requireString(body, "heading"),
            identifier: requireString(body, "identifier"),
            mode: body.mode === "append" ? "append" : "replace",
          } as PatchHeadingInput),
        "/v1/notes/patch-frontmatter": () =>
          this.bridgeService.patchFrontmatter({
            identifier: requireString(body, "identifier"),
            remove: Array.isArray(body.remove)
              ? body.remove.filter((value): value is string => typeof value === "string")
              : [],
            set:
              body.set && typeof body.set === "object" && !Array.isArray(body.set)
                ? (body.set as Record<string, unknown>)
                : {},
          } as PatchFrontmatterInput),
      };

      const handler = routeHandlers[input.url];
      if (!handler) {
        throw bridgeError("not_found", 404, `Unknown bridge route: ${input.url}`);
      }

      const result = await this.bridgeService.execute(handler);
      return { statusCode: 200, payload: { ok: true, result } };
    } catch (error) {
      const bridgeErrorValue = asBridgeError(error);
      return {
        statusCode: bridgeErrorValue.statusCode,
        payload: {
          ok: false,
          error: {
            code: bridgeErrorValue.code,
            details: bridgeErrorValue.details,
            message: bridgeErrorValue.message,
          },
        },
      };
    }
  }

  private async handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const payload = await this.dispatch({
      method: request.method ?? "",
      url: request.url ?? "",
      headers: {
        authorization: request.headers.authorization,
      },
      remoteAddress: request.socket.remoteAddress,
      body: request.method === "POST" ? await readJsonBody(request) : undefined,
    });
    sendJson(response, payload.statusCode, payload.payload);
  }
}
