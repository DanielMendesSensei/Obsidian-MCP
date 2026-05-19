import { asBridgeError, bridgeError } from "./errors";
import { patchFrontmatter, patchHeading } from "./note-content";
import type { NoteMetadata, NoteRepository } from "./note-repository";
import {
  isPathLikeIdentifier,
  normalizeRelativeFolderPath,
  normalizeRelativeNotePath,
  pathWithinAllowedRoots,
  parseNoteIdentifier,
} from "./path-utils";

export type BridgeServiceOptions = {
  allowedRoots?: string[];
};

export type ListNotesInput = {
  folder?: string;
  limit?: number;
};

export type SearchNotesInput = {
  folder?: string;
  limit?: number;
  query: string;
};

export type UpsertNoteInput = {
  content: string;
  createFolders?: boolean;
  path: string;
};

export type PatchHeadingInput = {
  content: string;
  heading: string;
  identifier: string;
  mode?: "append" | "replace";
};

export type PatchFrontmatterInput = {
  identifier: string;
  remove?: string[];
  set?: Record<string, unknown>;
};

function normalizeAllowedRoots(roots: string[] | undefined): string[] {
  return (roots ?? [])
    .map((root) => normalizeRelativeFolderPath(root))
    .filter(Boolean);
}

function clampLimit(limit: number | undefined, fallback: number): number {
  if (!limit || !Number.isFinite(limit)) {
    return fallback;
  }
  return Math.max(1, Math.min(200, Math.floor(limit)));
}

function lower(value: string): string {
  return value.toLowerCase();
}

function summarize(content: string, query: string): string {
  const normalized = content.replace(/\r\n/g, "\n");
  const queryIndex = normalized.toLowerCase().indexOf(query.toLowerCase());
  if (queryIndex === -1) {
    return normalized.slice(0, 160).trim();
  }

  const start = Math.max(0, queryIndex - 48);
  const end = Math.min(normalized.length, queryIndex + query.length + 80);
  return normalized.slice(start, end).replace(/\n+/g, " ").trim();
}

export class BridgeService {
  constructor(
    private readonly repository: NoteRepository,
    private readonly optionsProvider: () => BridgeServiceOptions = () => ({}),
  ) {}

  private getAllowedRoots(): string[] {
    return normalizeAllowedRoots(this.optionsProvider().allowedRoots);
  }

  private getVisibleFiles(folder?: string): NoteMetadata[] {
    const allowedRoots = this.getAllowedRoots();
    const normalizedFolder = folder ? normalizeRelativeFolderPath(folder) : "";

    if (normalizedFolder && !pathWithinAllowedRoots(normalizedFolder, allowedRoots)) {
      throw bridgeError("forbidden_folder", 403, `Folder is outside the allowed roots: ${normalizedFolder}`);
    }

    return this.repository
      .listMarkdownFiles()
      .filter((file) => pathWithinAllowedRoots(file.path, allowedRoots))
      .filter((file) => !normalizedFolder || file.path === normalizedFolder || file.path.startsWith(`${normalizedFolder}/`));
  }

  private resolveCandidate(identifier: string): NoteMetadata {
    const visibleFiles = this.getVisibleFiles();
    const parsed = parseNoteIdentifier(identifier);

    if (isPathLikeIdentifier(identifier)) {
      const normalizedPath = normalizeRelativeNotePath(parsed.note);
      if (!pathWithinAllowedRoots(normalizedPath, this.getAllowedRoots())) {
        throw bridgeError("forbidden_note", 403, `Note is outside the allowed roots: ${normalizedPath}`);
      }

      const exact = visibleFiles.find((file) => lower(file.path) === lower(normalizedPath));
      if (!exact) {
        throw bridgeError("note_not_found", 404, `Note not found: ${normalizedPath}`);
      }
      return exact;
    }

    const normalizedLookup = lower(parsed.note.replace(/\.md$/i, ""));
    const matches = visibleFiles.filter((file) => {
      const basename = lower(file.basename);
      const stem = lower(file.path.replace(/\.md$/i, ""));
      return basename === normalizedLookup || stem === normalizedLookup;
    });

    if (matches.length === 0) {
      throw bridgeError("note_not_found", 404, `Note not found: ${parsed.note}`);
    }

    if (matches.length > 1) {
      throw bridgeError(
        "ambiguous_note",
        409,
        `Identifier matches multiple notes: ${parsed.note}`,
        matches.map((match) => match.path),
      );
    }

    return matches[0];
  }

