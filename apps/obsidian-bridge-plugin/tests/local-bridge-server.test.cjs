const test = require("node:test");
const assert = require("node:assert/strict");

const { BridgeService } = require("../dist/lib/bridge-service.js");
const { LocalBridgeServer } = require("../dist/http/local-bridge-server.js");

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
    return this.files.get(path).content;
  }

  async process(path, updater) {
    const entry = this.files.get(path);
    entry.content = updater(entry.content);
    return entry.content;
  }

  async write(path, content) {
    this.files.get(path).content = content;
  }

  async create(path, content) {
    this.files.set(path, { path, content });
  }

  async ensureFolderPath() {}
}

test("LocalBridgeServer dispatches authenticated routes without opening a socket", async () => {
  const service = new BridgeService(
    new MemoryRepository([{ path: "00 Home/Alpha.md", content: "# Alpha" }]),
    () => ({ allowedRoots: ["00 Home"] }),
  );
  const server = new LocalBridgeServer(service, () => ({ port: 27139, token: "secret-token" }));

  const unauthorized = await server.dispatch({
    method: "GET",
    url: "/health",
    remoteAddress: "127.0.0.1",
    headers: {},
  });
  assert.equal(unauthorized.statusCode, 401);
  assert.equal(unauthorized.payload.ok, false);

  const authorized = await server.dispatch({
    method: "GET",
    url: "/health",
    remoteAddress: "127.0.0.1",
    headers: {
      authorization: "Bearer secret-token",
    },
  });
  assert.equal(authorized.statusCode, 200);
  assert.equal(authorized.payload.ok, true);
  assert.equal(authorized.payload.result.notes_count, 1);

  const read = await server.dispatch({
    method: "POST",
    url: "/v1/notes/read",
    remoteAddress: "127.0.0.1",
    headers: {
      authorization: "Bearer secret-token",
    },
    body: { identifier: "Alpha" },
  });
  assert.equal(read.statusCode, 200);
  assert.equal(read.payload.result.note.path, "00 Home/Alpha.md");
});

test("LocalBridgeServer accepts explicitly allowlisted client CIDRs", async () => {
  const service = new BridgeService(
    new MemoryRepository([{ path: "00 Home/Alpha.md", content: "# Alpha" }]),
    () => ({ allowedRoots: ["00 Home"] }),
  );
  const server = new LocalBridgeServer(service, () => ({
    host: "10.255.255.254",
    port: 27139,
    token: "secret-token",
    allowedClientCidrs: ["10.255.255.0/24"],
  }));

  const allowed = await server.dispatch({
    method: "GET",
    url: "/health",
    remoteAddress: "::ffff:10.255.255.12",
    headers: {
      authorization: "Bearer secret-token",
    },
  });
  assert.equal(allowed.statusCode, 200);
  assert.equal(allowed.payload.ok, true);

  const blocked = await server.dispatch({
    method: "GET",
    url: "/health",
    remoteAddress: "::ffff:10.99.0.8",
    headers: {
      authorization: "Bearer secret-token",
    },
  });
  assert.equal(blocked.statusCode, 403);
});
