const test = require("node:test");
const assert = require("node:assert/strict");

const { BridgeService } = require("../dist/lib/bridge-service.js");

class MemoryRepository {
  constructor(seed) {
    this.files = new Map(seed.map((entry) => [entry.path, { ...entry }]));
  }

  listMarkdownFiles() {
    return [...this.files.values()].map((entry) => ({
      basename: entry.path.split("/").pop().replace(/\.md$/i, ""),
      extension: "md",
      mtimeMs: 1,
      path: entry.path,
      size: entry.content.length,
    }));
  }

  exists(path) {
    return this.files.has(path);
  }

  async read(path) {
    const entry = this.files.get(path);
    if (!entry) {
      throw new Error(`missing note: ${path}`);
    }
    return entry.content;
  }

  async process(path, updater) {
    const entry = this.files.get(path);
    if (!entry) {
      throw new Error(`missing note: ${path}`);
    }
    entry.content = updater(entry.content);
    return entry.content;
  }

  async write(path, content) {
    const entry = this.files.get(path);
    if (!entry) {
      throw new Error(`missing note: ${path}`);
    }
    entry.content = content;
  }

  async create(path, content) {
    this.files.set(path, { path, content });
  }

  async ensureFolderPath() {}
}

test("BridgeService resolves basename identifiers inside allowed roots", async () => {
  const repository = new MemoryRepository([
    { path: "00 Home/Multify Brain Home.md", content: "# Home" },
    { path: "04 Marketing-ICP-Discovery/ICP Hypothesis.md", content: "# ICP" },
  ]);
  const service = new BridgeService(repository, () => ({ allowedRoots: ["00 Home", "04 Marketing-ICP-Discovery"] }));

  const result = await service.resolveNote("ICP Hypothesis");
  assert.equal(result.note.path, "04 Marketing-ICP-Discovery/ICP Hypothesis.md");
});

test("BridgeService can upsert and then read a note", async () => {
  const repository = new MemoryRepository([]);
  const service = new BridgeService(repository);

  const upserted = await service.upsertNote({
    path: "00 Home/Test Note",
    content: "# Test",
    createFolders: true,
  });
  assert.equal(upserted.created, true);

  const readBack = await service.readNote("00 Home/Test Note.md");
  assert.equal(readBack.content, "# Test");
});

test("BridgeService patches frontmatter and headings", async () => {
  const repository = new MemoryRepository([
    {
      path: "00 Home/Policy.md",
      content: `---\nstatus: active\n---\n\n## Summary\nOld text\n`,
    },
  ]);
  const service = new BridgeService(repository);

  await service.patchFrontmatter({
    identifier: "00 Home/Policy",
    set: { owner: "founders" },
  });
  await service.patchHeading({
    identifier: "00 Home/Policy",
    heading: "Summary",
    content: "New text",
    mode: "replace",
  });

  const readBack = await service.readNote("00 Home/Policy");
  assert.match(readBack.content, /owner: founders/);
  assert.match(readBack.content, /New text/);
});

test("BridgeService search finds content matches", async () => {
  const repository = new MemoryRepository([
    { path: "00 Home/Alpha.md", content: "First note" },
    { path: "00 Home/Beta.md", content: "Contains outbound workflow context" },
  ]);
  const service = new BridgeService(repository, () => ({ allowedRoots: ["00 Home"] }));

  const result = await service.searchNotes({ query: "outbound", limit: 10 });
  assert.equal(result.total, 1);
  assert.equal(result.matches[0].note.path, "00 Home/Beta.md");
});

test("BridgeService enforces allowed roots for writes", async () => {
  const repository = new MemoryRepository([]);
  const service = new BridgeService(repository, () => ({ allowedRoots: ["00 Home"] }));

  await assert.rejects(
    () =>
      service.upsertNote({
        path: "99 Private/Should Fail",
        content: "blocked",
      }),
    (error) => error && error.code === "forbidden_note" && error.statusCode === 403,
  );
});
