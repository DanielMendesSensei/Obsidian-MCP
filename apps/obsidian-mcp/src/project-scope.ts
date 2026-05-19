export type ParsedIdentifier = {
  heading?: string;
  note: string;
};

export type NoteReference = {
  basename?: string;
  path: string;
};

function normalizeSlashes(value: string): string {
  return value.replace(/\\/g, "/");
}

function ensureSafeRelativePath(value: string, label = "Path"): string {
  const normalized = normalizeSlashes(value).replace(/^\.\/+/, "").replace(/^\/+/, "").trim();

  if (!normalized) {
    throw new Error(`${label} cannot be empty`);
  }

  const segments = normalized.split("/").filter(Boolean);
  if (segments.length === 0 || segments.some((segment) => segment === "." || segment === "..")) {
    throw new Error(`${label} must stay inside the vault root`);
  }

  return segments.join("/");
}

function trimWikilink(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith("[[") && trimmed.endsWith("]]")) {
    return trimmed.slice(2, -2).trim();
  }
  return trimmed;
}

function lower(value: string): string {
  return value.toLowerCase();
}

function pathWithinProjectRoot(path: string, projectRoot: string): boolean {
  return path === projectRoot || path.startsWith(`${projectRoot}/`);
}

function stem(value: string): string {
  return value.replace(/\.md$/i, "");
}

function basenameFromPath(path: string): string {
  const segments = normalizeSlashes(path).split("/").filter(Boolean);
  return segments.length > 0 ? segments[segments.length - 1] : path;
}

export function normalizeProjectRoot(value: string | undefined): string | undefined {
  if (!value?.trim()) {
    return undefined;
  }

  return ensureSafeRelativePath(value, "OBSIDIAN_BRIDGE_PROJECT_ROOT");
}

export function parseIdentifier(identifier: string): ParsedIdentifier {
  const wikilink = trimWikilink(identifier);
  const [noteAndHeading, alias] = wikilink.split("|");
  const canonical = (alias ? noteAndHeading : wikilink).trim();
  const [note, ...headingParts] = canonical.split("#");

  if (!note.trim()) {
    throw new Error("Note identifier cannot be empty");
  }

  const heading = headingParts.length > 0 ? headingParts.join("#").trim() : undefined;
  return {
    note: note.trim(),
    heading: heading || undefined,
  };
}

export function formatIdentifier(note: string, heading?: string): string {
  return heading ? `${note}#${heading}` : note;
}

export function isPathLikeIdentifier(identifier: string): boolean {
  const { note } = parseIdentifier(identifier);
  return note.includes("/") || normalizeSlashes(note).toLowerCase().endsWith(".md");
}

export function scopeFolder(folder: string | undefined, projectRoot: string | undefined): string | undefined {
  const normalizedProjectRoot = normalizeProjectRoot(projectRoot);
  if (!folder?.trim()) {
    return normalizedProjectRoot;
  }

  const normalizedFolder = ensureSafeRelativePath(folder, "Folder");
  if (!normalizedProjectRoot || pathWithinProjectRoot(normalizedFolder, normalizedProjectRoot)) {
    return normalizedFolder;
  }

  return `${normalizedProjectRoot}/${normalizedFolder}`;
}

export function scopeNotePath(notePath: string, projectRoot: string | undefined): string {
  const normalizedPath = ensureSafeRelativePath(notePath, "Path");
  const normalizedProjectRoot = normalizeProjectRoot(projectRoot);

  if (!normalizedProjectRoot || pathWithinProjectRoot(normalizedPath, normalizedProjectRoot)) {
    return normalizedPath;
  }

  return `${normalizedProjectRoot}/${normalizedPath}`;
}

export function scopeIdentifier(identifier: string, projectRoot: string): string {
  const { note, heading } = parseIdentifier(identifier);
  return formatIdentifier(scopeNotePath(note, projectRoot), heading);
}

export function matchesBasename(note: NoteReference, identifier: string): boolean {
  const lookup = lower(stem(parseIdentifier(identifier).note));
  const basename = lower(stem(note.basename ?? basenameFromPath(note.path)));
  return basename === lookup;
}
