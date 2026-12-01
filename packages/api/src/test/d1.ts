import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { D1Database, D1PreparedStatement } from "../env.js";

/** A SQLite-backed D1 shape for API behavior and migration tests. */
export interface TestD1 {
  DB: D1Database;
  sqlite: DatabaseSync;
  exec(sql: string): void;
  close(): void;
}

function sqliteValues(values: unknown[]): SQLInputValue[] {
  return values.map((value) => {
    if (
      value === null ||
      typeof value === "number" ||
      typeof value === "bigint" ||
      typeof value === "string" ||
      value instanceof Uint8Array ||
      value instanceof DataView
    ) {
      return value;
    }
    throw new TypeError("Unsupported SQLite test binding value.");
  });
}

/** Creates an isolated SQLite database with D1's prepared statement contract. */
export function createTestD1(): TestD1 {
  const sqlite = new DatabaseSync(":memory:");
  const DB: D1Database = {
    prepare(query: string): D1PreparedStatement {
      const statement = sqlite.prepare(query);
      let values: SQLInputValue[] = [];
      const prepared: D1PreparedStatement = {
        bind(...boundValues: unknown[]) {
          values = sqliteValues(boundValues);
          return prepared;
        },
        async first<T>() {
          const row = statement.get(...values);
          return (row as T | undefined) ?? null;
        },
        async all<T>() {
          return {
            results: statement.all(...values) as T[],
            success: true,
          };
        },
        async run() {
          statement.run(...values);
          return { results: [], success: true };
        },
      };
      return prepared;
    },
  };

  return {
    DB,
    sqlite,
    exec(sql: string) {
      sqlite.exec(sql);
    },
    close() {
      sqlite.close();
    },
  };
}
