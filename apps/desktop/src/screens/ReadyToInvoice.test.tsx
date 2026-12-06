import { readyPatients } from "@kineo/shared";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createDemoPractice } from "@kineo/data/demo";
import { renderApp } from "../test/render";
import { TestStore } from "../test/testStore";

describe("Ready to invoice", () => {
  it("lists patients with visits waiting, the one waiting longest first, with their counts", () => {
    const state = createDemoPractice();
    renderApp("/ready-to-invoice");
    const rows = within(screen.getByRole("table", { name: "Patients ready to invoice" }))
      .getAllByRole("button")
      .map((row) => row.getAttribute("aria-label"));
    expect(rows).toEqual(
      readyPatients(state.patients, state.visits).map(
        ({ patient, visitCount }) =>
          `Create invoice for ${patient.fullName}, ${visitCount} ${visitCount === 1 ? "visit" : "visits"}`,
      ),
    );
    const total = readyPatients(state.patients, state.visits).reduce(
      (sum, row) => sum + row.visitCount,
      0,
    );
    expect(screen.getByText(new RegExp(`^${total} visits? not on an invoice yet`))).toBeTruthy();
  });

  it("opens a patient's page, where Create invoice starts the draft", async () => {
    const state = createDemoPractice();
    const [first] = readyPatients(state.patients, state.visits);
    const { user } = renderApp("/ready-to-invoice");
    await user.click(
      screen.getByRole("button", {
        name: new RegExp(`^Create invoice for ${first?.patient.fullName}`),
      }),
    );
    expect(
      screen.getByRole("heading", { level: 1, name: first?.patient.fullName ?? "" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Create invoice/ })).toBeTruthy();
  });

  it("is all caught up when every visit is invoiced", () => {
    const state = createDemoPractice();
    const visits = state.visits.filter((visit) => visit.invoiceId !== null);
    renderApp("/ready-to-invoice", new TestStore({ ...state, visits }));
    expect(screen.getByText("You're all caught up")).toBeTruthy();
  });
});
