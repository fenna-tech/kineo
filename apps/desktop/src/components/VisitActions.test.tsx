import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Visit } from "@kineo/shared";
import { describe, expect, it, vi } from "vitest";
import { PracticeStoreProvider } from "../data/PracticeStoreProvider";
import { ToastHost } from "./Toasts";
import { VisitActions } from "./VisitActions";
import { TestStore } from "../test/testStore";

function setup(pick: (visits: Visit[], store: TestStore) => Visit | undefined) {
  const store = new TestStore();
  const visit = pick(store.getState().visits, store);
  if (!visit) throw new Error("No matching demo visit");
  const onEdit = vi.fn<() => void>();
  const onChangeDate = vi.fn<() => void>();
  const user = userEvent.setup();
  render(
    <PracticeStoreProvider store={store}>
      <VisitActions visit={visit} onEdit={onEdit} onChangeDate={onChangeDate} />
      <ToastHost />
    </PracticeStoreProvider>,
  );
  return { store, visit, onEdit, onChangeDate, user };
}

const open = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Visit actions" }));

const uninvoiced = (visits: Visit[]) => visits.find((v) => v.invoiceId === null);
const onInvoiceWithStatus = (status: string) => (visits: Visit[], store: TestStore) =>
  visits.find(
    (v) => store.getState().invoices.find((i) => i.id === v.invoiceId)?.status === status,
  );

describe("VisitActions", () => {
  it("offers all three actions on a visit that isn't on an invoice", async () => {
    const { user, onEdit, onChangeDate } = setup(uninvoiced);
    await open(user);
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Edit note",
      "Change date",
      "Delete visit",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "Edit note" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    await open(user);
    await user.click(screen.getByRole("menuitem", { name: "Change date" }));
    expect(onChangeDate).toHaveBeenCalledTimes(1);
  });

  it("deletes the visit, then Undo puts it back", async () => {
    const { user, store, visit } = setup(uninvoiced);
    const count = store.getState().visits.length;
    await open(user);
    await user.click(screen.getByRole("menuitem", { name: "Delete visit" }));
    expect(await screen.findByText("Visit deleted")).toBeTruthy();
    expect(store.getState().visits).toHaveLength(count - 1);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(store.getState().visits).toHaveLength(count));
    // Putting it back counts as a change, so it has a new updated time.
    expect(store.getState().visits.find((v) => v.id === visit.id)).toEqual({
      ...visit,
      updatedAt: expect.any(String),
    });
  });

  it("disables change date and delete, with a reason, on a sent invoice's visit", async () => {
    const { user, onChangeDate, store, visit } = setup(onInvoiceWithStatus("sent"));
    await open(user);
    const date = screen.getByRole("menuitem", { name: /Change date/ });
    const del = screen.getByRole("menuitem", { name: /Delete visit/ });
    expect(date.getAttribute("aria-disabled")).toBe("true");
    expect(del.getAttribute("aria-disabled")).toBe("true");
    expect(date.textContent).toContain("On an invoice");
    expect(
      screen.getByRole("menuitem", { name: "Edit note" }).getAttribute("aria-disabled"),
    ).not.toBe("true");
    await user.click(date);
    await user.click(del);
    expect(onChangeDate).not.toHaveBeenCalled();
    expect(store.getState().visits.some((v) => v.id === visit.id)).toBe(true);
  });

  it("also disables edit note once the invoice is paid", async () => {
    const { user, onEdit } = setup(onInvoiceWithStatus("paid"));
    await open(user);
    const edit = screen.getByRole("menuitem", { name: /Edit note/ });
    expect(edit.getAttribute("aria-disabled")).toBe("true");
    expect(edit.textContent).toContain("Paid invoice");
    await user.click(edit);
    expect(onEdit).not.toHaveBeenCalled();
  });
});
