/**
 * Where the engagement ledger's files live (engagement-ledger.ts).
 *
 * Two homes, chosen like word reports (word-report-store.server.ts):
 * - With a Supabase service key (the deployed app): objects in the private Storage
 *   bucket `engagement`, created on first write. Storage is plain file storage, not
 *   database tables; the hosted Cloudflare build has no writable disk of its own.
 * - Without one (local development): files under
 *   src/features/vocabulary/data/engagement/ (gitignored), written atomically.
 *
 * A read that fails for any reason other than "not there" throws, so the ledger never
 * mistakes an outage for an empty file and folds the wrong totals.
 *
 * Exports: engagementBlobStore, engagementStoreKind, createFsBlobStore
 * Depends on: node:fs/promises, Supabase admin client (lazy), ./engagement-ledger
 */

import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { BlobStore } from "./engagement-ledger";

const BUCKET = "engagement";
const LOCAL_ROOT = resolve(process.cwd(), "src/features/vocabulary/data/engagement");
const LIST_PAGE = 1000;
const MAX_LIST_PAGES = 10;

/** Which store this server writes to. */
export function engagementStoreKind(): "supabase" | "file" {
  return process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY ? "supabase" : "file";
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === "ENOENT";
}

/**
 * A BlobStore over a local folder.
 * @param root Absolute folder every path is resolved under.
 */
export function createFsBlobStore(root: string): BlobStore {
  const full = (path: string) => join(root, path);
  return {
    async read(path) {
      try {
        return await readFile(full(path), "utf8");
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
    },
    async write(path, body) {
      const target = full(path);
      await mkdir(dirname(target), { recursive: true });
      const bytes = new Uint8Array(4);
      crypto.getRandomValues(bytes);
      const tmp = `${target}.${Array.from(bytes, (b) => b.toString(16)).join("")}.tmp`;
      await writeFile(tmp, body, "utf8");
      await rename(tmp, target);
    },
    async list(dir) {
      try {
        return (await readdir(full(dir))).filter((name) => !name.endsWith(".tmp"));
      } catch (error) {
        if (isMissing(error)) return [];
        throw error;
      }
    },
    async remove(paths) {
      await Promise.all(paths.map((path) => rm(full(path), { force: true })));
    },
  };
}

function createSupabaseBlobStore(): BlobStore {
  const bucket = async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return supabaseAdmin.storage.from(BUCKET);
  };
  let bucketReady = false;
  const ensureBucket = async () => {
    if (bucketReady) return;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.storage.createBucket(BUCKET, { public: false });
    // "already exists" is the usual answer after the first server made it.
    if (error && !/exist/i.test(error.message)) throw error;
    bucketReady = true;
  };

  return {
    async read(path) {
      const files = await bucket();
      const { data, error } = await files.download(path);
      if (!error) return await data.text();
      const { data: present } = await files.exists(path);
      if (!present) return null;
      throw error;
    },
    async write(path, body) {
      const files = await bucket();
      const upload = () =>
        files.upload(path, body, { contentType: "application/json", upsert: true });
      let { error } = await upload();
      if (error && !bucketReady) {
        // Most likely the bucket does not exist yet: make it once and retry.
        await ensureBucket();
        ({ error } = await upload());
      }
      if (error) throw error;
      bucketReady = true;
    },
    async list(dir) {
      const files = await bucket();
      const names: string[] = [];
      for (let page = 0; page < MAX_LIST_PAGES; page++) {
        const { data, error } = await files.list(dir, {
          limit: LIST_PAGE,
          offset: page * LIST_PAGE,
          sortBy: { column: "name", order: "asc" },
        });
        if (error) {
          // A bucket that does not exist yet simply holds nothing.
          if (/not.?found/i.test(error.message)) return names;
          throw error;
        }
        // Folders come back with a null id; only files are wanted.
        for (const item of data) if (item.id) names.push(item.name);
        if (data.length < LIST_PAGE) break;
      }
      return names;
    },
    async remove(paths) {
      if (paths.length === 0) return;
      const files = await bucket();
      for (let start = 0; start < paths.length; start += LIST_PAGE) {
        const { error } = await files.remove(paths.slice(start, start + LIST_PAGE));
        if (error) throw error;
      }
    },
  };
}

let store: BlobStore | null = null;

/** The process's engagement store, picked once. */
export function engagementBlobStore(): BlobStore {
  if (!store) {
    store =
      engagementStoreKind() === "supabase"
        ? createSupabaseBlobStore()
        : createFsBlobStore(LOCAL_ROOT);
  }
  return store;
}
