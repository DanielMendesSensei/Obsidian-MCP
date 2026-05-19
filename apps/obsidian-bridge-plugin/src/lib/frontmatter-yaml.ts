function countIndent(line: string): number {
  let indent = 0;
  while (indent < line.length && line[indent] === " ") {
    indent += 1;
  }
  return indent;
}

function parseScalar(raw: string): unknown {
  const value = raw.trim();
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  if (value === "null") {
    return null;
  }
  if (/^-?\d+(\.\d+)?$/.test(value)) {
    return Number(value);
  }
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function stringifyScalar(value: unknown): string {
  if (typeof value === "string") {
    if (/^[A-Za-z0-9_./:@+-]+$/.test(value)) {
      return value;
    }
    return JSON.stringify(value);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value === null) {
    return "null";
  }
  return JSON.stringify(value);
}

function parseBlock(lines: string[], startIndex: number, indent: number): { nextIndex: number; value: unknown } {
  const arrayValues: unknown[] = [];
  const objectValues: Record<string, unknown> = {};
  let mode: "array" | "object" | null = null;
  let index = startIndex;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const lineIndent = countIndent(line);
    if (lineIndent < indent) {
      break;
    }
    if (lineIndent > indent) {
      throw new Error(`Unexpected indentation at line ${index + 1}`);
    }

    const trimmed = line.trim();
    if (trimmed.startsWith("- ")) {
      if (mode === "object") {
        throw new Error("Cannot mix YAML object and array entries in the same block");
      }
      mode = "array";
      const itemValue = trimmed.slice(2).trim();
      if (!itemValue) {
        const nested = parseBlock(lines, index + 1, indent + 2);
        arrayValues.push(nested.value);
        index = nested.nextIndex;
        continue;
      }
      arrayValues.push(parseScalar(itemValue));
      index += 1;
      continue;
    }

    if (mode === "array") {
      throw new Error("Cannot mix YAML array and object entries in the same block");
    }
    mode = "object";

    const separator = trimmed.indexOf(":");
    if (separator === -1) {
      throw new Error(`Invalid YAML line ${index + 1}: ${trimmed}`);
    }

    const key = trimmed.slice(0, separator).trim();
    const remainder = trimmed.slice(separator + 1).trim();
    if (!key) {
      throw new Error(`Invalid YAML key at line ${index + 1}`);
    }

    if (!remainder) {
      const nested = parseBlock(lines, index + 1, indent + 2);
      objectValues[key] = nested.value;
      index = nested.nextIndex;
      continue;
    }

    objectValues[key] = parseScalar(remainder);
    index += 1;
  }

  return {
    nextIndex: index,
    value: mode === "array" ? arrayValues : objectValues,
  };
}

function stringifyValue(value: unknown, indent = 0): string[] {
  const prefix = " ".repeat(indent);

  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const objectLines = stringifyValue(item, indent + 2);
        if (objectLines.length === 0) {
          return [`${prefix}- {}`];
        }
        return [`${prefix}- ${objectLines[0].trimStart()}`, ...objectLines.slice(1)];
      }

      return [`${prefix}- ${stringifyScalar(item)}`];
    });
  }

  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).flatMap(([key, entryValue]) => {
      if (Array.isArray(entryValue) || (entryValue && typeof entryValue === "object")) {
        return [`${prefix}${key}:`, ...stringifyValue(entryValue, indent + 2)];
      }
      return [`${prefix}${key}: ${stringifyScalar(entryValue)}`];
    });
  }

  return [`${prefix}${stringifyScalar(value)}`];
}

export function parseFrontmatterYaml(source: string): Record<string, unknown> {
  const lines = source
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    return {};
  }

  const parsed = parseBlock(lines, 0, 0).value;
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
}

export function stringifyFrontmatterYaml(data: Record<string, unknown>): string {
  if (Object.keys(data).length === 0) {
    return "";
  }

  return `${stringifyValue(data, 0).join("\n")}\n`;
}
