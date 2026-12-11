import type { AuthTokens } from "@/types/auth";

type StoredTokens = { accessToken: string | null; refreshToken: string | null };
type Storage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

const TOKEN_KEY = "salonox.tokens.v1";
const INSTALL_KEY = "salonox.secureStorageInstalled.v1";
const LEGACY_KEYS = ["salonox.accessToken", "salonox.refreshToken"];
const emptyTokens = (): StoredTokens => ({ accessToken: null, refreshToken: null });

export function createTokenVault(protectedStorage: Pick<Storage, "getItem" | "setItem">, legacy: Storage) {
  let pending: Promise<unknown> = Promise.resolve();
  // The decrypted tokens, held for the life of the process. Every API request
  // reads them, and the uncached path costs an AsyncStorage read, two
  // AsyncStorage deletes and a SecureStore decrypt — all serialized through
  // `pending`, so a screen firing ten requests paid it ten times over, one
  // after another. `null` means "not read yet"; the cache is dropped before
  // each write and refilled after it, so a failed write never leaves a stale
  // value behind.
  let cached: StoredTokens | null = null;
  // The one-time legacy migration and the cleanup that follows it. Both are
  // persisted (INSTALL_KEY), so this flag only keeps a single launch from
  // re-checking storage on every read; a fresh install still migrates.
  let settled = false;
  const run = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = pending.then(operation);
    pending = result.catch(() => undefined);
    return result;
  };
  const removeLegacyTokens = async () => {
    await Promise.all(LEGACY_KEYS.map((key) => legacy.removeItem(key)));
  };
  const write = (tokens: StoredTokens) => protectedStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
  const settleLegacyStorage = async () => {
    if (settled) return;
    if (!(await legacy.getItem(INSTALL_KEY))) {
      const [accessToken, refreshToken] = await Promise.all(LEGACY_KEYS.map((key) => legacy.getItem(key)));
      await write({ accessToken, refreshToken });
      await legacy.setItem(INSTALL_KEY, "1");
    }
    await removeLegacyTokens();
    settled = true;
  };
  const read = async (): Promise<StoredTokens> => {
    if (cached) return cached;
    await settleLegacyStorage();
    const raw = await protectedStorage.getItem(TOKEN_KEY);
    if (raw === null) {
      cached = emptyTokens();
      return cached;
    }
    const tokens: unknown = JSON.parse(raw);
    if (!tokens || typeof tokens !== "object" ||
      !("accessToken" in tokens) || !("refreshToken" in tokens) ||
      (tokens.accessToken !== null && typeof tokens.accessToken !== "string") ||
      (tokens.refreshToken !== null && typeof tokens.refreshToken !== "string")) {
      throw new Error("Stored session is invalid. Please sign in again.");
    }
    cached = tokens as StoredTokens;
    return cached;
  };
  const replace = async (tokens: StoredTokens) => {
    cached = null;
    // Settled first, not after: the migration writes the legacy pair into
    // TOKEN_KEY, so running it afterwards would overwrite the tokens being
    // saved here on the first write of a fresh install.
    await settleLegacyStorage();
    await write(tokens);
    cached = tokens;
  };
  return {
    // A copy, not the cached object: callers used to get a fresh object every
    // time, and one of them mutating the shared value would now poison every
    // later read. `salonox.tokens.v1` has no other writer, so nothing else can
    // make the cache stale.
    getTokens: () => run(async () => ({ ...(await read()) })),
    setTokens: (tokens: AuthTokens) => run(() => replace(tokens)),
    updateAccessToken: (accessToken: string) => run(async () => {
      const tokens = await read();
      await replace({ ...tokens, accessToken });
    }),
    clear: () => run(() => replace(emptyTokens())),
  };
}
