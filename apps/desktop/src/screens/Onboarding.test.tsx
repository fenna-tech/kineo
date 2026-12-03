import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import App from "../App";
import { DemoPracticeStore } from "../data/demoPracticeStore";
import { PracticeStoreProvider } from "../data/PracticeStoreProvider";
import { DemoStore, createDemoState } from "../data/store";

function newAccount() {
  const state = createDemoState();
  return new DemoStore({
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

function renderGate(demo: DemoStore) {
  const practice = new DemoPracticeStore(demo);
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
    const state = createDemoState();
    renderGate(
      new DemoStore({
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
    expect(screen.getByRole("heading", { name: "What kind of practice is this?" })).toBeTruthy();
    expect(screen.getByText("Step 1 of 3")).toBeTruthy();
  });

  it("doesn't show for the demo practice, which is set up", () => {
    renderGate(new DemoStore());
    expect(screen.queryByText("Step 1 of 3")).toBeNull();
  });

  it("doesn't show for an account with patients even when not marked set up", () => {
    const state = createDemoState();
    renderGate(new DemoStore({ ...state, settings: { ...state.settings, onboardedAt: null } }));
    expect(screen.queryByText("Step 1 of 3")).toBeNull();
  });
});

describe("Onboarding steps", () => {
  it("starts on the physio profile and updates the changes card for a care home", async () => {
    const { user } = renderGate(newAccount());
    expect(screen.getByRole("radio", { name: /Physio or rehab clinic/ })).toHaveProperty(
      "checked",
      true,
    );
    expect(screen.getByText("Here's what changes for a physio or rehab clinic")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: /Care home/ }));
    expect(screen.getByText("Here's what changes for a care home")).toBeTruthy();
    expect(screen.getByText("People are called residents")).toBeTruthy();
    expect(screen.getByText("Resident fields")).toBeTruthy();
  });

  it("uses the care home defaults on step 3 and keeps choices when going back", async () => {
    const { user } = renderGate(newAccount());
    await user.click(screen.getByRole("radio", { name: /Care home/ }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { name: "How do you bill?" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: /Family or POA/ })).toHaveProperty("checked", true);
    expect(screen.getByRole("checkbox", { name: /Resident/ })).toHaveProperty("checked", false);
    expect(screen.getByRole("radio", { name: "Monthly" })).toHaveProperty("checked", true);
    expect(screen.getByLabelText("Create drafts on")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("radio", { name: /Care home/ })).toHaveProperty("checked", true);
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
    await user.click(screen.getByRole("radio", { name: /Care home/ }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.selectOptions(screen.getByLabelText("Create drafts on"), "5");
    expect(screen.getByText(/Your first invoice will be INV-/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Finish setup" }));

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalledWith({
      practiceType: "care_home",
      personTerm: null,
      patientFieldGroups: null,
      billingPayers: ["family", "funder", "facility"],
      invoiceFrequency: "monthly",
      draftDay: 5,
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening)/ }),
    ).toBeTruthy();
    expect(screen.queryByText(/Step \d of 3/)).toBeNull();
    expect(within(document.body).getByText("You're all set")).toBeTruthy();
  });

  it("shows an error and stays when finishing fails", async () => {
    const { user, practice } = renderGate(newAccount());
    vi.spyOn(practice, "completeOnboarding").mockRejectedValue(
      new (await import("../data/store")).StoreError("That couldn't be saved. Try again."),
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
