/// <reference types="node" />
import {
  AppSchema,
  ownRowId,
  TABLE_DEFINITIONS,
  type PracticeData,
  type QueryRows,
  type WatchableDatabase,
  type WritableDatabase,
  type WriteContext,
} from "@kineo/data";
import { createDemoPractice } from "@kineo/data/demo";
import {
  logoFileError,
  type Invoice,
  type InvoiceStyle,
  type Patient,
  type PracticeSettings,
  type Profile,
} from "@kineo/shared";
import { queryResultFromMapped } from "@powersync/common";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { LiveStore, type LogoFunctions } from "../data/liveStore";
import { StoreError } from "../data/storeError";

/** SQL parameters as node:sqlite takes them; anything else is a mistake in the code under test. */
function sqlValues(values: unknown[] = []): SQLInputValue[] {
  return values.map((value) => {
    if (value === null || typeof value === "string" || typeof value === "number") return value;
    throw new Error(`Unsupported SQL parameter: ${typeof value}`);
  });
}

type Table = keyof typeof TABLE_DEFINITIONS;
type Row = Record<string, unknown>;

const toCamel = (name: string) =>
  name.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
const toSnake = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/** An object with snake_case keys, as the server stores them inside JSON columns. */
function snakeKeys(value: object): Row {
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [toSnake(key), inner]));
}

/** A value as SQLite stores it: flags as 0/1, objects and lists as JSON text. */
function columnValue(value: unknown): SQLInputValue {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" || typeof value === "number") return value;
  return JSON.stringify(value);
}

/**
 * A record's row, read off the schema: each column takes the record's field of the
 * same name in camelCase. The callers below fill in the columns whose shape differs
 * from the record's (the reverse of @kineo/data's mappers).
 */
function plainRow(table: Table, record: object): Row {
  const fields = new Map(Object.entries(record));
  const row: Row = { id: fields.get("id") };
  for (const column of Object.keys(TABLE_DEFINITIONS[table].columns)) {
    row[column] = fields.get(toCamel(column));
  }
  return row;
}

function profileRow(profile: Profile): Row {
  const row = plainRow("profiles", profile);
  row.id = ownRowId("profiles", profile.ownerId);
  const fields = [
    ["full_name", profile.fullName],
    ["title", profile.title],
    ["clinic_name", profile.clinicName],
    ["address", profile.address],
    ["phone", profile.phone],
  ] as const;
  for (const [name, field] of fields) {
    row[name] = field.value;
    row[`${name}_on_invoice`] = field.showOnInvoice;
  }
  return row;
}

function settingsRow(settings: PracticeSettings): Row {
  const row = plainRow("practice_settings", settings);
  row.id = ownRowId("practice_settings", settings.ownerId);
  const format = settings.invoiceNumberFormat;
  row.invoice_number_prefix = format.prefix;
  row.invoice_number_order = format.order.join(",");
  row.invoice_number_show_prefix = format.shown.prefix;
  row.invoice_number_show_year = format.shown.year;
  row.invoice_number_show_month = format.shown.month;
  row.invoice_number_separator = format.separator;
  row.invoice_number_digits = format.digits;
  row.custom_fields = settings.customFields.map(snakeKeys);
  return row;
}

function styleRow(style: InvoiceStyle): Row {
  return { ...plainRow("invoice_styles", style), id: ownRowId("invoice_styles", style.ownerId) };
}

function patientRow(patient: Patient): Row {
  const details = snakeKeys(patient.profileDetails);
  if (Array.isArray(details.contacts)) details.contacts = details.contacts.map(snakeKeys);
  return {
    ...plainRow("patients", patient),
    custom_details: patient.customDetails.map(snakeKeys),
    profile_details: details,
  };
}

function invoiceRow(invoice: Invoice): Row {
  const row = plainRow("invoices", invoice);
  // An invoice from before Bill to has none; its row's columns stay empty.
  const billTo = invoice.billTo;
  if (billTo === undefined) return row;
  row.bill_to_kind = billTo.kind;
  row.bill_to_name = billTo.name;
  row.bill_to_address = billTo.address;
  if (billTo.kind === "funding") {
    row.patient_funding_id = billTo.patientFundingId;
    row.bill_to_funding_name = billTo.fundingName;
    row.bill_to_details = billTo.details;
  }
  return row;
}

