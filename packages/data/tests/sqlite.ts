import { queryResultFromMapped } from "@powersync/common";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { AppSchema, type WritableDatabase, type WriteContext } from "../src";

/** SQL parameters as node:sqlite takes them; anything else is a mistake in the test. */
function sqlValues(values: unknown[] = []): SQLInputValue[] {
  return values.map((value) => {
    if (value === null || typeof value === "string" || typeof value === "number") return value;
    throw new Error(`Unsupported SQL parameter: ${typeof value}`);
  });
}

/**
 * A real SQLite database (Node's built-in) with the eight tables from AppSchema,
 * standing in for PowerSync's local database, whose tables look the same to SQL.
 */
export function testDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  for (const table of AppSchema.tables) {
    const columns = table.columns.map((column) => `${column.name} ${column.type}`).join(", ");
    sqlite.exec(`CREATE TABLE ${table.name} (id TEXT PRIMARY KEY, ${columns})`);
  }
  // PowerSync's upload queue, as PowerSync creates it; empty unless a test queues a change.
  sqlite.exec(
    "CREATE TABLE ps_crud (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT, tx_id INTEGER)",
  );

  const tx: WriteContext = {
    execute: async (sql, values) => {
      const result = sqlite.prepare(sql).run(...sqlValues(values));
      return queryResultFromMapped({ rowsAffected: Number(result.changes) }, []);
    },
    getAll: async <T>(sql: string, values?: unknown[]) => {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      return sqlite.prepare(sql).all(...sqlValues(values)) as T[];
    },
    getOptional: async <T>(sql: string, values?: unknown[]) => {
      const row = sqlite.prepare(sql).get(...sqlValues(values)) ?? null;
      // Like PowerSync's getOptional, the row type is the caller's to state.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      return row as T | null;
    },
  };

  const db: WritableDatabase = {
    async writeTransaction(callback) {
      sqlite.exec("BEGIN");
      try {
        const result = await callback(tx);
        sqlite.exec("COMMIT");
        return result;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };

  /** Every row of a table, typed as that table's row, for checking what was written. */
  function rows<Row>(table: string): Row[] {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return sqlite.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as Row[];
  }
  const run = (sql: string, ...values: SQLInputValue[]) => sqlite.prepare(sql).run(...values);
  /** Runs any query and returns its rows, for checking SQL the code uses. */
  const all = (sql: string, ...values: SQLInputValue[]) => sqlite.prepare(sql).all(...values);
  /** Queues an invoice's creation for upload, as PowerSync does until it reaches the server. */
  const queueInvoiceUpload = (invoiceId: string) =>
    run(
      "INSERT INTO ps_crud (data) VALUES (?)",
      JSON.stringify({ op: "PUT", type: "invoices", id: invoiceId, data: {} }),
    );
  return { db, rows, run, all, queueInvoiceUpload };
}

/** A profile with a made-up name shown on invoices, so sends have a sender. */
export const SENDER_PROFILE = {
  fullName: { value: "Sam Example", showOnInvoice: true },
  title: { value: "", showOnInvoice: false },
  clinicName: { value: "", showOnInvoice: false },
  address: { value: "", showOnInvoice: false },
  phone: { value: "", showOnInvoice: false },
};
