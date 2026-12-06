import type { PracticeData } from "@kineo/data";
import { createDemoPractice } from "@kineo/data/demo";
import { describe, expect, it } from "vitest";
import { TestStore } from "./testStore";

/** The data with every list in id order, since the database reads them in its own order. */
function byId(data: PracticeData): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key,
      Array.isArray(value)
        ? value.toSorted((a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id))
        : value,
    ]),
  );
}

describe("TestStore", () => {
  it("reads back every field of the practice it was seeded with", () => {
    // Fields a record leaves out read back with the database's defaults, as in the app.
    expect(byId(new TestStore().getState())).toMatchObject(byId(createDemoPractice()));
  });

  it("is up to date as soon as a write resolves", async () => {
    const store = new TestStore();
    const patient = store.getState().patients[0];
    if (!patient) throw new Error("The demo practice has patients.");
    const visit = await store.saveVisit(patient.id, "Knee exercises reviewed.");
    expect(store.getState().visits.find((v) => v.id === visit.id)?.note).toBe(
      "Knee exercises reviewed.",
    );
  });
});
