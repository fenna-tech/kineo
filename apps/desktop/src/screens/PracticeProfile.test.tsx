import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/render";

const PATH = "/settings/practice";

function save() {
  return screen.getByRole("button", { name: "Save changes" });
}

describe("Practice profile", () => {
  it("shows the saved profile, with Save changes at the top right", () => {
    renderApp(PATH);
    expect(screen.getByRole("heading", { level: 1, name: "Practice profile" })).toBeTruthy();
    expect(screen.getByText(/Nothing is removed when you switch\./)).toBeTruthy();
    expect(save().getAttribute("form")).toBe("practice-profile-form");
    expect(screen.getByRole("radio", { name: "Physio or rehab clinic" })).toHaveProperty(
      "checked",
      true,
    );
    const people = screen.getByRole("radiogroup", { name: "People are called" });
    expect(
      within(people).getByRole("radio", { name: "Patients" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(screen.getByRole("checkbox", { name: /Reason for visit/ })).toHaveProperty(
      "checked",
      true,
    );
    expect(screen.getByRole("checkbox", { name: "Room and wing" })).toHaveProperty(
      "checked",
      false,
    );
    const frequency = screen.getByRole("radiogroup", { name: "Invoice default" });
    expect(
      within(frequency).getByRole("radio", { name: "Per visit" }).getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("switching the kind of practice brings its words, fields and invoice default", async () => {
    const { user, store } = renderApp(PATH);
    await user.click(screen.getByRole("radio", { name: "Care home" }));
    const people = screen.getByRole("radiogroup", { name: "People are called" });
    expect(
      within(people).getByRole("radio", { name: "Residents" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(screen.getByRole("heading", { name: "Fields on each resident" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Room and wing" })).toHaveProperty("checked", true);
    expect(screen.getByRole("checkbox", { name: /Reason for visit/ })).toHaveProperty(
      "checked",
      false,
    );
    // Nothing changes until it's saved.
    expect(store.getState().settings.practiceType).toBe("physio");

    const templatesBefore = store.getState().noteTemplates;
    await user.click(save());
    expect(await screen.findByText("Practice profile saved")).toBeTruthy();
    const { settings } = store.getState();
    expect(settings).toMatchObject({
      practiceType: "care_home",
      // The care home's own words and fields are saved as its defaults.
      personTerm: null,
      patientFieldGroups: null,
      // Payers aren't on this page, so they stay as they were.
      billingPayers: ["patient"],
      invoiceFrequency: "monthly",
    });
    // Switching removes nothing.
    expect(store.getState().noteTemplates).toBe(templatesBefore);
  });

  it("saves a different word and fields as the practice's own choice", async () => {
    const { user, store } = renderApp(PATH);
    await user.click(screen.getByRole("radio", { name: "Clients" }));
    await user.click(screen.getByRole("checkbox", { name: "Room and wing" }));
    await user.click(screen.getByRole("checkbox", { name: "Child and parent names" }));
    await user.click(screen.getByRole("radio", { name: "Fortnightly" }));
    await user.click(save());
    await screen.findByText("Practice profile saved");
    expect(store.getState().settings).toMatchObject({
      practiceType: "physio",
      personTerm: "client",
      patientFieldGroups: ["reason", "contact", "custom", "room"],
      invoiceFrequency: "fortnightly",
    });
    // The sidebar uses the new word straight away.
    expect(
      within(screen.getByRole("complementary", { name: "Sidebar" })).getByRole("link", {
        name: "Clients",
      }),
    ).toBeTruthy();
  });

  it("asks before the sidebar drops unsaved changes, and stays on Keep editing", async () => {
    const { user, router } = renderApp(PATH);
    await user.click(screen.getByRole("radio", { name: "Residents" }));
    await user.click(
      within(screen.getByRole("complementary", { name: "Sidebar" })).getByRole("link", {
        name: "Invoices",
      }),
    );
    const dialog = within(await screen.findByRole("alertdialog"));
    await user.click(dialog.getByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(router.state.location.pathname).toBe(PATH);
    expect(screen.getByRole("radio", { name: "Residents" }).getAttribute("aria-checked")).toBe(
      "true",
    );
  });

  it("asks before the settings nav drops unsaved changes", async () => {
    const { user, router } = renderApp(PATH);
    await user.click(screen.getByRole("radio", { name: "Residents" }));
    await user.click(
      within(screen.getByRole("navigation", { name: "Settings sections" })).getByRole("link", {
        name: "Note templates",
      }),
    );
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText("Your edits to practice profile haven't been saved.")).toBeTruthy();
    await user.click(dialog.getByRole("button", { name: "Discard changes" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/settings/note-templates"));
  });
});
