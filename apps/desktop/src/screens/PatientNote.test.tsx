import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoPractice } from "@kineo/data/demo";
import { renderApp } from "../test/render";
import { TestStore } from "../test/testStore";

// Made-up demo patients.
const morgan = "5eed0000-0000-4000-8000-000000000201";
const jordan = "5eed0000-0000-4000-8000-000000000203";
// Jordan's 28 Oct visit: not on an invoice, with two items.
const jordanItemsVisit = "5eed0000-0000-4000-8000-000000000405";
// Morgan's 22 Oct visit is on a sent invoice; the 1 Oct visit is on a paid one.
const morganSentVisit = "5eed0000-0000-4000-8000-000000000403";

beforeEach(() => {
  // Only the date is faked (to Thursday 12 November 2026), so typing and clicking carry on as normal.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 12, 10, 42));
});
afterEach(() => {
  vi.useRealTimers();
});

const card = () => within(screen.getByRole("region", { name: /^(Today|Visit on)/ }));

/** A store where `patientId` already has a note saved today. */
async function storeWithTodaysNote(patientId: string, note = "Morning session.") {
  const store = new TestStore();
  const visit = await store.saveVisit(patientId, note);
  return { store, visit };
}

async function chooseTemplate(user: ReturnType<typeof renderApp>["user"], name: string) {
  await user.click(screen.getByRole("button", { name: /^Template, / }));
  await user.click(await screen.findByRole("menuitemradio", { name }));
}

async function addItem(user: ReturnType<typeof renderApp>["user"], name: string) {
  await user.click(card().getByRole("button", { name: "Add item" }));
  await user.click(await screen.findByRole("menuitem", { name: new RegExp(name) }));
}

