import type { WriteEnvironment } from "@kineo/data";
import { describe, expect, it, vi } from "vitest";
import { fakeDatabase } from "./fake-database";
import { PracticeStore } from "./practice-store";

const NOW = "2026-11-12T17:00:00.000Z";
const ENV: WriteEnvironment = {
  ownerId: "owner_test",
  now: () => NOW,
  today: () => "2026-11-12",
  newId: () => "00000000-0000-4000-8000-000000000001",
};

const PATIENT_ROW = {
  id: "11111111-1111-4111-8111-111111111111",
  owner_id: "owner_test",
  full_name: "Jordan Sample",
  reason_for_visit: null,
  created_at: NOW,
  updated_at: NOW,
};

function setUp(options?: Parameters<typeof fakeDatabase>[0]) {
  const fake = fakeDatabase(options);
  const store = new PracticeStore(fake.db, ENV);
  const listener = vi.fn<() => void>();
  store.subscribe(listener);
  return { ...fake, store, listener };
}

describe("PracticeStore", () => {
  it("is loading until started and every table has been read", () => {
    const { store, opened, params, answerAll } = setUp();
    expect(store.getState()).toEqual({ status: "loading" });
    store.start();
    expect(opened()).toBe(1);
    expect(store.getState()).toEqual({ status: "loading" });
    // Only this owner's rows are read.
    expect(params().length).toBe(12);
    expect(params().every((p) => p.length === 1 && p[0] === "owner_test")).toBe(true);

    answerAll();
    const state = store.getState();
    expect(state.status).toBe("ready");
    expect(state.status === "ready" && state.data.patients).toEqual([]);
  });

  it("shows an empty practice's defaults, and rows as they change", () => {
    const { store, listener, answerAll } = setUp();
    store.start();
    answerAll();
    listener.mockClear();

    answerAll({ patients: [PATIENT_ROW] });
    const state = store.getState();
    expect(state.status === "ready" && state.data.patients.map((p) => p.fullName)).toEqual([
      "Jordan Sample",
    ]);
    expect(state.status === "ready" && state.data.settings.ownerId).toBe("owner_test");
    expect(listener).toHaveBeenCalled();
  });

  it("leaves out a row it can't read and still shows the rest", () => {
    const { store, answerAll } = setUp();
    store.start();
    answerAll({ patients: [PATIENT_ROW] });
    expect(store.hasRowsLeftOut()).toBe(false);
    answerAll({ patients: [PATIENT_ROW, { ...PATIENT_ROW, id: "bad", full_name: null }] });
    const state = store.getState();
    expect(state.status === "ready" && state.data.patients.length).toBe(1);
    // Remembered for the session, so the screens can say so once.
    expect(store.hasRowsLeftOut()).toBe(true);
    answerAll({ patients: [PATIENT_ROW] });
    expect(store.hasRowsLeftOut()).toBe(true);
  });

  it("fails when the database can't be opened, and recovers on another start", async () => {
    let works = false;
    const { store, answerAll } = setUp({
      open: () => (works ? Promise.resolve() : Promise.reject(new Error("no disk"))),
    });
    store.start();
    await vi.waitFor(() => expect(store.getState()).toEqual({ status: "failed" }));

    works = true;
    store.start();
    expect(store.getState()).toEqual({ status: "loading" });
    answerAll();
    expect(store.getState().status).toBe("ready");
  });

  it("fails when a query fails before anything was read, but keeps data already shown", () => {
    const first = setUp();
    first.store.start();
    first.failQuery("patients");
    expect(first.store.getState()).toEqual({ status: "failed" });

    const second = setUp();
    second.store.start();
    second.answerAll();
    second.failQuery("patients");
    expect(second.store.getState().status).toBe("ready");
  });

  it("stops watching when stopped, and ignores a late failure to open", async () => {
    const rejects: ((error: Error) => void)[] = [];
    const promise = new Promise<void>((_resolve, reject) => rejects.push(reject));
    const { store, watching } = setUp({ open: () => promise });
    store.start();
    expect(watching()).toBe(12);
    store.stop();
    expect(watching()).toBe(0);
    rejects[0]?.(new Error("too late"));
    await promise.catch(() => {});
    expect(store.getState()).toEqual({ status: "loading" });
  });

  it("offers a writer for the same owner", () => {
    const { store } = setUp();
    expect(store.writer).toBeDefined();
  });

  it("knows which invoices haven't reached the server, as that changes", () => {
    const { store, listener, answerAll, setPending } = setUp();
    store.start();
    answerAll();
    expect(store.isInvoicePending("inv-1")).toBe(false);
    listener.mockClear();

    setPending(["inv-1", "inv-2"]);
    expect(store.isInvoicePending("inv-1")).toBe(true);
    expect(store.isInvoicePending("inv-3")).toBe(false);
    expect(listener).toHaveBeenCalled();

    setPending([]);
    expect(store.isInvoicePending("inv-1")).toBe(false);

    // After stopping, a late answer changes nothing.
    store.stop();
    setPending(["inv-1"]);
    expect(store.isInvoicePending("inv-1")).toBe(false);
  });

  it("completes onboarding through the writer: saves the choices, marks it set up, adds templates", async () => {
    const { store, writes } = setUp();
    store.start();
    const settings = await store.completeOnboarding({
      practiceType: "care_home",
      personTerm: null,
      patientFieldGroups: null,
      billingPayers: ["family", "funder"],
      invoiceFrequency: "monthly",
      draftDay: 5,
    });
    expect(settings.practiceType).toBe("care_home");
    expect(settings.onboardedAt).toBe(NOW);
    expect(settings.draftDay).toBe(5);
    const settingsWrite = writes.find((write) => write.sql.includes("practice_settings"));
    expect(settingsWrite?.parameters).toContain(NOW);
    expect(settingsWrite?.parameters).toContain("monthly");
    expect(settingsWrite?.parameters).toContain(JSON.stringify(["family", "funder"]));
    expect(writes.some((write) => write.sql.includes("INSERT INTO note_templates"))).toBe(true);
  });

  it("refuses an onboarding with no payer, and writes nothing", async () => {
    const { store, writes } = setUp();
    store.start();
    await expect(
      store.completeOnboarding({
        practiceType: "physio",
        personTerm: null,
        patientFieldGroups: null,
        billingPayers: [],
        invoiceFrequency: "per_visit",
        draftDay: 1,
      }),
    ).rejects.toThrow("Choose between one and four different payers.");
    expect(writes).toEqual([]);
  });

  describe("structured notes", () => {
    const TEMPLATE_ID = "cccccccc-0000-4000-8000-000000000001";
    const VISIT_ID = "aaaaaaaa-0000-4000-8000-000000000001";
    const TEMPLATE_ROW = {
      id: TEMPLATE_ID,
      owner_id: "owner_test",
      name: "SOAP note",
      description: null,
      sections: JSON.stringify([
        { id: "subjective", label: "Subjective", kind: "text" },
        { id: "plan", label: "Plan", kind: "text" },
      ]),
      is_default: 1,
      position: 0,
      archived_at: null,
      created_at: NOW,
      updated_at: NOW,
    };
    const VISIT_ROW = {
      id: VISIT_ID,
      owner_id: "owner_test",
      patient_id: PATIENT_ROW.id,
      visit_date: "2026-11-10",
      note: "Old note.",
      note_edited_at: NOW,
      invoice_id: null,
      template_id: null,
      sections: null,
      created_at: NOW,
      updated_at: NOW,
    };

    function lookup(paidVisit = false) {
      return (sql: string) => {
        if (sql.includes("FROM note_templates")) return TEMPLATE_ROW;
        if (sql.includes("FROM patients")) return PATIENT_ROW;
        if (sql.includes("FROM visits")) {
          return { ...VISIT_ROW, invoice_status: paidVisit ? "paid" : null };
        }
        return null;
      };
    }

    it("saves a new visit from a template's sections, with the note filled from them", async () => {
      const { store, writes } = setUp({ lookup: lookup() });
      store.start();
      const visit = await store.saveVisit(PATIENT_ROW.id, "ignored", undefined, [], {
        templateId: TEMPLATE_ID,
        sections: { subjective: "Knee feels stronger.", plan: "Keep going." },
      });
      expect(visit.templateId).toBe(TEMPLATE_ID);
      expect(visit.sections).toEqual({ subjective: "Knee feels stronger.", plan: "Keep going." });
      expect(visit.note).toContain("Knee feels stronger.");
      expect(visit.note).not.toContain("ignored");
      const insert = writes.find((write) => write.sql.includes("INSERT INTO visits"));
      expect(insert?.parameters).toContain(TEMPLATE_ID);
    });

    it("still saves a plain note without a template", async () => {
      const { store } = setUp({ lookup: lookup() });
      store.start();
      const visit = await store.saveVisit(PATIENT_ROW.id, "  Made-up note.  ", "2026-11-10");
      expect(visit.note).toBe("Made-up note.");
      expect(visit.visitDate).toBe("2026-11-10");
      expect(visit.templateId).toBeNull();
    });

    it("rewrites a visit's sections, and refuses once its invoice is paid", async () => {
      const { store, writes } = setUp({ lookup: lookup() });
      store.start();
      const next = await store.saveVisitSections(VISIT_ID, TEMPLATE_ID, { plan: "Rest." });
      expect(next.sections).toEqual({ plan: "Rest." });
      expect(next.note).toContain("Rest.");
      expect(writes.some((write) => write.sql.startsWith("UPDATE visits SET note"))).toBe(true);

      const paid = setUp({ lookup: lookup(true) });
      paid.store.start();
      await expect(
        paid.store.saveVisitSections(VISIT_ID, TEMPLATE_ID, { plan: "Rest." }),
      ).rejects.toThrow("This note is on a paid invoice and can't be changed.");
    });

    it("refuses sections that aren't the template's", async () => {
      const { store } = setUp({ lookup: lookup() });
      store.start();
      await expect(
        store.saveVisit(PATIENT_ROW.id, "", undefined, [], {
          templateId: TEMPLATE_ID,
          sections: { assessment: "Text" },
        }),
      ).rejects.toThrow("Those sections don't belong to this template.");
    });
  });
});
