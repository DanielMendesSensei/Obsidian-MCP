type RequireLike = (id: string) => unknown;

type NodeCryptoModule = {
  randomBytes?: (size: number) => Uint8Array | Buffer;
};

function base64UrlEncode(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64url");
  }

  let binary = "";
  for (const value of bytes) {
    binary += String.fromCharCode(value);
  }

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/u, "");
}

export function loadNodeModule<T>(
  ids: string[],
  requireFn: RequireLike = require as RequireLike,
): T | null {
  for (const id of ids) {
    try {
      return requireFn(id) as T;
    } catch {
      continue;
    }
  }
  return null;
}

export function createSecureToken(
  size = 32,
  requireFn: RequireLike = require as RequireLike,
  webCrypto: Crypto | undefined = globalThis.crypto,
): string {
  if (webCrypto?.getRandomValues) {
    const bytes = new Uint8Array(size);
    webCrypto.getRandomValues(bytes);
    return base64UrlEncode(bytes);
  }

  const cryptoModule = loadNodeModule<NodeCryptoModule>(["crypto", "node:crypto"], requireFn);
  if (cryptoModule?.randomBytes) {
    const bytes = cryptoModule.randomBytes(size);
    return base64UrlEncode(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  }

  throw new Error("No secure random source is available in this Obsidian runtime.");
}
