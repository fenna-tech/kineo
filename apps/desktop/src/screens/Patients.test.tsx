import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createDemoPractice } from "@kineo/data/demo";
import { renderApp } from "../test/render";
import { TestStore } from "../test/testStore";

const careHomeStore = () => {
  const state = createDemoPractice();
  const [first, second, third, ...rest] = state.patients;
  if (!first || !second || !third) throw new Error("Demo needs three patients.");
  const withDetails = (patient: typeof first, profileDetails: typeof first.profileDetails) => ({
    ...patient,
    profileDetails,
  });
  return new TestStore({
    ...state,
    settings: {
      ...state.settings,
      personTerm: "resident",
      patientFieldGroups: [
        "date_of_birth",
        "room",
        "stay_dates",
        "care_level",
        "funding_source",
        "contacts",
      ],
      invoiceFrequency: "monthly",
    },
    patients: [
      withDetails(first, {
        room: "12",
        wing: "East",
        admittedOn: "2026-01-05",
        fundingSource: "Health authority",
        contacts: [
          { id: "00000000-0000-4000-8000-000000000001", name: "Pat Placeholder", poa: true },
        ],
      }),
      withDetails(second, { room: "14", wing: "West", fundingSource: "Private" }),
      withDetails(third, { room: "20", wing: "East", dischargedOn: "2026-02-01" }),
      ...rest,
    ],
  });
};

const bodyRows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("Patients list", () => {
  it("opens from the sidebar and lists patients with a count", async () => {
    const { user, router } = renderApp();
    await user.click(screen.getByRole("link", { name: "Patients" }));
    expect(router.state.location.pathname).toBe("/patients");
    expect(screen.getByRole("heading", { level: 1, name: "Patients" })).toBeTruthy();
    expect(screen.getByText("4 patients")).toBeTruthy();
    expect(bodyRows()).toHaveLength(4);
  });

  it("shows the physio columns", () => {
    renderApp("/patients");
    expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "Patient",
      "Last visit",
      "Reason for visit",
      "Phone or email",
      "Funding",
    ]);
  });

  it("opens a patient from their row", async () => {
    const { user, router } = renderApp("/patients");
    const [row] = bodyRows();
    if (!row) throw new Error("Expected a row.");
    await user.click(row);
    expect(router.state.location.pathname).toMatch(/^\/patients\/.+/);
  });

  it("goes to the new patient form from the primary button", async () => {
    const { user, router } = renderApp("/patients");
    await user.click(screen.getByRole("button", { name: "New patient" }));
    expect(router.state.location.pathname).toBe("/patients/new");
  });

  it("filters by search and says when nothing matches", async () => {
    const { user } = renderApp("/patients");
    await user.type(screen.getByPlaceholderText("Search by name"), "Jordan");
    expect(bodyRows()).toHaveLength(1);
    await user.clear(screen.getByPlaceholderText("Search by name"));
    await user.type(screen.getByPlaceholderText("Search by name"), "Zzz");
    expect(screen.getByText("No patients match “Zzz”")).toBeTruthy();
    expect(screen.getByText("Check the spelling, or add them now if they're new.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "New patient" })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Show all patients" }));
    expect(screen.queryByText("No patients match “Zzz”")).toBeNull();
  });

  it("shows an empty state with the New button when there are no patients", () => {
    const state = createDemoPractice();
    renderApp("/patients", new TestStore({ ...state, patients: [], visits: [], invoices: [] }));
    expect(screen.getByRole("heading", { name: "No patients yet" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "New patient" })).toHaveLength(1);
  });
});

describe("Patients list for a care home", () => {
  it("names the people residents and follows the field groups", () => {
    renderApp("/patients", careHomeStore());
    expect(screen.getByRole("heading", { level: 1, name: "Residents" })).toBeTruthy();
    expect(screen.getByText("4 residents")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New resident" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Search by name or room")).toBeTruthy();
    expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "Resident",
      "Room",
      "Wing",
      "Admitted",
      "Funding source",
      "Family or POA",
      "Next invoice",
    ]);
  });

  it("hides discharged residents until asked", async () => {
    const { user } = renderApp("/patients", careHomeStore());
    expect(bodyRows()).toHaveLength(3);
    await user.click(screen.getByRole("button", { name: "Discharged" }));
    expect(bodyRows()).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "All" }));
    expect(bodyRows()).toHaveLength(4);
  });

  it("filters by wing and by room search", async () => {
    const { user } = renderApp("/patients", careHomeStore());
    await user.selectOptions(screen.getByRole("combobox", { name: "Wing" }), "West");
    expect(bodyRows()).toHaveLength(1);
    await user.selectOptions(screen.getByRole("combobox", { name: "Wing" }), "");
    await user.type(screen.getByPlaceholderText("Search by name or room"), "12");
    expect(bodyRows()).toHaveLength(1);
  });

  it("shows the POA contact and funding source", () => {
    renderApp("/patients", careHomeStore());
    expect(screen.getByText("Pat Placeholder")).toBeTruthy();
    expect(within(screen.getByRole("table")).getByText("Health authority")).toBeTruthy();
  });
});
