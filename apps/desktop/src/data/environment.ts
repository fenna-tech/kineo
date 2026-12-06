import type { WriteEnvironment } from "@kineo/data";

const pad = (n: number) => n.toString().padStart(2, "0");

function localDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The clock, today's local date and new IDs, from the browser. */
export const browserEnvironment: Omit<WriteEnvironment, "ownerId"> = {
  now: () => new Date().toISOString(),
  today: () => localDate(new Date()),
  newId: () => crypto.randomUUID(),
};