  async getHealth(): Promise<Record<string, unknown>> {
    return {
      allowed_roots: this.getAllowedRoots(),
      notes_count: this.getVisibleFiles().length,
      status: "ok",
    };
  }

  async listNotes(input: ListNotesInput): Promise<Record<string, unknown>> {
    const allFiles = this.getVisibleFiles(input.folder);
    const files = allFiles.slice(0, clampLimit(input.limit, 100));
    return {
      notes: files,
      returned: files.length,
      total: allFiles.length,
    };
  }

  async resolveNote(identifier: string): Promise<Record<string, unknown>> {
    const note = this.resolveCandidate(identifier);
    return { note };
  }

  async readNote(identifier: string): Promise<Record<string, unknown>> {
    const note = this.resolveCandidate(identifier);
    const content = await this.repository.read(note.path);
    return {
      note,
      content,
    };
  }

  async searchNotes(input: SearchNotesInput): Promise<Record<string, unknown>> {
    const query = input.query.trim();
    if (!query) {
      throw bridgeError("invalid_query", 400, "Search query cannot be empty");
    }

    const files = this.getVisibleFiles(input.folder);
    const limit = clampLimit(input.limit, 20);
    const results: Array<Record<string, unknown>> = [];

    for (const file of files) {
      const pathMatch = lower(file.path).includes(lower(query)) || lower(file.basename).includes(lower(query));
      if (pathMatch) {
        results.push({ note: file, preview: file.path, score: 100 });
        continue;
      }

      const content = await this.repository.read(file.path);
      const haystack = lower(content);
      const matchIndex = haystack.indexOf(lower(query));
      if (matchIndex === -1) {
        continue;
      }

      results.push({
        note: file,
        preview: summarize(content, query),
        score: 50,
      });
    }

    return {
      matches: results
        .sort((left, right) => Number(right.score) - Number(left.score))
        .slice(0, limit),
      total: results.length,
    };
  }

  async upsertNote(input: UpsertNoteInput): Promise<Record<string, unknown>> {
    const normalizedPath = normalizeRelativeNotePath(input.path);
    if (!pathWithinAllowedRoots(normalizedPath, this.getAllowedRoots())) {
      throw bridgeError("forbidden_note", 403, `Note is outside the allowed roots: ${normalizedPath}`);
    }

    const folder = normalizedPath.includes("/") ? normalizedPath.slice(0, normalizedPath.lastIndexOf("/")) : "";
    if (input.createFolders && folder) {
      await this.repository.ensureFolderPath(folder);
    }

    if (this.repository.exists(normalizedPath)) {
      await this.repository.write(normalizedPath, input.content);
      return { created: false, path: normalizedPath };
    }

    await this.repository.create(normalizedPath, input.content);
    return { created: true, path: normalizedPath };
  }

  async patchHeading(input: PatchHeadingInput): Promise<Record<string, unknown>> {
    const note = this.resolveCandidate(input.identifier);
    const next = await this.repository.process(note.path, (current) =>
      patchHeading(current, {
        content: input.content,
        heading: input.heading,
        mode: input.mode ?? "replace",
      }),
    );
    return { path: note.path, updated: true, size: next.length };
  }

  async patchFrontmatter(input: PatchFrontmatterInput): Promise<Record<string, unknown>> {
    const note = this.resolveCandidate(input.identifier);
    const next = await this.repository.process(note.path, (current) =>
      patchFrontmatter(current, {
        remove: input.remove ?? [],
        set: input.set ?? {},
      }),
    );
    return { path: note.path, updated: true, size: next.length };
  }

  async execute(handler: () => Promise<Record<string, unknown>>): Promise<Record<string, unknown>> {
    try {
      return await handler();
    } catch (error) {
      throw asBridgeError(error);
    }
  }
}
