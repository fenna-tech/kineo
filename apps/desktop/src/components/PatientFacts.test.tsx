import type { Patient, PracticeSettings } from "@kineo/shared";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createDemoState, DemoStore } from "../data/store";
import { PatientFacts } from "./PatientFacts";

const contactId = "5eed0000-0000-4000-8000-000000000901";

function setup(
  settings: Partial<PracticeSettings>,
  patient: Partial<Patient>,
  onEdit = vi.fn<() => void>(),
): { onEdit: () => void } {
  const store = new DemoStore(createDemoState());
  const state = store.getState();
  const base = state.patients[0];
  if (!base) throw new Error("Demo store has no patients.");
  render(
    <PatientFacts
      patient={{ ...base, ...patient }}
      settings={{ ...state.settings, ...settings }}
      activeFundings={[]}
      today="2026-11-12"
      onEdit={onEdit}
      onFunding={() => {}}
    />,
  );
  return { onEdit };
}

const CARE_HOME_FIELDS = [
  "date_of_birth",
  "room",
  "stay_dates",
  "care_level",
  "funding_source",
  "contacts",
] as const;

describe("PatientFacts", () => {
  it("shows room, admission and the family card for a care home", () => {
    setup(
      { patientFieldGroups: [...CARE_HOME_FIELDS], personTerm: "resident" },
      {
        profileDetails: {
          room: "18",
          wing: "West",
          admittedOn: "2026-03-04",
          contacts: [{ id: contactId, name: "Claire Clarke", relationship: "Daughter", poa: true }],
        },
      },
    );
    expect(screen.getByText("Room and wing")).toBeTruthy();
    expect(screen.getByText("18 · West")).toBeTruthy();
    expect(screen.getByText("Admitted")).toBeTruthy();
    const family = within(screen.getByRole("region", { name: "Family and POA" }));
    expect(family.getByText("Claire Clarke")).toBeTruthy();
    expect(family.getByText("Daughter · Power of attorney")).toBeTruthy();
  });

  it("hides the room card for a physio and the contacts card when the group is off", () => {
    setup({ patientFieldGroups: null, personTerm: null }, {});
    expect(screen.queryByText("Room and wing")).toBeNull();
    expect(screen.queryByRole("region", { name: "Contacts" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Family and POA" })).toBeNull();
  });

  it("hides the contacts card when its group is switched off", () => {
    setup(
      { patientFieldGroups: ["reason", "contact"] },
      { profileDetails: { contacts: [{ id: contactId, name: "Claire Clarke" }] } },
    );
    expect(screen.queryByRole("region", { name: "Contacts" })).toBeNull();
    expect(screen.queryByText("Claire Clarke")).toBeNull();
  });

  it("offers Add for an empty value and a dash where nothing can be added", async () => {
    const { onEdit } = setup(
      { patientFieldGroups: [...CARE_HOME_FIELDS], personTerm: "resident" },
      { profileDetails: {} },
    );
    const add = screen.getByRole("button", { name: "Add room and wing" });
    add.click();
    expect(onEdit).toHaveBeenCalled();
    const billing = within(screen.getByRole("region", { name: "Funding and billing" }));
    expect(billing.getByText("Schedule")).toBeTruthy();
    const family = within(screen.getByRole("region", { name: "Family and POA" }));
    expect(family.getByText("—")).toBeTruthy();
    expect(family.getByRole("button", { name: "Add" })).toBeTruthy();
  });

  it("shows date of birth and care level only when picked", () => {
    setup({ patientFieldGroups: ["room"] }, { profileDetails: { careLevel: "Level 2" } });
    expect(screen.queryByText("Care level")).toBeNull();
    expect(screen.queryByText("Date of birth")).toBeNull();
  });

  it("shows the practice's own fields on everyone, with Add when empty", () => {
    const { onEdit } = setup(
      {
        patientFieldGroups: [],
        customFields: [
          { id: "00000000-0000-4000-8000-000000000071", label: "Health card", showOnInvoice: true },
        ],
      },
      { customDetails: [] },
    );
    screen.getByRole("button", { name: "Add health card" }).click();
    expect(onEdit).toHaveBeenCalled();
  });
});