/** Every row of a practice, by the table it's stored in. */
function rowsByTable(data: PracticeData): Record<Table, Row[]> {
  return {
    profiles: [profileRow(data.profile)],
    practice_settings: [settingsRow(data.settings)],
    invoice_styles: [styleRow(data.invoiceStyle)],
    patients: data.patients.map(patientRow),
    price_items: data.priceItems.map((item) => plainRow("price_items", item)),
    invoices: data.invoices.map(invoiceRow),
    visits: data.visits.map((visit) => plainRow("visits", visit)),
    visit_items: data.visitItems.map((item) => plainRow("visit_items", item)),
    invoice_lines: data.lineItems.map((line) => plainRow("invoice_lines", line)),
    funding_types: data.fundingTypes.map((type) => ({
      ...plainRow("funding_types", type),
      details: type.details.map(snakeKeys),
    })),
    patient_fundings: data.patientFundings.map((funding) => plainRow("patient_fundings", funding)),
    note_templates: data.noteTemplates.map((template) => plainRow("note_templates", template)),
  };
}

/**
 * A real SQLite database (Node's built-in) holding `data`, shaped like PowerSync's
 * local database: AppSchema's tables plus the upload queue (`ps_crud`, left empty,
 * so no invoice is waiting for the server). Watched queries run again after every
 * write, straight after it commits.
 */
export function testDatabase(data: PracticeData): WatchableDatabase & WritableDatabase {
  const sqlite = new DatabaseSync(":memory:");
  for (const table of AppSchema.tables) {
    const columns = table.columns.map((column) => `${column.name} ${column.type}`).join(", ");
    sqlite.exec(`CREATE TABLE ${table.name} (id TEXT PRIMARY KEY, ${columns})`);
  }
  sqlite.exec("CREATE TABLE ps_crud (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT)");

  for (const [table, rows] of Object.entries(rowsByTable(data))) {
    for (const row of rows) {
      const columns = Object.keys(row);
      sqlite
        .prepare(
          `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
        )
        .run(...Object.values(row).map(columnValue));
    }
  }

  const tx: WriteContext = {
    execute: async (sql, values) => {
      const result = sqlite.prepare(sql).run(...sqlValues(values));
      return queryResultFromMapped({ rowsAffected: Number(result.changes) }, []);
    },
    getAll: async <T>(sql: string, values?: unknown[]) =>
      // The row type is the caller's to state, as with PowerSync.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      sqlite.prepare(sql).all(...sqlValues(values)) as T[],
    getOptional: async <T>(sql: string, values?: unknown[]) =>
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      (sqlite.prepare(sql).get(...sqlValues(values)) ?? null) as T | null,
  };

  async function inTransaction<T>(callback: (tx: WriteContext) => Promise<T>): Promise<T> {
    sqlite.exec("BEGIN");
    try {
      const result = await callback(tx);
      sqlite.exec("COMMIT");
      return result;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  }

  const watches = new Set<() => void>();
  const rerunWatches = () => {
    for (const run of watches) run();
  };

  return {
    async writeTransaction(callback) {
      const result = await inTransaction(callback);
      rerunWatches();
      return result;
    },
    watchWithCallback(sql, parameters, handler, options) {
      if (!handler) return;
      const run = () => {
        let result: QueryRows;
        try {
          result = { rows: { _array: sqlite.prepare(sql).all(...sqlValues(parameters)) } };
        } catch (error) {
          handler.onError?.(error instanceof Error ? error : new Error(String(error)));
          return;
        }
        handler.onResult(result);
      };
      watches.add(run);
      options?.signal?.addEventListener("abort", () => watches.delete(run));
      run();
    },
  };
}

/** Reads a file as a data URL, e.g. "data:image/png;base64,…". */
function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const unreadable = () =>
      reject(new StoreError("That logo couldn't be read. Choose the image again."));
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else unreadable();
    });
    reader.addEventListener("error", unreadable);
    reader.readAsDataURL(file);
  });
}

/** Logos kept as data URLs instead of in Storage. */
const dataUrlLogos: LogoFunctions = {
  upload: async (_ownerId, file) => {
    const problem = logoFileError(file);
    if (problem) throw new StoreError(problem);
    return readAsDataUrl(file);
  },
  dataUrl: async (path) => path,
  remove: async () => {},
};

/**
 * The app's own store (LiveStore, writing through PracticeWriter) over a fresh
 * in-memory database holding `initial` (the demo practice unless given). Its data
 * is read straight away and is up to date as soon as a write resolves.
 */
export class TestStore extends LiveStore {
  /** Never null here: the database is read before the constructor returns. */
  declare getState: () => PracticeData;

  constructor(initial: PracticeData = createDemoPractice()) {
    super(testDatabase(initial), initial.settings.ownerId, dataUrlLogos);
    this.start();
    const watched: () => PracticeData | null = this.getState;
    this.getState = () => {
      const data = watched();
      if (data === null) throw new Error("The test database hasn't been read.");
      return data;
    };
  }
}

/** `store` with some of its methods replaced; the rest still read and write its database. */
export function withChanges<Changes extends object>(store: TestStore, changes: Changes) {
  // Every store method is an own (arrow function) property, so copies keep working.
  return Object.assign({}, store, changes);
}
