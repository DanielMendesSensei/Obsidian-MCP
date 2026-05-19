import { parseFrontmatterYaml, stringifyFrontmatterYaml } from "./frontmatter-yaml";

type FrontmatterPatch = {
  set?: Record<string, unknown>;
  remove?: string[];
};

type HeadingPatch = {
  heading: string;
  content: string;
  mode?: "append" | "replace";
};

type HeadingMatch = {
  blockEnd: number;
  blockStart: number;
  headingLine: string;
  level: number;
  title: string;
};

const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---\n*/;
const HEADING_RE = /^(#{1,6})\s+(.+?)\s*$/gm;

function normalizeLineEndings(value: string): string {
  return value.replace(/\r\n/g, "\n");
}

function splitFrontmatter(source: string): { body: string; data: Record<string, unknown>; hasFrontmatter: boolean } {
  const normalized = normalizeLineEndings(source);
  const match = normalized.match(FRONTMATTER_RE);

  if (!match) {
    return { body: normalized, data: {}, hasFrontmatter: false };
  }

  const parsed = match[1].trim() ? parseFrontmatterYaml(match[1]) : {};
  return {
    body: normalized.slice(match[0].length),
    data: parsed && typeof parsed === "object" ? parsed : {},
    hasFrontmatter: true,
  };
}

function renderFrontmatter(data: Record<string, unknown>): string {
  const serialized = stringifyFrontmatterYaml(data).trimEnd();
  return serialized ? `---\n${serialized}\n---` : "";
}

function joinDocument(frontmatter: string, body: string): string {
  const normalizedBody = normalizeLineEndings(body).replace(/^\n+/, "").trimEnd();
  if (!frontmatter) {
    return normalizedBody ? `${normalizedBody}\n` : "";
  }

  if (!normalizedBody) {
    return `${frontmatter}\n`;
  }

  return `${frontmatter}\n\n${normalizedBody}\n`;
}

function normalizeHeadingBlock(headingLine: string, body: string): string {
  const trimmedBody = normalizeLineEndings(body).trim();
  if (!trimmedBody) {
    return `${headingLine}\n`;
  }
  return `${headingLine}\n\n${trimmedBody}\n`;
}

function joinSections(parts: string[]): string {
  const cleaned = parts
    .map((part) => normalizeLineEndings(part).trim())
    .filter(Boolean);

  if (cleaned.length === 0) {
    return "";
  }

  return `${cleaned.join("\n\n")}\n`;
}

function findHeadingMatches(source: string): HeadingMatch[] {
  const normalized = normalizeLineEndings(source);
  const matches: HeadingMatch[] = [];
  const regex = new RegExp(HEADING_RE);

  let result: RegExpExecArray | null;
  while ((result = regex.exec(normalized)) !== null) {
    const lineEnd = normalized.indexOf("\n", result.index);
    const headingLineEnd = lineEnd === -1 ? normalized.length : lineEnd;
    matches.push({
      blockEnd: normalized.length,
      blockStart: result.index,
      headingLine: normalized.slice(result.index, headingLineEnd).trimEnd(),
      level: result[1].length,
      title: result[2].trim(),
    });
  }

  for (let index = 0; index < matches.length; index += 1) {
    const current = matches[index];
    for (let nextIndex = index + 1; nextIndex < matches.length; nextIndex += 1) {
      if (matches[nextIndex].level <= current.level) {
        current.blockEnd = matches[nextIndex].blockStart;
        break;
      }
    }
  }

  return matches;
}

export function patchFrontmatter(source: string, patch: FrontmatterPatch): string {
  const { body, data } = splitFrontmatter(source);
  const nextData = { ...data };

  for (const key of patch.remove ?? []) {
    delete nextData[key];
  }

  for (const [key, value] of Object.entries(patch.set ?? {})) {
    nextData[key] = value;
  }

  const frontmatter = Object.keys(nextData).length > 0 ? renderFrontmatter(nextData) : "";
  return joinDocument(frontmatter, body);
}

export function patchHeading(source: string, patch: HeadingPatch): string {
  const normalized = normalizeLineEndings(source);
  const matches = findHeadingMatches(normalized);
  const targetHeading = patch.heading.trim();
  const target = matches.find((match) => match.title.toLowerCase() === targetHeading.toLowerCase());

  if (!target) {
    const nextHeading = `## ${targetHeading}`;
    return joinSections([normalized, normalizeHeadingBlock(nextHeading, patch.content)]);
  }

  const before = normalized.slice(0, target.blockStart);
  const currentBlock = normalized.slice(target.blockStart, target.blockEnd);
  const currentBody = currentBlock
    .slice(currentBlock.indexOf("\n") + 1)
    .trim();
  const nextBody =
    patch.mode === "append" && currentBody
      ? `${currentBody}\n\n${normalizeLineEndings(patch.content).trim()}`
      : patch.content;

  const updatedSection = normalizeHeadingBlock(target.headingLine, nextBody);
  const after = normalized.slice(target.blockEnd);

  return joinSections([before, updatedSection, after]);
}