describe("PatientNote: the screen", () => {
  it("names the patient in the back link, with who they are billed to", async () => {
    const { user, router } = renderApp(`/patients/${morgan}/note`);
    expect(screen.getByRole("heading", { level: 1, name: "Morgan Testcase" })).toBeTruthy();
    expect(screen.getByText("Self-pay")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Back to Morgan Testcase" }));
    expect(router.state.location.pathname).toBe(`/patients/${morgan}`);
  });

  it("offers Create invoice with the number of visits, only when there are some", () => {
    const first = renderApp(`/patients/${jordan}/note`);
    expect(screen.getByRole("button", { name: "Create invoice (2 visits)" })).toBeTruthy();
    first.unmount();
    renderApp(`/patients/${morgan}/note`);
    expect(screen.queryByRole("button", { name: /^Create invoice/ })).toBeNull();
  });

  it("creates the invoice from the header", async () => {
    const { user, router } = renderApp(`/patients/${jordan}/note`);
    await user.click(screen.getByRole("button", { name: "Create invoice (2 visits)" }));
    expect(await screen.findByRole("heading", { level: 1, name: "INV-0004" })).toBeTruthy();
    expect(router.state.location.pathname).toMatch(/^\/invoices\//);
  });

  it("goes Home for a patient that doesn't exist", () => {
    const { router } = renderApp("/patients/missing/note");
    expect(router.state.location.pathname).toBe("/");
  });

  it("starts in the default template and lists the templates beside it", () => {
    renderApp(`/patients/${morgan}/note`);
    expect(screen.getByRole("button", { name: "Template, SOAP note" })).toBeTruthy();
    for (const label of ["Subjective", "Objective", "Assessment", "Plan"]) {
      expect(card().getByRole("textbox", { name: label })).toBeTruthy();
    }
    const templates = within(screen.getByRole("region", { name: "Templates" }));
    expect(templates.getByRole("button", { name: /SOAP note/ }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(templates.getByRole("button", { name: /Treatment note/ })).toBeTruthy();
    expect(templates.getByRole("button", { name: /Blank note/ })).toBeTruthy();
    expect(templates.getByRole("link", { name: "Edit in Settings" }).getAttribute("href")).toBe(
      "/settings/note-templates",
    );
  });

  it("switches template from the menu or the panel", async () => {
    const { user } = renderApp(`/patients/${morgan}/note`);
    await chooseTemplate(user, "Treatment note");
    expect(card().getByRole("textbox", { name: "Treatment" })).toBeTruthy();
    expect(card().queryByRole("textbox", { name: "Subjective" })).toBeNull();
    await user.click(
      within(screen.getByRole("region", { name: "Templates" })).getByRole("button", {
        name: /Blank note/,
      }),
    );
    expect(card().getByRole("textbox", { name: "Note" })).toBeTruthy();
  });

  it("lists earlier visits and links each to editing it", async () => {
    const { user, router } = renderApp(`/patients/${morgan}/note?visit=${morganSentVisit}`);
    const earlier = within(screen.getByRole("region", { name: "Earlier visits" }));
    expect(earlier.getAllByRole("link")).toHaveLength(3);
    await user.click(earlier.getByRole("link", { name: "Edit note, 15 Oct" }));
    expect(router.state.location.search).toBe("?visit=5eed0000-0000-4000-8000-000000000402");
  });
});

describe("PatientNote: saving a new note", () => {
  it("saves the sections as today's visit, confirms it and returns to the patient", async () => {
    const { user, store, router } = renderApp(`/patients/${morgan}/note`);
    await user.type(card().getByRole("textbox", { name: "Subjective" }), "Made-up complaint.");
    await user.type(card().getByRole("textbox", { name: "Plan" }), "Made-up plan.");
    await user.click(card().getByRole("button", { name: "Save note" }));

    expect(await screen.findByText("Note saved")).toBeTruthy();
    const saved = store.getState().visits[0];
    expect(saved).toMatchObject({
      patientId: morgan,
      visitDate: "2026-11-12",
      invoiceId: null,
      sections: { subjective: "Made-up complaint.", plan: "Made-up plan." },
    });
    expect(saved?.templateId).not.toBeNull();
    expect(saved?.note).toBe("Subjective: Made-up complaint.\nPlan: Made-up plan.");
    expect(router.state.location.pathname).toBe(`/patients/${morgan}`);
  });

  it("saves a plain note when the template is Blank note", async () => {
    const { user, store } = renderApp(`/patients/${morgan}/note`);
    await chooseTemplate(user, "Blank note");
    await user.type(card().getByRole("textbox", { name: "Note" }), "Made-up plain note.");
    await user.click(card().getByRole("button", { name: "Save note" }));
    await screen.findByText("Note saved");
    expect(store.getState().visits[0]).toMatchObject({
      note: "Made-up plain note.",
      templateId: null,
      sections: null,
    });
  });

  it("won't save an empty note and says what to do", async () => {
    const { user, store, router } = renderApp(`/patients/${morgan}/note`);
    await user.click(card().getByRole("button", { name: "Save note" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Write a note before saving the visit.",
    );
    expect(store.getState().visits).toHaveLength(7);
    expect(router.state.location.pathname).toBe(`/patients/${morgan}/note`);
    await user.type(card().getByRole("textbox", { name: "Plan" }), "x");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("discards without saving", async () => {
    const { user, store, router } = renderApp(`/patients/${morgan}/note`);
    await user.type(card().getByRole("textbox", { name: "Plan" }), "Never saved.");
    await user.click(card().getByRole("button", { name: "Discard" }));
    expect(router.state.location.pathname).toBe(`/patients/${morgan}`);
    expect(store.getState().visits).toHaveLength(7);
  });

  it("says it's saved on this device", () => {
    renderApp(`/patients/${morgan}/note`);
    expect(card().getByText("Saved on this device")).toBeTruthy();
  });

  it("saves a note on an earlier day, titled with that day", async () => {
    const { user, store } = renderApp(`/patients/${jordan}/note`);
    await user.type(card().getByRole("textbox", { name: "Plan" }), "Written the next morning.");
    expect(card().getByText("Visit date: today")).toBeTruthy();
    await user.click(card().getByRole("button", { name: "Change date" }));
    const date = card().getByRole("textbox", { name: "Visit date" });
    expect(date).toHaveProperty("value", "12 Nov 2026");
    await user.clear(date);
    await user.type(date, "11 Nov 2026");
    expect(screen.getByRole("heading", { name: "Visit on 11 Nov" })).toBeTruthy();
    await user.click(card().getByRole("button", { name: "Save note" }));

    expect(await screen.findByText("Note saved")).toBeTruthy();
    expect(store.getState().visits[0]?.visitDate).toBe("2026-11-11");
  });

  it("won't save a note dated after today, and says so at the date", async () => {
    const { user, store } = renderApp(`/patients/${jordan}/note`);
    const before = store.getState().visits.length;
    await user.type(card().getByRole("textbox", { name: "Plan" }), "Too soon.");
    await user.click(card().getByRole("button", { name: "Change date" }));
    const date = card().getByRole("textbox", { name: "Visit date" });
    await user.clear(date);
    await user.type(date, "13 Nov 2026");
    await user.click(card().getByRole("button", { name: "Save note" }));
    expect(card().getByText("A visit can't be dated after today.")).toBeTruthy();
    expect(store.getState().visits).toHaveLength(before);
  });
});

describe("PatientNote: choices", () => {
  it("saves a chip and ticked boxes from a care home template", async () => {
    const state = createDemoPractice();
    const care = {
      ...(state.noteTemplates[0] ??
        (() => {
          throw new Error("No demo template");
        })()),
      id: "5eed0000-0000-4000-8000-000000000a01",
      name: "Daily care note",
      description: "How the day went.",
      sections: [
        { id: "mood", label: "Mood", kind: "choice" as const, options: ["Settled", "Anxious"] },
        {
          id: "care",
          label: "Personal care",
          kind: "multi" as const,
          options: ["Wash", "Oral care"],
        },
        { id: "notes", label: "Notes", kind: "text" as const },
      ],
    };
    const store = new TestStore({ ...state, noteTemplates: [care] });
    const { user } = renderApp(`/patients/${morgan}/note`, store);

    const settled = card().getByRole("radio", { name: "Settled" });
    await user.click(settled);
    expect(settled.getAttribute("aria-checked")).toBe("true");
    await user.click(card().getByRole("radio", { name: "Anxious" }));
    expect(settled.getAttribute("aria-checked")).toBe("false");
    await user.click(card().getByRole("checkbox", { name: "Wash" }));
    await user.click(card().getByRole("checkbox", { name: "Oral care" }));
    await user.click(card().getByRole("checkbox", { name: "Wash" }));
    await user.click(card().getByRole("button", { name: "Save note" }));

    await screen.findByText("Note saved");
    expect(store.getState().visits[0]?.sections).toEqual({
      mood: "Anxious",
      care: ["Oral care"],
    });
  });

  it("calls it a note whatever people are called", () => {
    const state = createDemoPractice();
    renderApp(
      `/patients/${morgan}/note`,
      new TestStore({ ...state, settings: { ...state.settings, personTerm: "resident" } }),
    );
    expect(card().getByRole("button", { name: "Save note" })).toBeTruthy();
  });
});

describe("PatientNote: today already has a note", () => {
  it("shows the saved note, and Add to note appends without a second visit", async () => {
    const { store, visit } = await storeWithTodaysNote(morgan);
    const { user, router } = renderApp(`/patients/${morgan}/note`, store);
    const before = store.getState().visits.length;
    expect(card().getByText("Morning session.")).toBeTruthy();
    expect(card().getByText(/^Saved at \d\d:\d\d$/)).toBeTruthy();
    await user.type(card().getByRole("textbox", { name: "Added now" }), "Afternoon follow-up.");
    await user.click(card().getByRole("button", { name: "Add to note" }));

    expect(await screen.findByText("Note saved")).toBeTruthy();
    expect(store.getState().visits).toHaveLength(before);
    expect(store.getState().visits.find((v) => v.id === visit.id)?.note).toBe(
      "Morning session.\n\nAfternoon follow-up.",
    );
    expect(router.state.location.pathname).toBe(`/patients/${morgan}`);
  });

  it("replaces the note when Replace note is chosen", async () => {
    const { store, visit } = await storeWithTodaysNote(morgan);
    const { user } = renderApp(`/patients/${morgan}/note`, store);
    await user.type(card().getByRole("textbox", { name: "Added now" }), "Rewritten.");
    await user.click(card().getByRole("radio", { name: "Replace note" }));
    await user.click(card().getByRole("button", { name: "Replace note", hidden: false }));
    await screen.findByText("Note saved");
    expect(store.getState().visits.find((v) => v.id === visit.id)?.note).toBe("Rewritten.");
  });

  it("asks for text before adding", async () => {
    const { store } = await storeWithTodaysNote(morgan);
    const { user } = renderApp(`/patients/${morgan}/note`, store);
    await user.click(card().getByRole("button", { name: "Add to note" }));
    expect((await screen.findByRole("alert")).textContent).toBeTruthy();
  });

  it("doesn't offer templates or items there", async () => {
    const { store } = await storeWithTodaysNote(morgan);
    renderApp(`/patients/${morgan}/note`, store);
    expect(screen.queryByRole("button", { name: /^Template, / })).toBeNull();
    expect(card().queryByRole("button", { name: "Add item" })).toBeNull();
  });

  it("can still edit today's visit as a structured note from Earlier visits", async () => {
    const { store, visit } = await storeWithTodaysNote(morgan);
    renderApp(`/patients/${morgan}/note?visit=${visit.id}`, store);
    expect(card().getByRole("button", { name: "Save note" })).toBeTruthy();
    expect(card().queryByRole("textbox", { name: "Added now" })).toBeNull();
  });
});

describe("PatientNote: editing a visit", () => {
  it("opens a plain visit in Blank note and replaces its text", async () => {
    const { user, store, router } = renderApp(`/patients/${jordan}/note?visit=${jordanItemsVisit}`);
    const box = card().getByRole("textbox", { name: "Note" });
    expect(box).not.toHaveProperty("value", "");
    await user.clear(box);
    await user.type(box, "Rewritten.");
    await user.click(card().getByRole("button", { name: "Save note" }));
    await screen.findByText("Note saved");
    expect(store.getState().visits.find((v) => v.id === jordanItemsVisit)?.note).toBe("Rewritten.");
    expect(router.state.location.pathname).toBe(`/patients/${jordan}`);
  });

  it("shows when it was last edited", () => {
    renderApp(`/patients/${jordan}/note?visit=${jordanItemsVisit}`);
    expect(card().getByText(/^Saved on this device · edited \d\d:\d\d$/)).toBeTruthy();
  });

  it("writes the plain note into a template's sections", async () => {
    const { user, store } = renderApp(`/patients/${jordan}/note?visit=${jordanItemsVisit}`);
    await chooseTemplate(user, "SOAP note");
    await user.type(card().getByRole("textbox", { name: "Plan" }), "Made-up plan.");
    await user.click(card().getByRole("button", { name: "Save note" }));
    await screen.findByText("Note saved");
    expect(store.getState().visits.find((v) => v.id === jordanItemsVisit)).toMatchObject({
      sections: { plan: "Made-up plan." },
      note: "Plan: Made-up plan.",
    });
  });

  it("changes the date of the visit with the date dialog", async () => {
    const { user, store } = renderApp(`/patients/${jordan}/note?visit=${jordanItemsVisit}`);
    expect(card().getByRole("heading", { name: "Visit on 28 Oct" })).toBeTruthy();
    await user.click(card().getByRole("button", { name: "Change date" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Change visit date" }));
    const field = dialog.getByRole("textbox", { name: "Visit date" });
    await user.clear(field);
    await user.type(field, "1 Nov 2026");
    await user.click(dialog.getByRole("button", { name: "Change date" }));
    expect(await screen.findByText("Visit date changed")).toBeTruthy();
    expect(store.getState().visits.find((v) => v.id === jordanItemsVisit)?.visitDate).toBe(
      "2026-11-01",
    );
  });

  it("edits the visit's items and saves them with the note", async () => {
    const { user, store } = renderApp(`/patients/${jordan}/note?visit=${jordanItemsVisit}`);
    expect(card().getByText("Follow-up treatment")).toBeTruthy();
    await user.click(card().getByRole("button", { name: "Remove Initial assessment" }));
    await user.click(card().getByRole("button", { name: "More Follow-up treatment" }));
    await user.click(card().getByRole("button", { name: "Save note" }));
    await screen.findByText("Note saved");
    const items = store.getState().visitItems.filter((item) => item.visitId === jordanItemsVisit);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: "Follow-up treatment", quantity: 3 });
  });

  it("keeps the note editable but not the date or items once the visit is on an invoice", async () => {
    const { user, store } = renderApp(`/patients/${morgan}/note?visit=${morganSentVisit}`);
    expect(card().queryByRole("button", { name: "Change date" })).toBeNull();
    expect(card().queryByRole("button", { name: "Add item" })).toBeNull();
    expect(card().getByText(/so change its lines there\.$/)).toBeTruthy();
    const box = card().getByRole("textbox", { name: "Note" });
    await user.clear(box);
    await user.type(box, "Corrected.");
    await user.click(card().getByRole("button", { name: "Save note" }));
    await screen.findByText("Note saved");
    expect(store.getState().visits.find((v) => v.id === morganSentVisit)?.note).toBe("Corrected.");
  });

  it("is read-only once the invoice is paid", () => {
    const paid = createDemoPractice().visits.find(
      (v) => v.patientId === morgan && v.visitDate === "2026-10-01",
    );
    if (!paid) throw new Error("No paid demo visit");
    renderApp(`/patients/${morgan}/note?visit=${paid.id}`);
    expect(
      card().getByText("This visit is on a paid invoice, so its note is locked."),
    ).toBeTruthy();
    expect(card().queryByRole("button", { name: "Save note" })).toBeNull();
    expect(card().queryByRole("textbox")).toBeNull();
    expect(card().getByRole("button", { name: "Close" })).toBeTruthy();
  });
});

describe("PatientNote: visit items", () => {
  it("saves chosen items with the note", async () => {
    const { user, store } = renderApp(`/patients/${morgan}/note`);
    await user.type(card().getByRole("textbox", { name: "Plan" }), "Made-up plan.");
    await addItem(user, "Initial assessment");
    expect(card().getByText("$120.00")).toBeTruthy();
    await user.click(card().getByRole("button", { name: "Save note" }));
    await screen.findByText("Note saved");
    const saved = store.getState().visits[0];
    const items = store.getState().visitItems.filter((item) => item.visitId === saved?.id);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      name: "Initial assessment",
      unitPriceCents: 12000,
      quantity: 1,
    });
  });

  it("raises the quantity when the same item is added again, and the stepper and remove work", async () => {
    const { user } = renderApp(`/patients/${morgan}/note`);
    await addItem(user, "Exercise band");
    await addItem(user, "Exercise band");
    expect(card().getByLabelText("Quantity 2")).toBeTruthy();
    await user.click(card().getByRole("button", { name: "Fewer Exercise band" }));
    expect(card().getByLabelText("Quantity 1")).toBeTruthy();
    expect(card().getByRole("button", { name: "Fewer Exercise band" })).toHaveProperty(
      "disabled",
      true,
    );
    await user.click(card().getByRole("button", { name: "Remove Exercise band" }));
    expect(card().queryByRole("list", { name: "Chosen items" })).toBeNull();
  });

  it("points to the price list when it is empty", () => {
    const store = new TestStore({ ...createDemoPractice(), priceItems: [] });
    renderApp(`/patients/${morgan}/note`, store);
    expect(
      card().getByText(/Add items to your price list to bill them with a note\./),
    ).toBeTruthy();
    expect(card().getByRole("link", { name: "Price list" }).getAttribute("href")).toBe(
      "/settings/price-list",
    );
    expect(card().queryByRole("button", { name: "Add item" })).toBeNull();
  });

  it("leaves items alone when replacing today's note", async () => {
    const { store, visit } = await storeWithTodaysNote(morgan);
    const { user } = renderApp(`/patients/${morgan}/note`, store);
    await user.type(card().getByRole("textbox", { name: "Added now" }), "Rewritten.");
    await user.click(card().getByRole("radio", { name: "Replace note" }));
    await user.click(card().getByRole("button", { name: "Replace note", hidden: false }));
    await screen.findByText("Note saved");
    expect(store.getState().visitItems.filter((item) => item.visitId === visit.id)).toHaveLength(0);
  });
});
