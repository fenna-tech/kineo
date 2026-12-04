import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { renderScreen, TEST_NOW, TEST_OWNER } from "@/test/render-screen";
import { NoteTemplates } from "./index";

jest.mock("expo-router", () => ({
  router: { canGoBack: () => true, back: () => undefined, replace: () => undefined },
  useIsFocused: () => true,
}));

const SOAP = "dddddddd-0000-4000-8000-000000000001";
const TREATMENT = "dddddddd-0000-4000-8000-000000000002";
const OLD = "dddddddd-0000-4000-8000-000000000003";

function templateRow(
  id: string,
  name: string,
  position: number,
  extra: { is_default?: number; archived_at?: string | null } = {},
) {
  return {
    id,
    owner_id: TEST_OWNER,
    name,
    description: "",
    sections: JSON.stringify([
      { id: "subjective", label: "Subjective", kind: "text" },
      { id: "pain", label: "Pain", kind: "choice", options: ["Better", "Same", "Worse"] },
    ]),
    is_default: extra.is_default ?? 0,
    position,
    archived_at: extra.archived_at ?? null,
    created_at: TEST_NOW,
    updated_at: TEST_NOW,
  };
}

const ROWS = {
  note_templates: [
    templateRow(SOAP, "SOAP note", 0, { is_default: 1 }),
    templateRow(TREATMENT, "Treatment note", 1),
    templateRow(OLD, "Old intake", 2, { archived_at: TEST_NOW }),
  ],
};

/** Answers the writer's read of a template, so it can change it. */
const lookup = (sql: string, parameters: unknown[]) =>
  sql.includes("FROM note_templates")
    ? (ROWS.note_templates.find((row) => parameters.includes(row.id)) ?? null)
    : null;

describe("Note templates", () => {
  it("lists the templates with their sections and the default, and the archived ones apart", async () => {
    await renderScreen(<NoteTemplates />, ROWS);
    expect(screen.getByRole("header", { name: "Note templates" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "SOAP note" }).props.accessibilityHint).toBe(
      "2 sections · default",
    );
    expect(screen.getByRole("button", { name: "Treatment note" }).props.accessibilityHint).toBe(
      "2 sections",
    );
    expect(within(screen.getByLabelText("Archived")).getByText("Old intake")).toBeTruthy();
  });

  it("makes another template the default", async () => {
    const { writes } = await renderScreen(<NoteTemplates />, ROWS, lookup);
    await fireEvent.press(screen.getByRole("button", { name: "Treatment note" }));
    await fireEvent.press(screen.getByText("Make default"));
    await waitFor(() => expect(writes.length).toBeGreaterThan(0));
    const update = writes.find(
      (write) => write.sql.includes("SET name = ?") && write.parameters.includes(TREATMENT),
    );
    expect(update?.parameters).toContain(1);
    expect(
      (await screen.findAllByText("Treatment note is now the default")).length,
    ).toBeGreaterThan(0);
  });

  it("archives a template with Undo, and restores an archived one", async () => {
    const { writes } = await renderScreen(<NoteTemplates />, ROWS, lookup);
    await fireEvent.press(screen.getByRole("button", { name: "Treatment note" }));
    await fireEvent.press(screen.getByText("Archive template"));
    await waitFor(() =>
      expect(writes.some((write) => write.sql.includes("SET archived_at = ?"))).toBe(true),
    );
    expect((await screen.findAllByText("Template archived")).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Undo" }).length).toBeGreaterThan(0);

    await fireEvent.press(screen.getByRole("button", { name: "Restore Old intake" }));
    await waitFor(() =>
      expect(writes.some((write) => write.sql.includes("SET archived_at = NULL"))).toBe(true),
    );
  });

  it("makes the default template the default again when its archiving is undone", async () => {
    const { writes } = await renderScreen(<NoteTemplates />, ROWS, lookup);
    await fireEvent.press(screen.getByRole("button", { name: "SOAP note" }));
    await fireEvent.press(screen.getByText("Archive template"));
    const [undo] = await screen.findAllByRole("button", { name: "Undo" });
    if (!undo) throw new Error("No Undo button");
    await fireEvent.press(undo);
    await waitFor(() =>
      expect(
        writes.some(
          (write) =>
            write.sql.includes("SET name = ?") &&
            write.parameters.includes(SOAP) &&
            write.parameters.includes(1),
        ),
      ).toBe(true),
    );
    expect(writes.some((write) => write.sql.includes("SET archived_at = NULL"))).toBe(true);
  });
});
