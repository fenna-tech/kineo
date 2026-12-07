import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createDemoPractice } from "@kineo/data/demo";
import { renderApp } from "../test/render";
import { TestStore } from "../test/testStore";

// Made-up demo IDs.
const sentInvoice = "5eed0000-0000-4000-8000-000000000302";
const draftInvoice = "5eed0000-0000-4000-8000-000000000303";
const jordan = "5eed0000-0000-4000-8000-000000000203";

/** The invoice HTML shown in the frame beside the form or the detail. */
function invoiceHtml(): string {
  const frame = screen.getByTitle(/as the patient sees it$/);
  return frame.getAttribute("srcdoc") ?? "";
}

/**
 * Spies on printing (the system dialog's "Save as PDF"), recording the page's title
 * and the print copy of the invoice at that moment.
 */
function spyOnPrint() {
  const printed: { title: string; text: string }[] = [];
  const spy = vi.spyOn(window, "print").mockImplementation(() => {
    printed.push({
      title: document.title,
      text: document.getElementById("kineo-print")?.shadowRoot?.textContent ?? "",
    });
  });
  return Object.assign(spy, { printed });
}

describe("The invoice beside the form", () => {
  it("shows a sent invoice from the shared template", () => {
    renderApp(`/invoices/${sentInvoice}`);
    const html = invoiceHtml();
    expect(html).toContain("<title>Invoice INV-0002</title>");
    expect(html).toContain("Alex Example");
    expect(html).not.toContain("604-555-0100");
    expect(html).toContain("Morgan Testcase");
    expect(html).toContain("Visits on 15 October 2026, 22 October 2026");
    expect(html).toContain("<dt>Tax (5%)</dt><dd>$10.25</dd>");
    expect(html).toContain('<dt class="total">Total</dt><dd>$215.25</dd>');
    expect(html).toContain("Please keep this receipt");
  });

  it("uses the invoice style and the bundled Inter font", () => {
    const state = createDemoPractice();
    const store = new TestStore({
      ...state,
      invoiceStyle: { ...state.invoiceStyle, accentColor: "forest", headerLayout: "centred" },
    });
    renderApp(`/invoices/${sentInvoice}`, store);
    const html = invoiceHtml();
    expect(html).toContain("color: #166534");
    expect(html).toContain('<header class="header centred">');
    expect(html).toContain('font-family: "Inter Variable"');
  });

  it("follows a draft's changes live, and says notes never appear", async () => {
    const { user } = renderApp(`/invoices/${draftInvoice}`);
    expect(screen.getByRole("heading", { level: 2, name: "Live preview" })).toBeTruthy();
    expect(
      screen.getByText("Visit dates and services only. Notes never appear on invoices."),
    ).toBeTruthy();
    expect(invoiceHtml()).toContain('<dt class="total">Total</dt><dd>$120.00</dd>');
    await user.click(screen.getByRole("button", { name: /Increase/ }));
    expect(invoiceHtml()).toContain('<dt class="total">Total</dt><dd>$240.00</dd>');
  });

  it("downloads a sent invoice's PDF from its detail", async () => {
    const { user } = renderApp(`/invoices/${sentInvoice}`);
    const print = spyOnPrint();
    await user.click(screen.getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    // The invoice itself is printed, named for the PDF, and the title comes back after.
    expect(print.printed[0]?.title).toBe("Invoice INV-0002");
    expect(print.printed[0]?.text).toContain("Alex Example");
    expect(document.title).not.toBe("Invoice INV-0002");
  });

  it("shows Preparing PDF… while preparing the PDF on sent invoice detail", async () => {
    let resolveFonts: (() => void) | undefined;
    Object.defineProperty(document, "fonts", {
      configurable: true,
      writable: true,
      value: {
        ready: new Promise<void>((resolve) => {
          resolveFonts = resolve;
        }),
      },
    });

    try {
      const { user } = renderApp(`/invoices/${sentInvoice}`);
      const print = spyOnPrint();
      await user.click(screen.getByRole("button", { name: "Download PDF" }));

      expect(await screen.findByRole("status")).toHaveProperty("textContent", "Preparing PDF…");

      resolveFonts?.();
      await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
      expect(screen.getByRole("button", { name: "Download PDF" })).toBeTruthy();
    } finally {
      Reflect.deleteProperty(document, "fonts");
    }
  });
});

describe("Sending a draft", () => {
  it("asks first, then marks it sent and shows its detail", async () => {
    const { user, store, router } = renderApp(`/invoices/${draftInvoice}`);
    await user.click(screen.getByRole("button", { name: "Send invoice" }));
    const dialog = within(screen.getByRole("alertdialog", { name: "Send INV-0003?" }));
    expect(dialog.getByRole("heading", { name: "Send INV-0003?" })).toBeTruthy();
    expect(
      dialog.getByText(
        "Download the PDF and send it to Casey Fictional. Once it's marked as sent, it can't be changed.",
      ),
    ).toBeTruthy();
    expect(dialog.getByText("INV-0003.pdf")).toBeTruthy();
    expect(dialog.getByText(/^\d+ visits? · \$[\d,.]+ · Casey Fictional$/)).toBeTruthy();
    expect(store.getState().invoices.find((i) => i.id === draftInvoice)?.status).toBe("draft");

    await user.click(dialog.getByRole("button", { name: "Mark as sent" }));
    expect(await screen.findByText("Invoice sent")).toBeTruthy();
    expect(store.getState().invoices.find((i) => i.id === draftInvoice)?.status).toBe("sent");
    expect(await screen.findByRole("button", { name: "Record payment" })).toBeTruthy();
    // The toast is an alert dialog too; the Send dialog itself has closed.
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog", { name: "Send INV-0003?" })).toBeNull(),
    );
    expect(router.state.location.pathname).toBe(`/invoices/${draftInvoice}`);
  });

  it("sends a complete funded draft, with Bill to and dated rows on the invoice", async () => {
    const store = new TestStore();
    await store.addPatientFunding({
      patientId: jordan,
      fundingTypeId: "5eed0000-0000-4000-8000-000000000701",
      detailValues: { "5eed0000-0000-4000-8000-000000000702": "4821" },
      periodStart: null,
      periodEnd: null,
    });
    const invoice = await store.createInvoice(jordan, [
      "5eed0000-0000-4000-8000-000000000405",
      "5eed0000-0000-4000-8000-000000000406",
    ]);
    await store.addLine(invoice.id, "5eed0000-0000-4000-8000-000000000102");
    const { user } = renderApp(`/invoices/${invoice.id}`, store);

    expect(screen.queryByRole("alert")).toBeNull();
    const html = invoiceHtml();
    expect(html).toContain("Autism Funding Branch, Ministry of Children and Family Development");
    expect(html).toContain("Bill for");
    expect(html).toContain("Billing number");
    expect(html).toContain("4821");
    expect(html).toContain("28 October 2026");
    expect(html).toContain("4 November 2026");

    await user.click(screen.getByRole("button", { name: "Send invoice" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Mark as sent" }),
    );
    expect(await screen.findByText("Invoice sent")).toBeTruthy();
    expect(store.getState().invoices.find((i) => i.id === invoice.id)?.status).toBe("sent");
  });

  it("downloads the PDF from the dialog without sending", async () => {
    const { user, store } = renderApp(`/invoices/${draftInvoice}`);
    const print = spyOnPrint();
    await user.click(screen.getByRole("button", { name: "Send invoice" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Download PDF" }),
    );
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(store.getState().invoices.find((i) => i.id === draftInvoice)?.status).toBe("draft");
  });

  it("shows Preparing PDF… while downloading the PDF from the send dialog", async () => {
    let resolveFonts: (() => void) | undefined;
    Object.defineProperty(document, "fonts", {
      configurable: true,
      writable: true,
      value: {
        ready: new Promise<void>((resolve) => {
          resolveFonts = resolve;
        }),
      },
    });

    try {
      const { user, store } = renderApp(`/invoices/${draftInvoice}`);
      const print = spyOnPrint();
      await user.click(screen.getByRole("button", { name: "Send invoice" }));
      const dialog = within(screen.getByRole("alertdialog", { name: "Send INV-0003?" }));
      await user.click(dialog.getByRole("button", { name: "Download PDF" }));

      expect(await dialog.findByRole("status")).toHaveProperty("textContent", "Preparing PDF…");

      resolveFonts?.();
      await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(dialog.queryByRole("status")).toBeNull());
      expect(dialog.getByRole("button", { name: "Download PDF" })).toBeTruthy();
      expect(store.getState().invoices.find((i) => i.id === draftInvoice)?.status).toBe("draft");
    } finally {
      Reflect.deleteProperty(document, "fonts");
    }
  });

  it("backs out with Keep editing without sending, keeping the draft intact", async () => {
    const { user, store } = renderApp(`/invoices/${draftInvoice}`);
    await user.click(screen.getByRole("button", { name: "Send invoice" }));
    const dialog = within(screen.getByRole("alertdialog", { name: "Send INV-0003?" }));

    await user.click(dialog.getByRole("button", { name: "Keep editing" }));
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog", { name: "Send INV-0003?" })).toBeNull(),
    );
    expect(store.getState().invoices.find((i) => i.id === draftInvoice)?.status).toBe("draft");
    expect(screen.getByRole("button", { name: "Send invoice" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Record payment" })).toBeNull();
  });

  it("focuses Keep editing when the Send dialog opens, with Mark as sent unfocused", async () => {
    const { user } = renderApp(`/invoices/${draftInvoice}`);
    await user.click(screen.getByRole("button", { name: "Send invoice" }));
    const dialog = within(screen.getByRole("alertdialog", { name: "Send INV-0003?" }));

    const buttons = dialog.getAllByRole("button");
    const keepEditing = dialog.getByRole("button", { name: "Keep editing" });
    const downloadPdf = dialog.getByRole("button", { name: "Download PDF" });
    const markAsSent = dialog.getByRole("button", { name: "Mark as sent" });

    // Buttons appear in order: Keep editing, Download PDF, Mark as sent.
    expect(buttons).toEqual([keepEditing, downloadPdf, markAsSent]);

    // Keep editing has initial focus; Mark as sent does not.
    await waitFor(() => expect(document.activeElement).toBe(keepEditing));
    expect(document.activeElement).not.toBe(markAsSent);
  });

  it("offers Download PDF and Mark as sent in the menu beside Send invoice", async () => {
    const { user, store } = renderApp(`/invoices/${draftInvoice}`);
    const print = spyOnPrint();
    await user.click(screen.getByRole("button", { name: "More ways to send" }));
    await user.click(await screen.findByRole("menuitem", { name: "Download PDF" }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));

    await user.click(screen.getByRole("button", { name: "More ways to send" }));
    await user.click(await screen.findByRole("menuitem", { name: "Mark as sent" }));
    // Mark as sent asks first too: it can't be undone.
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(store.getState().invoices.find((i) => i.id === draftInvoice)?.status).toBe("draft");
  });

  it("won't send without line items and says what to do", async () => {
    const store = new TestStore();
    await store.setVisitItems("5eed0000-0000-4000-8000-000000000405", []);
    const invoice = await store.createInvoice(jordan, ["5eed0000-0000-4000-8000-000000000405"]);
    renderApp(`/invoices/${invoice.id}`, store);
    expect(screen.getByRole("alert").textContent).toBe(
      "Add at least one line item before sending.",
    );
    expect(screen.getByRole("button", { name: "Send invoice" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "More ways to send" })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("won't send while a field shown on invoices is empty, and links to Your profile", async () => {
    const state = createDemoPractice();
    const store = new TestStore({
      ...state,
      profile: { ...state.profile, clinicName: { value: "", showOnInvoice: true } },
    });
    const { user, router } = renderApp(`/invoices/${draftInvoice}`, store);
    const alert = within(screen.getByRole("alert"));
    expect(
      alert.getByText(/^Add your clinic name before sending\. It's shown on invoices\./),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send invoice" })).toHaveProperty("disabled", true);
    await user.click(alert.getByRole("link", { name: "Open Your profile" }));
    expect(router.state.location.pathname).toBe("/settings/profile");
  });

  it("has no preview screen of its own any more", () => {
    const { router } = renderApp(`/invoices/${draftInvoice}/preview`);
    expect(router.state.location.pathname).toBe("/");
  });
});
