import { formatDayMonth } from "@kineo/shared";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoPractice } from "@kineo/data/demo";
import { renderApp } from "../test/render";
import { TestStore } from "../test/testStore";

// Made-up demo patients.
const morgan = "5eed0000-0000-4000-8000-000000000201";
const casey = "5eed0000-0000-4000-8000-000000000202";
const jordan = "5eed0000-0000-4000-8000-000000000203";
const riley = "5eed0000-0000-4000-8000-000000000204";

beforeEach(() => {
  // Only the date is faked (to Thursday 12 November 2026), so typing and clicking carry on as normal.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 12, 10, 42));
});
afterEach(() => {
  vi.useRealTimers();
});

function visitItem(date: string) {
  return within(screen.getByRole("listitem", { name: date }));
}

describe("Patient: header and notes", () => {
  it("shows the name with when they were last seen and why", () => {
    renderApp(`/patients/${jordan}`);
    expect(screen.getByRole("heading", { level: 1, name: "Jordan Sample" })).toBeTruthy();
    expect(screen.getByText("Last visit 4 Nov · Shoulder rehab")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to Patients" })).toBeTruthy();
  });

  it("has no note box: New note opens the note editor", async () => {
    const { user, router } = renderApp(`/patients/${jordan}`);
    expect(screen.queryByRole("button", { name: "Save note" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "New note" }));
    expect(router.state.location.pathname).toBe(`/patients/${jordan}/note`);
  });

  it("says when there are no visits yet", () => {
    const state = createDemoPractice();
    const store = new TestStore({
      ...state,
      visits: state.visits.filter((v) => v.patientId !== jordan),
    });
    renderApp(`/patients/${jordan}`, store);
    expect(screen.getByText("No visits yet. Today's note will be the first.")).toBeTruthy();
    expect(screen.queryByText(/^Last visit/)).toBeNull();
    // The reason shows under the name and in the details card.
    expect(screen.getAllByText("Shoulder rehab")).toHaveLength(2);
  });

  it("goes Home for a patient that doesn't exist", () => {
    const { router } = renderApp("/patients/missing");
    expect(router.state.location.pathname).toBe("/");
  });
});

describe("Patient: visits", () => {
  it("lists visits newest first with their invoice status and a line of the note", () => {
    renderApp(`/patients/${morgan}`);
    const items = within(screen.getByRole("list", { name: "Visits" })).getAllByRole("listitem");
    expect(items.map((item) => item.getAttribute("aria-label"))).toEqual([
      "22 Oct",
      "15 Oct",
      "1 Oct",
    ]);
    expect(visitItem("22 Oct").getByText("Waiting on payment")).toBeTruthy();
    expect(visitItem("22 Oct").getByText("Made-up note.")).toBeTruthy();
    expect(visitItem("1 Oct").getByText("Paid")).toBeTruthy();
  });

  it("says when a visit has no note", () => {
    renderApp(`/patients/${riley}`);
    expect(visitItem("6 Nov").getByText("No note.")).toBeTruthy();
  });

  it("tags a visit on a draft invoice", () => {
    renderApp(`/patients/${casey}`);
    expect(visitItem("3 Nov").getByText("Draft")).toBeTruthy();
  });

  it("tags visits not on an invoice", () => {
    renderApp(`/patients/${jordan}`);
    expect(screen.getAllByText("Not invoiced")).toHaveLength(2);
  });

  it("marks a paid visit as locked, and its menu won't edit the note", async () => {
    const { user } = renderApp(`/patients/${morgan}`);
    const paid = visitItem("1 Oct");
    expect(paid.getByText("Locked")).toBeTruthy();
    await user.click(paid.getByRole("button", { name: "Visit actions" }));
    expect(
      (await screen.findByRole("menuitem", { name: /^Edit note/ })).getAttribute("aria-disabled"),
    ).toBe("true");
  });

  it("opens the editor on that visit from its menu", async () => {
    const { user, router } = renderApp(`/patients/${morgan}`);
    await user.click(visitItem("22 Oct").getByRole("button", { name: "Visit actions" }));
    await user.click(await screen.findByRole("menuitem", { name: /^Edit note/ }));
    expect(router.state.location.pathname).toBe(`/patients/${morgan}/note`);
    expect(router.state.location.search).toBe("?visit=5eed0000-0000-4000-8000-000000000403");
  });

  it("shows no 'Show full note' button on visits with short notes", () => {
    renderApp(`/patients/${morgan}`);
    expect(visitItem("22 Oct").queryByRole("button", { name: "Show full note" })).toBeNull();
    expect(visitItem("15 Oct").queryByRole("button", { name: "Show full note" })).toBeNull();
    expect(visitItem("1 Oct").queryByRole("button", { name: "Show full note" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Show full note" })).toBeNull();
  });

  it("shortens long notes (> 90 chars) across uninvoiced, sent, and paid visits with toggle", async () => {
    const longUninvoiced =
      "Subjective:\nPatient reports morning stiffness in the left ankle after running.\nObjective:\nActive dorsiflexion 12°, plantarflexion 45°.\nPlan:\nIsometric calf loading and balance work.";
    const longSent =
      "Assessment:\nShoulder impingement symptoms improved following rotator cuff strengthening.\nPlan:\nProgress resistance band exercises to overhead positions twice weekly.";
    const longPaid =
      "Discharge summary:\nLumbar spine active range of motion fully restored without symptoms.\nIndependent home exercise program reviewed and cleared for full return to sports.";

    const state = createDemoPractice();
    const sentInvoice = state.invoices.find((i) => i.status === "sent")?.id ?? null;
    const paidInvoice = state.invoices.find((i) => i.status === "paid")?.id ?? null;

    const store = new TestStore({
      ...state,
      visits: [
        {
          id: "5eed0000-0000-4000-8000-000000000491",
          ownerId: state.settings.ownerId,
          patientId: morgan,
          visitDate: "2026-11-04",
          note: longUninvoiced,
          invoiceId: null,
          noteEditedAt: "2026-11-04T18:00:00Z",
          templateId: null,
          sections: null,
          createdAt: "2026-11-04T18:00:00Z",
          updatedAt: "2026-11-04T18:00:00Z",
        },
        {
          id: "5eed0000-0000-4000-8000-000000000492",
          ownerId: state.settings.ownerId,
          patientId: morgan,
          visitDate: "2026-10-22",
          note: longSent,
          invoiceId: sentInvoice,
          noteEditedAt: "2026-10-22T18:00:00Z",
          templateId: null,
          sections: null,
          createdAt: "2026-10-22T18:00:00Z",
          updatedAt: "2026-10-22T18:00:00Z",
        },
        {
          id: "5eed0000-0000-4000-8000-000000000493",
          ownerId: state.settings.ownerId,
          patientId: morgan,
          visitDate: "2026-10-01",
          note: longPaid,
          invoiceId: paidInvoice,
          noteEditedAt: "2026-10-01T18:00:00Z",
          templateId: null,
          sections: null,
          createdAt: "2026-10-01T18:00:00Z",
          updatedAt: "2026-10-01T18:00:00Z",
        },
      ],
    });

    const { user } = renderApp(`/patients/${morgan}`, store);

    const uninvoicedRow = visitItem("4 Nov");
    const sentRow = visitItem("22 Oct");
    const paidRow = visitItem("1 Oct");

    // Each shows the shortened excerpt initially and "Show full note" with aria-expanded="false"
    expect(
      uninvoicedRow.getByRole("button", { name: "Show full note" }).getAttribute("aria-expanded"),
    ).toBe("false");
    expect(uninvoicedRow.queryByText(/Isometric calf loading/)).toBeNull();
    expect(uninvoicedRow.getByText(/Subjective: Patient reports/)).toBeTruthy();

    expect(
      sentRow.getByRole("button", { name: "Show full note" }).getAttribute("aria-expanded"),
    ).toBe("false");
    expect(sentRow.queryByText(/Progress resistance band/)).toBeNull();
    expect(sentRow.getByText(/Assessment: Shoulder impingement/)).toBeTruthy();

    expect(
      paidRow.getByRole("button", { name: "Show full note" }).getAttribute("aria-expanded"),
    ).toBe("false");
    expect(paidRow.queryByText(/cleared for full return/)).toBeNull();
    expect(paidRow.getByText(/Discharge summary: Lumbar spine/)).toBeTruthy();
    expect(paidRow.getByText("Locked")).toBeTruthy();

    // Clicking "Show full note" on a visit reveals full note text (preserving whitespace-pre-wrap),
    // changes button to "Show less" with aria-expanded="true", while keeping other visits collapsed
    await user.click(uninvoicedRow.getByRole("button", { name: "Show full note" }));

    const fullUninvoiced = uninvoicedRow.getByText(longUninvoiced, { collapseWhitespace: false });
    expect(fullUninvoiced.className).toContain("whitespace-pre-wrap");
    expect(fullUninvoiced.textContent).toContain("Isometric calf loading and balance work.");
    expect(
      uninvoicedRow.getByRole("button", { name: "Show less" }).getAttribute("aria-expanded"),
    ).toBe("true");
    expect(uninvoicedRow.queryByRole("button", { name: "Show full note" })).toBeNull();

    // Other visits remain collapsed
    expect(
      sentRow.getByRole("button", { name: "Show full note" }).getAttribute("aria-expanded"),
    ).toBe("false");
    expect(sentRow.queryByText(/Progress resistance band/)).toBeNull();
    expect(
      paidRow.getByRole("button", { name: "Show full note" }).getAttribute("aria-expanded"),
    ).toBe("false");
    expect(paidRow.queryByText(/cleared for full return/)).toBeNull();

    // Clicking "Show less" collapses the note back to excerpt and resets aria-expanded="false"
    await user.click(uninvoicedRow.getByRole("button", { name: "Show less" }));

    expect(uninvoicedRow.queryByText(/Isometric calf loading/)).toBeNull();
    expect(uninvoicedRow.getByText(/Subjective: Patient reports/)).toBeTruthy();
    expect(
      uninvoicedRow.getByRole("button", { name: "Show full note" }).getAttribute("aria-expanded"),
    ).toBe("false");
  });
});

describe("Patient: Create invoice", () => {
  it("sits at the top right with the number of visits, and makes a new draft", async () => {
    const { user, store, router } = renderApp(`/patients/${jordan}`);
    await user.click(screen.getByRole("button", { name: "Create invoice (2 visits)" }));
    // Creating the invoice is async; the screen moves on once it's done.
    expect(await screen.findByRole("heading", { level: 1, name: "INV-0004" })).toBeTruthy();

    const invoice = store
      .getState()
      .invoices.find((i) => i.patientId === jordan && i.status === "draft");
    expect(invoice).toMatchObject({ patientId: jordan, status: "draft", number: 4 });
    const onIt = store.getState().visits.filter((v) => v.invoiceId === invoice?.id);
    expect(onIt).toHaveLength(2);
    expect(router.state.location.pathname).toBe(`/invoices/${invoice?.id ?? ""}`);
  });

  it("uses the singular for one visit", () => {
    renderApp(`/patients/${riley}`);
    expect(screen.getByRole("button", { name: "Create invoice (1 visit)" })).toBeTruthy();
  });

  it("is hidden when every visit is invoiced", () => {
    renderApp(`/patients/${morgan}`);
    expect(screen.queryByRole("button", { name: /^Create invoice/ })).toBeNull();
  });
});

/** Funding lives on its own tab, so open it before looking for fundings. */
function showFunding() {
  fireEvent.click(screen.getByRole("tab", { name: "Funding" }));
}

const billing = () => within(screen.getByRole("region", { name: "Billing" }));

describe("Patient: Billing", () => {
  const icbc = "5eed0000-0000-4000-8000-000000000703";
  const icbcClaim = "5eed0000-0000-4000-8000-000000000704";
  const caseyFunding = "5eed0000-0000-4000-8000-000000000801";

  it("shows the funding with its number, period and who invoices go to", () => {
    renderApp(`/patients/${casey}`);
    showFunding();
    const card = billing();
    expect(card.getByRole("heading", { name: "Billing" })).toBeTruthy();
    const funding = within(card.getByRole("group", { name: "Autism Funding" }));
    expect(funding.getByText("Autism Funding")).toBeTruthy();
    expect(funding.getByText("Billing number")).toBeTruthy();
    expect(funding.getByText("4821")).toBeTruthy();
    expect(
      funding.getByText(
        "1 Apr 2026 \u2013 31 Mar 2027 \u00b7 invoices go to Autism Funding Branch, Ministry of Children and Family Development",
      ),
    ).toBeTruthy();
    expect(card.queryByText("Self-pay")).toBeNull();
  });

  it("starts the line with a capital when there's no period", () => {
    const state = createDemoPractice();
    const store = new TestStore({
      ...state,
      patientFundings: state.patientFundings.map((f) => ({
        ...f,
        periodStart: null,
        periodEnd: null,
      })),
    });
    renderApp(`/patients/${casey}`, store);
    showFunding();
    expect(
      billing().getByText(
        "Invoices go to Autism Funding Branch, Ministry of Children and Family Development",
      ),
    ).toBeTruthy();
  });

  it("says a patient with no funding is self-pay, and who invoices go to", () => {
    renderApp(`/patients/${morgan}`);
    showFunding();
    expect(billing().getByText("Self-pay")).toBeTruthy();
    expect(billing().getByText("Invoices go to Morgan Testcase.")).toBeTruthy();
    expect(billing().queryByRole("button", { name: /^Edit/ })).toBeNull();
    expect(billing().getByRole("button", { name: "Add funding" })).toBeTruthy();
  });

  it("explains what happens with one funding", () => {
    renderApp(`/patients/${casey}`);
    showFunding();
    expect(
      billing().getByText("No other funding. Self-pay applies if this one ends."),
    ).toBeTruthy();
    expect(billing().queryByText("You pick who to bill on each invoice.")).toBeNull();
  });

  it("says nothing in the footer for a self-pay patient", () => {
    renderApp(`/patients/${morgan}`);
    showFunding();
    expect(billing().queryByText(/^No other funding/)).toBeNull();
    expect(billing().queryByText(/^You pick who/)).toBeNull();
  });

  it("says you pick who to bill on each invoice when there are two fundings", () => {
    const state = createDemoPractice();
    const [first] = state.patientFundings;
    if (!first) throw new Error("The demo has no patient funding.");
    const store = new TestStore({
      ...state,
      patientFundings: [
        first,
        {
          ...first,
          id: "5eed0000-0000-4000-8000-000000000802",
          fundingTypeId: icbc,
          detailValues: { [icbcClaim]: "K1" },
        },
      ],
    });
    renderApp(`/patients/${casey}`, store);
    showFunding();
    expect(billing().getByText("You pick who to bill on each invoice.")).toBeTruthy();
    expect(billing().getAllByRole("button", { name: /^Edit / })).toHaveLength(2);
  });

  it("ends a funding with a toast that offers Undo, and Undo brings it back", async () => {
    const { user, store } = renderApp(`/patients/${casey}`);
    showFunding();
    await user.click(billing().getByRole("button", { name: "End Autism Funding" }));
    expect(await screen.findByText("Funding ended")).toBeTruthy();
    expect(store.getState().patientFundings[0]).toMatchObject({
      id: caseyFunding,
      endedOn: "2026-11-12",
    });
    // Now self-pay, with the ended funding listed.
    expect(billing().getByText("Self-pay")).toBeTruthy();
    expect(billing().getByText("Ended 12 Nov 2026")).toBeTruthy();

    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(store.getState().patientFundings[0]?.endedOn).toBeNull();
    expect(billing().getByRole("group", { name: "Autism Funding" })).toBeTruthy();
  });

  it("opens the dialog to add a funding, or to edit one", async () => {
    const { user } = renderApp(`/patients/${casey}`);
    showFunding();
    await user.click(billing().getByRole("button", { name: "Add funding" }));
    expect(
      await screen.findByRole("dialog", { name: "Add funding for Casey Fictional" }),
    ).toBeTruthy();
    await user.keyboard("{Escape}");
    await user.click(billing().getByRole("button", { name: "Edit Autism Funding" }));
    expect(
      await screen.findByRole("dialog", { name: "Edit funding for Casey Fictional" }),
    ).toBeTruthy();
  });
});

describe("Patient: Edit details", () => {
  it("corrects the name and reason for visit, and says so", async () => {
    const { user, store } = renderApp(`/patients/${jordan}`);
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit details" }));
    const name = dialog.getByRole("textbox", { name: "Full name" });
    expect(name).toHaveProperty("value", "Jordan Sample");
    await user.clear(name);
    await user.type(name, "Jordan Samples");
    const reason = dialog.getByRole("textbox", { name: "Reason for visit (optional)" });
    await user.clear(reason);
    await user.type(reason, "Shoulder");
    await user.click(dialog.getByRole("button", { name: "Save details" }));

    expect(await screen.findByText("Patient updated")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Jordan Samples" })).toBeTruthy();
    expect(store.getState().patients.find((p) => p.id === jordan)).toMatchObject({
      fullName: "Jordan Samples",
      reasonForVisit: "Shoulder",
    });
  });

  it("won't save without a name, and Cancel changes nothing", async () => {
    const { user, store } = renderApp(`/patients/${jordan}`);
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit details" }));
    await user.clear(dialog.getByRole("textbox", { name: "Full name" }));
    await user.click(dialog.getByRole("button", { name: "Save details" }));
    expect(dialog.getByText("Add the patient's name.")).toBeTruthy();
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(store.getState().patients.find((p) => p.id === jordan)?.fullName).toBe("Jordan Sample");
  });

  it("gives a draft billed to the patient the new name", async () => {
    const store = new TestStore();
    const draft = store.getState().invoices.find((invoice) => invoice.status === "draft");
    if (!draft) throw new Error("No demo draft");
    const { user } = renderApp(`/patients/${draft.patientId}`, store);
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit details" }));
    const name = dialog.getByRole("textbox", { name: "Full name" });
    await user.clear(name);
    await user.type(name, "Renamed Example");
    await user.click(dialog.getByRole("button", { name: "Save details" }));
    await screen.findByText("Patient updated");
    const updated = store.getState().invoices.find((invoice) => invoice.id === draft.id);
    expect(updated?.billTo).toMatchObject({ name: "Renamed Example" });
  });
});

describe("Patient: Edit details, patient information", () => {
  it("shows the saved information and saves changes to it", async () => {
    const { user, store } = renderApp(`/patients/${jordan}`);
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit details" }));
    const email = dialog.getByRole("textbox", { name: /^Email/ });
    expect(email).toHaveProperty("value", "jordan@example.com");
    await user.clear(email);
    await user.type(email, "jordan.new@example.com");
    await user.click(dialog.getByRole("switch", { name: "Show phone on invoice" }));
    await user.click(dialog.getByRole("button", { name: "Add detail" }));
    await user.type(
      dialog.getByRole("textbox", { name: "Label for detail 1" }),
      "Referring doctor",
    );
    await user.type(dialog.getByRole("textbox", { name: "Value for detail 1" }), "Dr. Example");
    await user.click(dialog.getByRole("button", { name: "Save details" }));

    expect(await screen.findByText("Patient updated")).toBeTruthy();
    expect(store.getState().patients.find((p) => p.id === jordan)).toMatchObject({
      email: "jordan.new@example.com",
      phoneOnInvoice: true,
      customDetails: [expect.objectContaining({ label: "Referring doctor", value: "Dr. Example" })],
    });
  });

  it("won't clear a new patient's phone", async () => {
    const { user, store } = renderApp(`/patients/${jordan}`);
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit details" }));
    await user.clear(dialog.getByRole("textbox", { name: /^Phone/ }));
    await user.click(dialog.getByRole("button", { name: "Save details" }));
    expect(dialog.getByText("Add a phone number so you can reach this patient.")).toBeTruthy();
    expect(store.getState().patients.find((p) => p.id === jordan)?.phone).not.toBe("");
  });

  it("lets a patient added before these details existed save with them blank", async () => {
    const demo = createDemoPractice();
    const store = new TestStore({
      ...demo,
      patients: demo.patients.map((p) =>
        p.id === jordan ? { ...p, email: "", phone: "", detailsRequired: false } : p,
      ),
    });
    const { user } = renderApp(`/patients/${jordan}`, store);
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit details" }));
    expect(dialog.getByRole("textbox", { name: /^Email \(optional\)/ })).toBeTruthy();
    const reason = dialog.getByRole("textbox", { name: "Reason for visit (optional)" });
    await user.clear(reason);
    await user.type(reason, "Hip");
    await user.click(dialog.getByRole("button", { name: "Save details" }));

    expect(await screen.findByText("Patient updated")).toBeTruthy();
    expect(store.getState().patients.find((p) => p.id === jordan)).toMatchObject({
      reasonForVisit: "Hip",
      email: "",
      phone: "",
    });
  });
});

function uninvoicedJordan(store: TestStore) {
  const visit = store.getState().visits.find((v) => v.patientId === jordan && v.invoiceId === null);
  if (!visit) throw new Error("No uninvoiced demo visit");
  return visit;
}

describe("Patient: correcting visits", () => {
  it("changes the date of a visit that isn't on an invoice", async () => {
    const { user, store } = renderApp(`/patients/${jordan}`);
    const visit = uninvoicedJordan(store);
    const row = visitItem(formatDayMonth(visit.visitDate, "2026-11-12"));
    await user.click(row.getByRole("button", { name: "Visit actions" }));
    await user.click(await screen.findByRole("menuitem", { name: /^Change date/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Change visit date" }));
    const field = dialog.getByRole("textbox", { name: "Visit date" });
    await user.clear(field);
    await user.type(field, "1 Nov 2026");
    await user.click(dialog.getByRole("button", { name: "Change date" }));
    expect(await screen.findByText("Visit date changed")).toBeTruthy();
    expect(store.getState().visits.find((v) => v.id === visit.id)?.visitDate).toBe("2026-11-01");
  });

  it("deletes a visit that isn't on an invoice, and Undo puts it back", async () => {
    const { user, store } = renderApp(`/patients/${jordan}`);
    const visit = uninvoicedJordan(store);
    const count = store.getState().visits.length;
    const itemCount = store
      .getState()
      .visitItems.filter((item) => item.visitId === visit.id).length;
    const row = visitItem(formatDayMonth(visit.visitDate, "2026-11-12"));
    await user.click(row.getByRole("button", { name: "Visit actions" }));
    await user.click(await screen.findByRole("menuitem", { name: /^Delete visit/ }));
    expect(await screen.findByText("Visit deleted")).toBeTruthy();
    expect(store.getState().visits).toHaveLength(count - 1);

    await user.click(screen.getByRole("button", { name: "Undo" }));
    await vi.waitFor(() => expect(store.getState().visits).toHaveLength(count));
    // Putting it back counts as a change, so it has a new updated time.
    expect(store.getState().visits.find((v) => v.id === visit.id)).toEqual({
      ...visit,
      updatedAt: expect.any(String),
    });
    expect(store.getState().visitItems.filter((item) => item.visitId === visit.id)).toHaveLength(
      itemCount,
    );
  });

  it("won't change the date or delete a visit that's on an invoice", async () => {
    const { user } = renderApp(`/patients/${morgan}`);
    await user.click(visitItem("22 Oct").getByRole("button", { name: "Visit actions" }));
    for (const name of [/^Change date/, /^Delete visit/]) {
      expect((await screen.findByRole("menuitem", { name })).getAttribute("aria-disabled")).toBe(
        "true",
      );
    }
  });
});
