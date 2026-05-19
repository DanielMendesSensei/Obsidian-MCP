import type { TAbstractFile, TFile, Vault } from "obsidian";
import { normalizePath } from "obsidian";

import { bridgeError } from "./errors";
import { normalizeRelativeFolderPath, normalizeRelativeNotePath } from "./path-utils";

export type NoteMetadata = {
  basename: string;
  extension: string;
  mtimeMs: number;
  path: string;
  size: number;
};

export interface NoteRepository {
  create(path: string, content: string): Promise<void>;
  ensureFolderPath(path: string): Promise<void>;
  exists(path: string): boolean;
  listMarkdownFiles(): NoteMetadata[];
  process(path: string, updater: (current: string) => string): Promise<string>;
  read(path: string): Promise<string>;
  write(path: string, content: string): Promise<void>;
}

function asMarkdownFile(file: TAbstractFile | null): TFile | null {
  if (!file || !(file as TFile).extension || (file as TFile).extension !== "md") {
    return null;
  }
  return file as TFile;
}

function toMetadata(file: TFile): NoteMetadata {
  return {
    basename: file.basename,
    extension: file.extension,
    mtimeMs: file.stat.mtime,
    path: file.path,
    size: file.stat.size,
  };
}

export class ObsidianNoteRepository implements NoteRepository {
  constructor(private readonly vault: Vault) {}

  listMarkdownFiles(): NoteMetadata[] {
    return this.vault.getMarkdownFiles().map(toMetadata);
  }

  exists(path: string): boolean {
    return asMarkdownFile(this.vault.getAbstractFileByPath(normalizeRelativeNotePath(path))) !== null;
  }

  async read(path: string): Promise<string> {
    const file = asMarkdownFile(this.vault.getAbstractFileByPath(normalizeRelativeNotePath(path)));
    if (!file) {
      throw bridgeError("note_not_found", 404, `Note not found: ${path}`);
    }

    return this.vault.cachedRead(file);
  }

  async process(path: string, updater: (current: string) => string): Promise<string> {
    const normalized = normalizeRelativeNotePath(path);
    const file = asMarkdownFile(this.vault.getAbstractFileByPath(normalized));
    if (!file) {
      throw bridgeError("note_not_found", 404, `Note not found: ${path}`);
    }

    let nextContent = "";
    await this.vault.process(file, (current) => {
      nextContent = updater(current);
      return nextContent;
    });
    return nextContent;
  }

  async write(path: string, content: string): Promise<void> {
    const normalized = normalizeRelativeNotePath(path);
    const file = asMarkdownFile(this.vault.getAbstractFileByPath(normalized));
    if (!file) {
      throw bridgeError("note_not_found", 404, `Note not found: ${path}`);
    }

    await this.vault.modify(file, content);
  }

  async create(path: string, content: string): Promise<void> {
    await this.vault.create(normalizeRelativeNotePath(path), content);
  }

  async ensureFolderPath(path: string): Promise<void> {
    const normalized = normalizeRelativeFolderPath(path);
    if (!normalized) {
      return;
    }

    const segments = normalized.split("/");
    let current = "";

    for (const segment of segments) {
      current = current ? normalizePath(`${current}/${segment}`) : segment;
      if (!this.vault.getAbstractFileByPath(current)) {
        await this.vault.createFolder(current);
      }
    }
  }
}
