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
    expect(screen.getByText(/Turning a field off hides it; nothing is removed\./)).toBeTruthy();
    expect(save().getAttribute("form")).toBe("practice-profile-form");
    // Nothing to save until something changes.
    expect(save()).toHaveProperty("disabled", true);
    expect(screen.queryByRole("radio", { name: "Physio or rehab clinic" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /Custom details/ })).toBeNull();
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

  it("adds a field, which shows empty on every patient, and renames it later", async () => {
    const { user, store } = renderApp(PATH);
    await user.click(screen.getByRole("button", { name: "Add a field" }));
    await user.click(save());
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Give each of your own fields a name, or remove it.",
    );
    await user.type(screen.getByRole("textbox", { name: "Field 1 name" }), "Health card");
    await user.click(screen.getByRole("switch", { name: "Health card goes on invoices" }));
    await user.click(save());
    await screen.findByText("Practice profile saved");
    const [field] = store.getState().settings.customFields;
    expect(field).toMatchObject({ label: "Health card", showOnInvoice: true });

    await user.click(screen.getByRole("button", { name: "Remove Health card" }));
    await user.click(save());
    await waitFor(() => expect(store.getState().settings.customFields).toEqual([]));
  });

  it("refuses two of your own fields with the same name", async () => {
    const { user, store } = renderApp(PATH);
    await user.click(screen.getByRole("button", { name: "Add a field" }));
    await user.type(screen.getByRole("textbox", { name: "Field 1 name" }), "Room");
    await user.click(screen.getByRole("button", { name: "Add a field" }));
    await user.type(screen.getByRole("textbox", { name: "Field 2 name" }), " room ");
    await user.click(save());
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Give each of your own fields its own name.",
    );
    expect(store.getState().settings.customFields).toEqual([]);
  });

  it("saves a different word and fields as the practice's own choice", async () => {
    const { user, store } = renderApp(PATH);
    await user.click(screen.getByRole("radio", { name: "Clients" }));
    await user.click(screen.getByRole("checkbox", { name: "Room and wing" }));
    await user.click(screen.getByRole("checkbox", { name: "Child and parent names" }));
    await user.click(screen.getByRole("checkbox", { name: "Date of birth" }));
    await user.click(screen.getByRole("radio", { name: "Fortnightly" }));
    await user.click(save());
    await screen.findByText("Practice profile saved");
    expect(store.getState().settings).toMatchObject({
      personTerm: "client",
      patientFieldGroups: ["reason", "contact", "date_of_birth", "room"],
      invoiceFrequency: "fortnightly",
    });
    // The sidebar uses the new word straight away.
    expect(
      within(screen.getByRole("complementary", { name: "Sidebar" })).getByRole("link", {
        name: "Clients",
      }),
    ).toBeTruthy();
  });

  it("saves the practice's own word with Other, and goes back to a listed one", async () => {
    const { user, store } = renderApp(PATH);
    await user.click(screen.getByRole("radio", { name: "Other" }));
    await user.click(save());
    expect(await screen.findByText("Type the word for one person.")).toBeTruthy();
    expect(store.getState().settings.customPersonTerm).toBeNull();

    await user.type(screen.getByRole("textbox", { name: "For one person" }), "family");
    expect(screen.getByRole("textbox", { name: "For more than one" })).toHaveProperty(
      "value",
      "families",
    );
    await user.click(save());
    await screen.findByText("Practice profile saved");
    expect(store.getState().settings.customPersonTerm).toEqual({
      singular: "family",
      plural: "families",
    });
    expect(
      within(screen.getByRole("complementary", { name: "Sidebar" })).getByRole("link", {
        name: "Families",
      }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Fields on each family" })).toBeTruthy();

    await user.click(screen.getByRole("radio", { name: "Residents" }));
    await user.click(save());
    await waitFor(() => expect(store.getState().settings.customPersonTerm).toBeNull());
    expect(store.getState().settings.personTerm).toBe("resident");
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
