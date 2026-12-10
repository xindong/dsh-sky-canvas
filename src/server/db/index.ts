import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { drizzle, type RemoteCallback } from "drizzle-orm/sqlite-proxy";
import { adoptImageAssets } from "./adopt-assets.js";
import { ChangeBus } from "./changes.js";
import { migrateDatabase } from "./migrations.js";
import * as schema from "./schema.js";

type QueryMethod = "all" | "get" | "run" | "values";
type SqliteParam = string | number | bigint | null | Uint8Array;
type QueryResult = { rows: unknown[] | unknown[][] | undefined };
type QueryCallback = (
  query: string,
  params: unknown[],
  method: QueryMethod,
) => Promise<QueryResult>;
type ProxyDatabase = ReturnType<typeof drizzle<typeof schema>>;
type WriteQueue = { tail: Promise<void> };
/** The table a mutating statement writes to; null for reads and transaction control. */
const MUTATION =
  /^\s*(?:insert(?:\s+or\s+\w+)?\s+into|replace\s+into|update(?:\s+or\s+\w+)?|delete\s+from)\s+["`]?(\w+)/i;

function normalizeParams(params: unknown[]): SqliteParam[] {
  return params.map((value) => {
    if (
      value === null ||
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "bigint"
    )
      return value;
    if (typeof value === "boolean") return value ? 1 : 0;
    if (value instanceof Uint8Array) return value;
    throw new TypeError(`Unsupported SQLite parameter: ${Object.prototype.toString.call(value)}`);
  });
}

async function createQueryCallback(
  path: string,
): Promise<{ callback: QueryCallback; close: () => void; runtime: "bun" | "node" }> {
  if (typeof Bun !== "undefined") {
    const bunSqlite = await import("bun:sqlite");
    const connection = new bunSqlite.Database(path, { create: true, readwrite: true });
    try {
      connection.exec(
        "PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL; PRAGMA cache_size = -64000;",
      );
      if (path !== ":memory:") connection.exec("PRAGMA journal_mode = WAL;");
    } catch (error) {
      connection.close();
      throw error;
    }
    return {
      runtime: "bun",
      close: () => connection.close(),
      callback: async (query, params, method) => {
        const statement = connection.query(query);
        const values = normalizeParams(params);
        if (method === "run") {
          statement.run(...values);
          return { rows: [] };
        }
        const rows = statement.values(...values);
        return { rows: method === "get" ? rows[0] : rows };
      },
    };
  }
  const nodeSqlite = await import("node:sqlite");
  const connection = new nodeSqlite.DatabaseSync(path);
  try {
    connection.exec(
      "PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL; PRAGMA cache_size = -64000;",
    );
    if (path !== ":memory:") connection.exec("PRAGMA journal_mode = WAL;");
  } catch (error) {
    connection.close();
    throw error;
  }
  return {
    runtime: "node",
    close: () => connection.close(),
    callback: async (query, params, method) => {
      const statement = connection.prepare(query);
      statement.setReturnArrays(true);
      const values = normalizeParams(params);
      if (method === "run") {
        statement.run(...values);
        return { rows: [] };
      }
      if (method === "get") {
        const row = statement.get(...values);
        return { rows: row as unknown[] | undefined };
      }
      const rows = statement.all(...values);
      return { rows: rows as unknown as unknown[][] };
    },
  };
}

export interface CanvasDatabase {
  db: ProxyDatabase;
  runtime: "bun" | "node";
  /** Tables written by each committed transaction; reads and rollbacks stay silent. */
  changes: ChangeBus;
  close: () => void;
  read<T>(operation: (db: ProxyDatabase) => Promise<T>): Promise<T>;
  write<T>(
    operation: (tx: Parameters<Parameters<ProxyDatabase["transaction"]>[0]>[0]) => Promise<T>,
  ): Promise<T>;
}

export async function createDatabase(path: string): Promise<CanvasDatabase> {
  if (path !== ":memory:") await mkdir(dirname(path), { recursive: true });
  const driver = await createQueryCallback(path);
  let touched = new Set<string>();
  const callback: QueryCallback = (query, params, method) => {
    const table = MUTATION.exec(query)?.[1];
    if (table) touched.add(table);
    return driver.callback(query, params, method);
  };
  let db: ProxyDatabase;
  try {
    // Drizzle 0.45 get() consumes a row or undefined, unlike its declared array-only type.
    db = drizzle(callback as RemoteCallback, { schema });
  } catch (error) {
    driver.close();
    throw error;
  }
  try {
    await migrateDatabase(db);
    await adoptImageAssets(db);
  } catch (error) {
    driver.close();
    throw error;
  }
  const queue: WriteQueue = { tail: Promise.resolve() };
  const exclusive = async <T>(operation: () => Promise<T>): Promise<T> => {
    const previous = queue.tail;
    let release!: () => void;
    queue.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await operation();
    } finally {
      release();
    }
  };
  const changes = new ChangeBus();
  // Statements run only inside the queue, so `touched` belongs to exactly one operation.
  const run = async <T>(operation: () => Promise<T>): Promise<T> => {
    const { result, tables } = await exclusive(async () => {
      touched = new Set();
      const result = await operation();
      return { result, tables: touched };
    });
    if (tables.size) changes.emit(tables);
    return result;
  };
  return {
    db,
    runtime: driver.runtime,
    changes,
    close: () => {
      changes.close();
      driver.close();
    },
    read: (operation) => run(() => operation(db)),
    write: (operation) => run(() => db.transaction(operation, { behavior: "immediate" })),
  };
}
