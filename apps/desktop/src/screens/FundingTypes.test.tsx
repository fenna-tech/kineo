import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoPractice } from "@kineo/data/demo";
import { renderApp } from "../test/render";
import { TestStore } from "../test/testStore";

// Made-up demo data (see @kineo/data/demo): Autism Funding with one patient, and ICBC with no
// recipient yet and no patients.
const AUTISM = "5eed0000-0000-4000-8000-000000000701";
const ICBC = "5eed0000-0000-4000-8000-000000000703";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 12, 9, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Funding types", () => {
  it("has the Funding types heading, its subtitle and the one primary button", () => {
    renderApp("/settings/funding-types");
    expect(screen.getByRole("heading", { level: 1, name: "Funding types" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "New funding type" })).toBeTruthy();
    expect(
      screen.getByText(
        "Who pays for some of your patients. Each type sets the recipient and the details invoices need.",
      ),
    ).toBeTruthy();
  });

  it("sits in Settings, marked in the settings nav and the sidebar", () => {
    renderApp("/settings/funding-types");
    const settingsNav = within(screen.getByRole("navigation", { name: "Settings sections" }));
    expect(
      settingsNav.getByRole("link", { name: "Funding types" }).getAttribute("aria-current"),
    ).toBe("page");
    expect(screen.getByRole("link", { name: "Settings" }).getAttribute("aria-current")).toBe(
      "page",
    );
    const mainNav = within(screen.getByRole("navigation", { name: "Main" }));
    expect(mainNav.queryByRole("link", { name: "Funding" })).toBeNull();
  });

  it("lists each type with its recipient, details and how many patients use it", () => {
    renderApp("/settings/funding-types");
    const list = within(screen.getByRole("list", { name: "Funding types" }));
    const rows = list.getAllByRole("link");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("Autism Funding");
    expect(rows[0]?.textContent).toContain(
      "Autism Funding Branch, Ministry of Children and Family Development · PO Box 9776 STN PROV GOVT, Victoria BC V8W 9S5",
    );
    expect(rows[0]?.textContent).toContain("Billing number (on invoice)");
    expect(rows[0]?.textContent).toContain("1 patient");
    expect(rows[0]?.getAttribute("href")).toBe(`/settings/funding-types/${AUTISM}`);
  });

  it("says Recipient not set on a type with no recipient, and counts no people", () => {
    renderApp("/settings/funding-types");
    const icbc = within(screen.getByRole("list", { name: "Funding types" })).getAllByRole(
      "link",
    )[1];
    expect(icbc?.textContent).toContain("ICBC");
    expect(icbc?.textContent).toContain("Recipient not set");
    expect(icbc?.textContent).toContain("Claim number (on invoice)");
    expect(icbc?.textContent).toContain("0 patients");
    expect(icbc?.getAttribute("href")).toBe(`/settings/funding-types/${ICBC}`);
  });

  it("counts people with the practice's own word", () => {
    const state = createDemoPractice();
    const store = new TestStore({
      ...state,
      settings: { ...state.settings, personTerm: "resident" },
    });
    renderApp("/settings/funding-types", store);
    expect(screen.getByText("Who pays for some of your residents.", { exact: false })).toBeTruthy();
    expect(screen.getByText("1 resident")).toBeTruthy();
    expect(screen.getByText("0 residents")).toBeTruthy();
  });

  it("has an empty state when there are none, still offering the common types", () => {
    const store = new TestStore({ ...createDemoPractice(), fundingTypes: [], patientFundings: [] });
    renderApp("/settings/funding-types", store);
    expect(
      screen.getByText("No funding types yet. Add one, or start from a common type below."),
    ).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Funding types" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Start from:" })).toBeTruthy();
  });

  it("offers a starting point for each common type, linking to the editor with ?preset=", () => {
    renderApp("/settings/funding-types");
    const presets: [string, string][] = [
      ["Autism Funding", "autism-funding"],
      ["Children and Youth Disability Benefit", "cydb"],
      ["ICBC", "icbc"],
      ["Blank type", "blank"],
    ];
    for (const [label, key] of presets) {
      expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(
        `/settings/funding-types/new?preset=${key}`,
      );
    }
    expect(
      screen.getByText(
        "Starting points only. Check each funder's current requirements before you bill. You can change everything.",
      ),
    ).toBeTruthy();
  });

  it("warns that Autism Funding ends, until 31 March 2027", () => {
    renderApp("/settings/funding-types");
    const note = screen.getByRole("note");
    expect(note.textContent).toContain("Autism Funding ends on 31 March 2027.");
    expect(note.textContent).toContain("Invoices already sent keep their old details.");
    expect(within(note).getByRole("link", { name: "Add CYDB" }).getAttribute("href")).toBe(
      "/settings/funding-types/new?preset=cydb",
    );
  });

  it("drops the warning after that date, and without an Autism Funding type", () => {
    vi.setSystemTime(new Date(2027, 3, 1, 9, 0));
    renderApp("/settings/funding-types");
    expect(screen.queryByRole("note")).toBeNull();

    vi.setSystemTime(new Date(2026, 10, 12, 9, 0));
    const state = createDemoPractice();
    const store = new TestStore({
      ...state,
      fundingTypes: state.fundingTypes.filter((type) => type.id !== AUTISM),
      patientFundings: [],
    });
    renderApp("/settings/funding-types", store);
    expect(screen.queryAllByRole("note")).toHaveLength(0);
  });
});
