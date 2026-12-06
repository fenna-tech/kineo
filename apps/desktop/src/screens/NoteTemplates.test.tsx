import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createDemoPractice } from "@kineo/data/demo";
import { renderApp } from "../test/render";
import { TestStore } from "../test/testStore";

const PATH = "/settings/note-templates";

function list() {
  return within(screen.getByRole("region", { name: "Templates" }));
}

function editor() {
  return within(screen.getByRole("form"));
}

function textbox(name: string) {
  return editor().getByRole("textbox", { name });
}

describe("Note templates", () => {
  it("lists the templates with their sections, and opens the first", () => {
    renderApp(PATH);
    expect(screen.getByRole("heading", { level: 1, name: "Note templates" })).toBeTruthy();
    const soap = list().getByRole("button", { name: /SOAP note/ });
    expect(soap.textContent).toContain("4 sections · default");
    expect(soap.getAttribute("aria-current")).toBe("true");
    expect(list().getByRole("button", { name: /Treatment note/ }).textContent).toContain(
      "3 sections",
    );
    expect(textbox("Template name")).toHaveProperty("value", "SOAP note");
    const sections = editor().getAllByRole("listitem");
    expect(sections.map((item) => item.getAttribute("aria-label"))).toEqual([
      "Subjective",
      "Objective",
      "Assessment",
      "Plan",
    ]);
    expect(editor().getByRole("switch", { name: "Use as default for new notes" })).toHaveProperty(
      "checked",
      true,
    );
  });

  it("is where the note editor's Edit in Settings goes", () => {
    renderApp(PATH);
    expect(
      within(screen.getByRole("navigation", { name: "Settings sections" }))
        .getByRole("link", { name: "Note templates" })
        .getAttribute("aria-current"),
    ).toBe("page");
  });

  it("renames, adds, reorders and removes sections, keeping section ids", async () => {
    const { user, store } = renderApp(PATH);
    await user.clear(textbox("Template name"));
    await user.type(textbox("Template name"), "SOAP");
    await user.click(editor().getByRole("button", { name: "Remove Assessment" }));
    await user.click(editor().getByRole("button", { name: "Move Plan up" }));
    await user.click(editor().getByRole("button", { name: "Add section" }));
    const labels = editor().getAllByRole("textbox", { name: "Label" });
    await user.type(labels[labels.length - 1]!, "Home exercises");
    await user.click(screen.getByRole("button", { name: "Save template" }));

    expect(await screen.findByText("Template saved")).toBeTruthy();
    const saved = store.getState().noteTemplates.find((t) => t.name === "SOAP");
    const sections = saved?.sections ?? [];
    expect(sections.map((section) => section.label)).toEqual([
      "Subjective",
      "Plan",
      "Objective",
      "Home exercises",
    ]);
    expect(sections.slice(0, 3).map((section) => section.id)).toEqual([
      "subjective",
      "plan",
      "objective",
    ]);
    // A new section never reuses an id, not even a removed section's.
    expect(sections[3]?.id).toMatch(/^section-[0-9a-f]{8}$/);
    expect(sections[3]?.id).not.toBe("assessment");
  });

  it("says what's wrong instead of saving a template without a name or a section label", async () => {
    const { user, store } = renderApp(PATH);
    const before = store.getState().noteTemplates;
    await user.clear(textbox("Template name"));
    await user.click(screen.getByRole("button", { name: "Save template" }));
    expect(editor().getByText("Give the template a name.")).toBeTruthy();

    await user.type(textbox("Template name"), "SOAP");
    await user.click(editor().getByRole("button", { name: "Add section" }));
    await user.click(screen.getByRole("button", { name: "Save template" }));
    expect(await screen.findByText("Give the section a label.")).toBeTruthy();
    expect(store.getState().noteTemplates).toBe(before);
  });

  it("adds a new template last and can make it the default", async () => {
    const { user, store } = renderApp(PATH);
    await user.click(screen.getByRole("button", { name: "Add template" }));
    expect(textbox("Template name")).toHaveProperty("value", "");
    await user.type(textbox("Template name"), "Discharge summary");
    await user.click(editor().getByRole("switch", { name: "Use as default for new notes" }));
    await user.click(screen.getByRole("button", { name: "Save template" }));

    expect(await screen.findByText("Template added")).toBeTruthy();
    const templates = store.getState().noteTemplates;
    expect(templates.map((t) => [t.name, t.isDefault])).toEqual([
      ["SOAP note", false],
      ["Treatment note", false],
      ["Discharge summary", true],
    ]);
    expect(
      list()
        .getByRole("button", { name: /Discharge summary/ })
        .getAttribute("aria-current"),
    ).toBe("true");
  });

  it("moves a template in the list", async () => {
    const { user, store } = renderApp(PATH);
    expect(editor().getByRole("button", { name: "Move up in list" })).toHaveProperty(
      "disabled",
      true,
    );
    await user.click(editor().getByRole("button", { name: "Move down in list" }));
    await waitFor(() =>
      expect(store.getState().noteTemplates.map((t) => t.name)).toEqual([
        "Treatment note",
        "SOAP note",
      ]),
    );
  });

  it("won't archive a template with unsaved edits", async () => {
    const { user } = renderApp(PATH);
    await user.type(textbox("Template name"), " v2");
    expect(editor().getByRole("button", { name: "Archive template" })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("archives a template with Undo, and restores an archived one", async () => {
    const { user, store } = renderApp(PATH);
    await user.click(editor().getByRole("button", { name: "Archive template" }));
    expect(await screen.findByText("Template archived")).toBeTruthy();
    expect(list().queryByRole("button", { name: /SOAP note/ })).toBeNull();
    const archived = within(screen.getByRole("region", { name: "Archived" }));
    expect(archived.getByRole("button", { name: /SOAP note/ })).toBeTruthy();
    // The next template opens.
    expect(textbox("Template name")).toHaveProperty("value", "Treatment note");

    await user.click(archived.getByRole("button", { name: /SOAP note/ }));
    expect(editor().getByText(/This template is archived/)).toBeTruthy();
    expect(editor().getByRole("switch", { name: "Use as default for new notes" })).toHaveProperty(
      "disabled",
      true,
    );
    await user.click(editor().getByRole("button", { name: "Restore template" }));
    await waitFor(() =>
      expect(store.getState().noteTemplates.every((t) => t.archivedAt === null)).toBe(true),
    );
  });

  it("asks before switching templates with unsaved edits", async () => {
    const { user } = renderApp(PATH);
    await user.type(textbox("Template name"), " v2");
    await user.click(list().getByRole("button", { name: /Treatment note/ }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await user.click(dialog.getByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(textbox("Template name")).toHaveProperty("value", "SOAP note v2");

    await user.click(list().getByRole("button", { name: /Treatment note/ }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Discard changes",
      }),
    );
    await waitFor(() => expect(textbox("Template name")).toHaveProperty("value", "Treatment note"));
  });

  it("edits the choices of a choice section", async () => {
    const state = createDemoPractice();
    const store = new TestStore({
      ...state,
      noteTemplates: state.noteTemplates.map((template, index) =>
        index === 0
          ? {
              ...template,
              sections: [
                { id: "mood", label: "Mood", kind: "choice" as const, options: ["Calm", "Tired"] },
              ],
            }
          : template,
      ),
    });
    const { user } = renderApp(PATH, store);
    const choices = textbox("Choices, pick one (separate with commas)");
    expect(choices).toHaveProperty("value", "Calm, Tired");
    await user.type(choices, ", Upset");
    await user.click(screen.getByRole("button", { name: "Save template" }));
    await screen.findByText("Template saved");
    expect(store.getState().noteTemplates[0]?.sections[0]).toEqual({
      id: "mood",
      label: "Mood",
      kind: "choice",
      options: ["Calm", "Tired", "Upset"],
    });
  });

  it("says when there are no templates", () => {
    renderApp(PATH, new TestStore({ ...createDemoPractice(), noteTemplates: [] }));
    expect(screen.getByText(/No templates yet\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save template" })).toBeNull();
  });
});
