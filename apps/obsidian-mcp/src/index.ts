#!/usr/bin/env node

import { fileURLToPath } from "node:url";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { ObsidianBridgeClient } from "./client.js";
import { packageVersion } from "./version.js";

function textResult(text: string, structuredContent?: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text }],
    structuredContent,
  };
}

function prettyJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function summarizeListResult(result: Record<string, unknown>): string {
  const notes = Array.isArray(result.notes) ? result.notes : [];
  const lines = notes.slice(0, 20).map((note) => {
    const path = typeof note === "object" && note && "path" in note ? String((note as { path: string }).path) : "unknown";
    return `- ${path}`;
  });

  return [`Found ${result.total ?? notes.length} notes.`, ...lines].join("\n");
}

function summarizeReadResult(result: Record<string, unknown>): string {
  const note = result.note as Record<string, unknown> | undefined;
  return [
    `Path: ${note?.path ?? "unknown"}`,
    "",
    typeof result.content === "string" ? result.content : prettyJson(result),
  ].join("\n");
}

export const defaultServerInfo = {
  name: "obsidian-vault",
  version: packageVersion,
};

export function registerObsidianTools(server: McpServer, client: ObsidianBridgeClient): McpServer {
  server.tool("obsidian_health", "Check the health of the local Obsidian bridge.", async () => {
    const result = await client.getHealth();
    return textResult(prettyJson(result), result);
  });

  server.tool(
    "obsidian_list_notes",
    "List notes available through the local Obsidian bridge.",
    {
      folder: z.string().optional().describe("Optional vault-relative folder filter"),
      limit: z.number().int().min(1).max(200).optional().describe("Maximum notes to return"),
    },
    async ({ folder, limit }) => {
      const result = await client.listNotes({
        folder,
        limit,
      });
      return textResult(summarizeListResult(result), result);
    },
  );

  server.tool(
    "obsidian_resolve_note",
    "Resolve a wikilink, basename, or vault-relative markdown path to a concrete note path.",
    {
      identifier: z.string().min(1).describe("Basename, wikilink, or vault-relative path"),
    },
    async ({ identifier }) => {
      const result = await client.resolveNote(identifier);
      return textResult(prettyJson(result), result);
    },
  );

  server.tool(
    "obsidian_read_note",
    "Read a note by basename, wikilink, or vault-relative path.",
    {
      identifier: z.string().min(1).describe("Basename, wikilink, or vault-relative path"),
    },
    async ({ identifier }) => {
      const result = await client.readNote(identifier);
      return textResult(summarizeReadResult(result), result);
    },
  );

  server.tool(
    "obsidian_search_notes",
    "Search notes by filename or full markdown content.",
    {
      query: z.string().min(1).describe("Search query"),
      folder: z.string().optional().describe("Optional vault-relative folder filter"),
      limit: z.number().int().min(1).max(200).optional().describe("Maximum matches to return"),
    },
    async ({ query, folder, limit }) => {
      const result = await client.searchNotes({
        query,
        folder,
        limit,
      });
      return textResult(prettyJson(result), result);
    },
  );

  server.tool(
    "obsidian_upsert_note",
    "Create or replace a markdown note inside the allowed roots.",
    {
      path: z.string().min(1).describe("Vault-relative markdown path"),
      content: z.string().describe("Full markdown content"),
      createFolders: z.boolean().optional().describe("Create missing parent folders"),
    },
    async ({ path, content, createFolders }) => {
      const result = await client.upsertNote({
        path,
        content,
        createFolders,
      });
      return textResult(prettyJson(result), result);
    },
  );

  server.tool(
    "obsidian_patch_heading",
    "Replace or append the content of a heading in an existing note.",
    {
      identifier: z.string().min(1).describe("Basename, wikilink, or vault-relative path"),
      heading: z.string().min(1).describe("Heading title without markdown hashes"),
      content: z.string().describe("Markdown content for the heading body"),
      mode: z.enum(["replace", "append"]).optional().describe("Whether to replace or append"),
    },
    async ({ identifier, heading, content, mode }) => {
      const result = await client.patchHeading({
        identifier,
        heading,
        content,
        mode,
      });
      return textResult(prettyJson(result), result);
    },
  );

  server.tool(
    "obsidian_patch_frontmatter",
    "Patch frontmatter keys in an existing note.",
    {
      identifier: z.string().min(1).describe("Basename, wikilink, or vault-relative path"),
      set: z.record(z.unknown()).optional().describe("Keys to set or overwrite"),
      remove: z.array(z.string()).optional().describe("Keys to remove"),
    },
    async ({ identifier, set, remove }) => {
      const result = await client.patchFrontmatter({
        identifier,
        set,
        remove,
      });
      return textResult(prettyJson(result), result);
    },
  );

  server.prompt(
    "obsidian_write_safely",
    "How to update Obsidian notes safely through the bridge.",
    {},
    async () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              "Prefer reading and resolving notes before writing. Use obsidian_patch_heading or obsidian_patch_frontmatter for targeted edits, and use obsidian_upsert_note only when replacing or creating a full note intentionally.",
          },
        },
      ],
    }),
  );

  return server;
}

export function createObsidianMcpServer(options: {
  client?: ObsidianBridgeClient;
  serverInfo?: { name: string; version: string };
} = {}): McpServer {
  const server = new McpServer(options.serverInfo ?? defaultServerInfo);
  return registerObsidianTools(server, options.client ?? new ObsidianBridgeClient());
}

export async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  const server = createObsidianMcpServer();
  await server.connect(transport);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error("[obsidian-vault-mcp]", error);
    process.exit(1);
  });
}
