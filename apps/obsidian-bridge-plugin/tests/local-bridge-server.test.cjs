const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");

const { BridgeService } = require("../dist/lib/bridge-service.js");
const { LocalBridgeServer } = require("../dist/http/local-bridge-server.js");
const runtimeCompat = require("../dist/lib/runtime-compat.js");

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

function createRequest({ body, method, remoteAddress = "127.0.0.1", token, url }) {
  const chunks =
    body === undefined ? [] : [Buffer.isBuffer(body) ? body : Buffer.from(typeof body === "string" ? body : JSON.stringify(body))];
  const request = Readable.from(chunks);
  request.headers = token ? { authorization: `Bearer ${token}` } : {};
  request.method = method;
  request.socket = { remoteAddress };
  request.url = url;
  return request;
}

function createResponseRecorder() {
  let body = "";
  let headers = {};
  let statusCode = 0;
  let resolveFinished;
  const finished = new Promise((resolve) => {
    resolveFinished = resolve;
  });

  return {
    end(chunk = "") {
      body += chunk;
      resolveFinished();
    },
    finished,
    toResult() {
      return {
        statusCode,
        headers,
        payload: JSON.parse(body),
      };
    },
    writeHead(nextStatusCode, nextHeaders) {
      headers = nextHeaders;
      statusCode = nextStatusCode;
    },
  };
}

async function dispatchRequest(handler, options) {
  const response = createResponseRecorder();
  handler(createRequest(options), response);
  await response.finished;
  return response.toResult();
}

async function withStartedServer(server, run) {
  const originalLoadNodeModule = runtimeCompat.loadNodeModule;
  let requestHandler = null;
  const fakeServer = {
    close(callback) {
      callback();
    },
    listen(_port, _host, callback) {
      callback();
    },
    once() {
      return this;
    },
  };

  runtimeCompat.loadNodeModule = () => ({
    createServer(handler) {
      requestHandler = handler;
      return fakeServer;
    },
  });

  try {
    await server.start();
    assert.equal(typeof requestHandler, "function");
    return await run(requestHandler);
  } finally {
    runtimeCompat.loadNodeModule = originalLoadNodeModule;
    await server.stop();
  }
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

test("LocalBridgeServer start wires request parsing and JSON responses without binding a real port", async () => {
  const service = new BridgeService(
    new MemoryRepository([{ path: "00 Home/Alpha.md", content: "# Alpha" }]),
    () => ({ allowedRoots: ["00 Home"] }),
  );
  const server = new LocalBridgeServer(service, () => ({
    host: "127.0.0.1",
    port: 27139,
    token: "secret-token",
    allowedClientCidrs: [],
  }));

  await withStartedServer(server, async (requestHandler) => {
    assert.equal(server.getBaseUrl(), "http://127.0.0.1:27139");

    const health = await dispatchRequest(requestHandler, {
      method: "GET",
      url: "/health",
      token: "secret-token",
    });
    assert.equal(health.statusCode, 200);
    assert.equal(health.headers["Content-Type"], "application/json; charset=utf-8");
    assert.equal(health.payload.ok, true);
    assert.equal(health.payload.result.notes_count, 1);

    const wrongMethod = await dispatchRequest(requestHandler, {
      method: "GET",
      url: "/v1/notes/read",
      token: "secret-token",
    });
    assert.equal(wrongMethod.statusCode, 405);
    assert.equal(wrongMethod.payload.ok, false);
    assert.equal(wrongMethod.payload.error.code, "method_not_allowed");

    const invalidJson = await dispatchRequest(requestHandler, {
      method: "POST",
      url: "/v1/notes/read",
      token: "secret-token",
      body: "{",
    });
    assert.equal(invalidJson.statusCode, 400);
    assert.equal(invalidJson.payload.ok, false);
    assert.equal(invalidJson.payload.error.code, "invalid_json");

    const payloadTooLarge = await dispatchRequest(requestHandler, {
      method: "POST",
      url: "/v1/notes/read",
      token: "secret-token",
      body: Buffer.alloc(1_000_001, "a"),
    });
    assert.equal(payloadTooLarge.statusCode, 413);
    assert.equal(payloadTooLarge.payload.ok, false);
    assert.equal(payloadTooLarge.payload.error.code, "payload_too_large");

    const read = await dispatchRequest(requestHandler, {
      method: "POST",
      url: "/v1/notes/read",
      token: "secret-token",
      body: { identifier: "Alpha" },
    });
    assert.equal(read.statusCode, 200);
    assert.equal(read.payload.ok, true);
    assert.equal(read.payload.result.note.path, "00 Home/Alpha.md");
  });
});
