import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { drizzle, type RemoteCallback } from "drizzle-orm/sqlite-proxy";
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
  close: () => void;
  read<T>(operation: (db: ProxyDatabase) => Promise<T>): Promise<T>;
  write<T>(
    operation: (tx: Parameters<Parameters<ProxyDatabase["transaction"]>[0]>[0]) => Promise<T>,
  ): Promise<T>;
}

export async function createDatabase(path: string): Promise<CanvasDatabase> {
  if (path !== ":memory:") await mkdir(dirname(path), { recursive: true });
  const driver = await createQueryCallback(path);
  let db: ProxyDatabase;
  try {
    // Drizzle 0.45 get() consumes a row or undefined, unlike its declared array-only type.
    db = drizzle(driver.callback as RemoteCallback, { schema });
  } catch (error) {
    driver.close();
    throw error;
  }
  try {
    for (const name of ["0000_canvas.sql", "0001_images.sql"]) {
      const migrationUrl = new URL(`../../../drizzle/${name}`, import.meta.url);
      const migration = await readFile(fileURLToPath(migrationUrl), "utf8");
      for (const statement of migration
        .split("--> statement-breakpoint")
        .map((part) => part.trim())
        .filter(Boolean)) {
        await db.run(sql.raw(statement));
      }
    }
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
  return {
    db,
    runtime: driver.runtime,
    close: driver.close,
    read: (operation) => exclusive(() => operation(db)),
    write: (operation) => exclusive(() => db.transaction(operation, { behavior: "immediate" })),
  };
}
