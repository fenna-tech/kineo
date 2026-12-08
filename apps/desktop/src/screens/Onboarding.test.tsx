import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createDemoPractice } from "@kineo/data/demo";
import App from "../App";
import { PracticeStoreProvider } from "../data/PracticeStoreProvider";
import { TestStore } from "../test/testStore";

function newAccount() {
  const state = createDemoPractice();
  return new TestStore({
    ...state,
    patients: [],
    visits: [],
    visitItems: [],
    invoices: [],
    lineItems: [],
    priceItems: [],
    noteTemplates: [],
    settings: { ...state.settings, onboardedAt: null },
  });
}

function renderGate(demo: TestStore) {
  const practice = demo;
  const user = userEvent.setup();
  render(
    <PracticeStoreProvider store={practice}>
      <App />
    </PracticeStoreProvider>,
  );
  return { user, practice };
}

describe("Onboarding gate", () => {
  it("skips an account that already has a price list, even before onboarded_at has synced", () => {
    const state = createDemoPractice();
    renderGate(
      new TestStore({
        ...state,
        patients: [],
        visits: [],
        visitItems: [],
        invoices: [],
        lineItems: [],
        settings: { ...state.settings, onboardedAt: null },
      }),
    );
    expect(screen.queryByText("Step 1 of 3")).toBeNull();
  });

  it("shows for a new account", () => {
    renderGate(newAccount());
    expect(screen.getByRole("heading", { name: "Who do you see?" })).toBeTruthy();
    expect(screen.getByText("Step 1 of 3")).toBeTruthy();
  });

  it("doesn't show for the demo practice, which is set up", () => {
    renderGate(new TestStore());
    expect(screen.queryByText("Step 1 of 3")).toBeNull();
  });

  it("doesn't show for an account with patients even when not marked set up", () => {
    const state = createDemoPractice();
    renderGate(new TestStore({ ...state, settings: { ...state.settings, onboardedAt: null } }));
    expect(screen.queryByText("Step 1 of 3")).toBeNull();
  });
});

describe("Onboarding steps", () => {
  it("starts with patients and the clinic fields, and keeps choices when going back", async () => {
    const { user } = renderGate(newAccount());
    expect(screen.queryByRole("radio", { name: /Physio or rehab clinic/ })).toBeNull();
    expect(screen.getByRole("radio", { name: "Patients" })).toHaveProperty("checked", true);
    expect(screen.getByRole("checkbox", { name: "Email and phone" })).toHaveProperty(
      "checked",
      true,
    );
    expect(screen.getByRole("checkbox", { name: "Room and wing" })).toHaveProperty(
      "checked",
      false,
    );
    await user.click(screen.getByRole("radio", { name: "Residents" }));
    expect(screen.getByRole("heading", { name: "Fields on each resident" })).toBeTruthy();
    await user.click(screen.getByRole("checkbox", { name: "Room and wing" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("radio", { name: "Residents" })).toHaveProperty("checked", true);
    expect(screen.getByRole("checkbox", { name: "Room and wing" })).toHaveProperty("checked", true);
  });

  it("saves the profile on step 2", async () => {
    const demo = newAccount();
    const { user } = renderGate(demo);
    await user.click(screen.getByRole("button", { name: "Continue" }));
    const name = screen.getByRole("textbox", { name: /^Clinic name/ });
    await user.clear(name);
    await user.type(name, "Sample Clinic");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "How do you bill?" });
    expect(demo.getState().profile.clinicName.value).toBe("Sample Clinic");
  });

  it("says what to fix when a field shown on invoices is empty", async () => {
    const demo = newAccount();
    const { user } = renderGate(demo);
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.clear(screen.getByRole("textbox", { name: /^Clinic name/ }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect((await screen.findByRole("alert")).textContent).toBeTruthy();
    expect(screen.getByText("Step 2 of 3")).toBeTruthy();
  });

  it("needs at least one payer", async () => {
    const { user, practice } = renderGate(newAccount());
    const spy = vi.spyOn(practice, "completeOnboarding");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("checkbox", { name: /Patient/ }));
    await user.click(screen.getByRole("checkbox", { name: /Agency or funder/ }));
    await user.click(screen.getByRole("button", { name: "Finish setup" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/at least one payer/);
    expect(spy).not.toHaveBeenCalled();
  });

  it("finishes with the chosen settings and shows Home", async () => {
    const demo = newAccount();
    const { user, practice } = renderGate(demo);
    const spy = vi.spyOn(practice, "completeOnboarding");
    await user.click(screen.getByRole("radio", { name: "Residents" }));
    await user.click(screen.getByRole("checkbox", { name: "Reason for visit" }));
    await user.click(screen.getByRole("checkbox", { name: "Child and parent names" }));
    await user.click(screen.getByRole("checkbox", { name: "Email and phone" }));
    await user.click(screen.getByRole("checkbox", { name: "Room and wing" }));
    await user.click(screen.getByRole("checkbox", { name: "Care level" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("checkbox", { name: /Family or POA/ }));
    await user.click(screen.getByRole("radio", { name: "Monthly" }));
    await user.selectOptions(screen.getByLabelText("Create drafts on"), "5");
    expect(screen.getByText(/Your first invoice will be INV-/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Finish setup" }));

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalledWith({
      personTerm: "resident",
      customPersonTerm: null,
      patientFieldGroups: ["room", "care_level"],
      billingPayers: ["patient", "family", "funder"],
      invoiceFrequency: "monthly",
      draftDay: 5,
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Who are you seeing?" }),
    ).toBeTruthy();
    expect(screen.queryByText(/Step \d of 3/)).toBeNull();
    expect(within(document.body).getByText("You're all set")).toBeTruthy();
  });

  it("takes the practice's own word with Other and uses it everywhere", async () => {
    const demo = newAccount();
    const { user, practice } = renderGate(demo);
    const spy = vi.spyOn(practice, "completeOnboarding");
    await user.click(screen.getByRole("radio", { name: "Other" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Type the word for one person.")).toBeTruthy();
    expect(screen.getByText("Step 1 of 3")).toBeTruthy();

    await user.type(screen.getByRole("textbox", { name: "For one person" }), "Member");
    expect(screen.getByRole("textbox", { name: "For more than one" })).toHaveProperty(
      "value",
      "Members",
    );
    expect(screen.getByRole("heading", { name: "Fields on each member" })).toBeTruthy();

    // Switching away and back keeps what was typed.
    await user.click(screen.getByRole("radio", { name: "Clients" }));
    expect(screen.queryByRole("textbox", { name: "For one person" })).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Other" }));
    expect(screen.getByRole("textbox", { name: "For one person" })).toHaveProperty(
      "value",
      "Member",
    );

    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("checkbox", { name: /^Member/ })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Finish setup" }));

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy.mock.calls[0]?.[0]).toMatchObject({
      customPersonTerm: { singular: "Member", plural: "Members" },
    });
    await screen.findByRole("heading", { level: 1, name: "Who are you seeing?" });
    expect(screen.getAllByText("Members").length).toBeGreaterThan(0);
  });

  it("shows an error and stays when finishing fails", async () => {
    const { user, practice } = renderGate(newAccount());
    vi.spyOn(practice, "completeOnboarding").mockRejectedValue(
      new (await import("../data/storeError")).StoreError("That couldn't be saved. Try again."),
    );
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Finish setup" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "That couldn't be saved. Try again.",
    );
    expect(screen.getByText("Step 3 of 3")).toBeTruthy();
  });
});
