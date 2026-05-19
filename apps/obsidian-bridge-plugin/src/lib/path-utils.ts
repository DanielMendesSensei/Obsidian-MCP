import { bridgeError } from "./errors";

type ParsedIdentifier = {
  note: string;
  heading?: string;
};

function normalizeSlashes(value: string): string {
  return value.replace(/\\/g, "/");
}

function trimWikilink(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith("[[") && trimmed.endsWith("]]")) {
    return trimmed.slice(2, -2).trim();
  }
  return trimmed;
}

function ensureSafeRelativePath(value: string): string {
  const normalized = normalizeSlashes(value).replace(/^\.\/+/, "").replace(/^\/+/, "").trim();

  if (!normalized) {
    throw bridgeError("invalid_path", 400, "Path cannot be empty");
  }

  const segments = normalized.split("/").filter(Boolean);
  if (segments.length === 0 || segments.some((segment) => segment === "." || segment === "..")) {
    throw bridgeError("invalid_path", 400, "Path must stay inside the vault root");
  }

  return segments.join("/");
}

export function parseNoteIdentifier(identifier: string): ParsedIdentifier {
  const wikilink = trimWikilink(identifier);
  const [noteAndHeading, alias] = wikilink.split("|");
  const canonical = (alias ? noteAndHeading : wikilink).trim();
  const [note, ...headingParts] = canonical.split("#");

  if (!note.trim()) {
    throw bridgeError("invalid_identifier", 400, "Note identifier cannot be empty");
  }

  const heading = headingParts.length > 0 ? headingParts.join("#").trim() : undefined;
  return {
    note: note.trim(),
    heading: heading || undefined,
  };
}

export function isPathLikeIdentifier(identifier: string): boolean {
  const { note } = parseNoteIdentifier(identifier);
  return note.includes("/") || normalizeSlashes(note).endsWith(".md");
}

export function normalizeRelativeNotePath(notePath: string): string {
  const normalized = ensureSafeRelativePath(parseNoteIdentifier(notePath).note);
  return normalized.toLowerCase().endsWith(".md") ? normalized : `${normalized}.md`;
}

export function normalizeRelativeFolderPath(folderPath: string): string {
  if (!folderPath.trim()) {
    return "";
  }

  return ensureSafeRelativePath(folderPath);
}

export function normalizeHeadingText(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function pathWithinAllowedRoots(path: string, allowedRoots: string[]): boolean {
  if (allowedRoots.length === 0) {
    return true;
  }

  return allowedRoots.some((root) => path === root || path.startsWith(`${root}/`));
}
