import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";
import { LogoStore } from "@/invoice/logo";
import { LogoProvider } from "@/invoice/logo-context";
import { patientRow, renderScreen, TEST_NOW, TEST_OWNER, visitRow } from "@/test/render-screen";
import { InvoicePreview } from "./index";

const mockRouter = {
  canGoBack: jest.fn<() => boolean>(() => true),
  back: jest.fn<() => void>(),
  navigate: jest.fn<(href: unknown) => void>(),
  replace: jest.fn<(href: unknown) => void>(),
};
// jest.mock is hoisted above mockRouter, so look it up when the screen uses it.
jest.mock("expo-router", () => ({
  get router() {
    return mockRouter;
  },
  useIsFocused: () => true,
}));

// The native web view isn't there in Jest: a plain view that keeps what it was given.
jest.mock("react-native-webview", () => {
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    WebView: (props: object) => <View testID="invoice-web-view" {...props} />,
  };
});

const mockSharePdf = jest.fn<(html: string, fileName: string) => Promise<void>>();
jest.mock("@/utils/share-pdf", () => ({
  ShareUnavailableError: class ShareUnavailableError extends Error {},
  sharePdf: (html: string, fileName: string) => mockSharePdf(html, fileName),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockRouter.canGoBack.mockReturnValue(true);
  mockSharePdf.mockResolvedValue();
});

const RILEY = "11111111-1111-4111-8111-111111111111";
const INVOICE = "bbbbbbbb-0000-4000-8000-000000000001";
const LINE = "dddddddd-0000-4000-8000-000000000001";
const OWN = "eeeeeeee-0000-4000-8000-000000000001";

type Status = "draft" | "sent" | "paid";

function invoiceRow(status: Status) {
  return {
    id: INVOICE,
    owner_id: TEST_OWNER,
    patient_id: RILEY,
    number: 4,
    status,
    tax_enabled: 0,
    tax_rate_basis_points: 500,
    sent_at: status === "draft" ? null : TEST_NOW,
    paid_at: status === "paid" ? TEST_NOW : null,
    created_at: TEST_NOW,
    updated_at: TEST_NOW,
  };
}

const LINES = [
  {
    id: LINE,
    owner_id: TEST_OWNER,
    invoice_id: INVOICE,
    price_item_id: null,
    name: "Follow-up <visit>",
    unit_price_cents: 9500,
    quantity: 2,
    position: 0,
  },
];

function profileRow(phone = "604-555-0100") {
  return {
    id: OWN,
    owner_id: TEST_OWNER,
    full_name: "Sam Practitioner",
    full_name_on_invoice: 1,
    title: "Registered physiotherapist",
    title_on_invoice: 1,
    clinic_name: "",
    clinic_name_on_invoice: 0,
    address: "",
    address_on_invoice: 0,
    phone,
    phone_on_invoice: 1,
    updated_at: TEST_NOW,
  };
}

function rows(status: Status, { lines = LINES, profile = profileRow() } = {}) {
  return {
    patients: [patientRow(RILEY, "Riley Example")],
    visits: [
      visitRow("aaaaaaaa-0000-4000-8000-000000000001", RILEY, "2026-10-28", "Note.", INVOICE),
    ],
    invoices: [invoiceRow(status)],
    invoice_lines: lines,
    profiles: [profile],
    practice_settings: [SETTINGS_ROW],
  };
}

const SETTINGS_ROW = {
  id: OWN,
  owner_id: TEST_OWNER,
  default_tax_rate_basis_points: 500,
  invoice_number_prefix: "INV-",
  updated_at: TEST_NOW,
};

function lookupFor(status: Status, lineCount = 1) {
  return (sql: string): unknown => {
    if (sql.includes("COUNT(*)")) return { count: lineCount };
    if (sql.includes("FROM invoices")) return invoiceRow(status);
    // Sending reads the number format, to save the number as printed.
    if (sql.includes("FROM practice_settings")) return SETTINGS_ROW;
    // And the profile, so the invoice says who it's from.
    if (sql.includes("FROM profiles")) return profileRow();
    return null;
  };
}

const LOGO_PATH = "user_test/logo-0f8fad5b-d9cb-469f-a165-70867728950e.png";

function styleRow(logoPath: string | null, footerLogoPath: string | null = null) {
  return {
    id: OWN,
    owner_id: TEST_OWNER,
    logo_path: logoPath,
    footer_logo_path: footerLogoPath,
    accent_color: "sky",
    font: "nunito",
    header_layout: "logo-left",
    footer_note: "",
    updated_at: TEST_NOW,
  };
}

/** A promise the test settles itself. */
function deferred<T>() {
  const settle: { resolve?: (value: T) => void } = {};
  const promise = new Promise<T>((resolve) => {
    settle.resolve = resolve;
  });
  return { promise, resolve: (value: T) => settle.resolve?.(value) };
}

/** Logos from made-up bytes: none kept, downloaded as `respond` says. */
function logoStore(respond: () => Promise<Response>) {
  return new LogoStore(
    { read: () => Promise.resolve(null), write: () => Promise.resolve() },
    () => Promise.resolve("session-jwt"),
    () => respond(),
  );
}

const shownHtml = (): string => screen.getByTestId("invoice-web-view").props.source.html;

describe("Invoice preview", () => {
  it("shows the invoice as the patient receives it, from the shared template", async () => {
    await renderScreen(<InvoicePreview invoiceId={INVOICE} />, rows("draft"));
    expect(screen.getByRole("header", { name: "Preview" })).toBeTruthy();
    expect(screen.getByText("Invoice INV-0004")).toBeTruthy();
    expect(screen.getByLabelText("Invoice INV-0004 as the patient sees it")).toBeTruthy();
    expect(screen.getByLabelText("Back")).toBeTruthy();

    const html = shownHtml();
    expect(html).toContain("<title>Invoice INV-0004</title>");
    expect(html).toContain("Riley Example");
    expect(html).toContain("Sam Practitioner");
    expect(html).toContain("604-555-0100");
    expect(html).toContain("Follow-up &lt;visit&gt;");
    expect(html).toContain("$190.00");
    expect(html).toContain("Visit on October 28, 2026");
    // Laid out as a letter page, and only shown: no scripts run in it.
    expect(html).toContain('content="width=816"');
    expect(screen.getByTestId("invoice-web-view").props.javaScriptEnabled).toBe(false);
  });

  it("marks a ready draft as sent, says so and goes back to the editor", async () => {
    const { writes } = await renderScreen(
      <InvoicePreview invoiceId={INVOICE} />,
      rows("draft"),
      lookupFor("draft"),
    );
    expect(screen.queryByRole("alert")).toBeNull();
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const button = (text: string): AlertButton | undefined =>
      (alert.mock.calls.at(-1)?.[2] ?? []).find((candidate) => candidate.text === text);

    // Sending can't be undone, so it asks first; "Not yet" changes nothing.
    await fireEvent.press(screen.getByText("Mark as sent"));
    expect(alert.mock.calls.at(-1)?.[0]).toBe("Send INV-0004?");
    button("Not yet")?.onPress?.();
    expect(writes).toEqual([]);

    await fireEvent.press(screen.getByText("Mark as sent"));
    button("Mark as sent")?.onPress?.();
    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0]?.sql).toContain("UPDATE invoices SET status");
    // Sending saves the number as printed, so it never changes afterwards.
    expect(writes[0]?.parameters).toEqual([
      "sent",
      TEST_NOW,
      null,
      null,
      null,
      "INV-0004",
      TEST_NOW,
      INVOICE,
    ]);
    expect((await screen.findAllByText("Invoice sent")).length).toBeGreaterThan(0);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it("blocks sending without line items, and says what to do", async () => {
    const { writes } = await renderScreen(
      <InvoicePreview invoiceId={INVOICE} />,
      rows("draft", { lines: [] }),
      lookupFor("draft", 0),
    );
    expect(screen.getByText("Add at least one line item before sending.")).toBeTruthy();
    expect(screen.queryByText("Open Your profile")).toBeNull();
    expect(screen.queryByText("Come back here once it's saved.")).toBeNull();
    await fireEvent.press(screen.getByText("Mark as sent"));
    await fireEvent.press(screen.getByText("Share PDF"));
    expect(writes).toEqual([]);
    expect(mockSharePdf).not.toHaveBeenCalled();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("blocks sending while a profile field shown on invoices is empty, naming it and linking to Your profile", async () => {
    const { writes } = await renderScreen(
      <InvoicePreview invoiceId={INVOICE} />,
      rows("draft", { profile: profileRow("") }),
      lookupFor("draft"),
    );
    expect(screen.getByText("Add your phone before sending. It's shown on invoices.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Mark as sent"));
    await fireEvent.press(screen.getByText("Share PDF"));
    expect(writes).toEqual([]);
    expect(mockSharePdf).not.toHaveBeenCalled();
    expect(screen.getByText("Come back here once it's saved.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Open Your profile"));
    expect(mockRouter.navigate).toHaveBeenCalledWith("/profile");
  });

  it("blocks sending and sharing a funded draft whose detail is empty, naming what to add", async () => {
    const funded = {
      ...invoiceRow("draft"),
      bill_to_kind: "funding",
      bill_to_name: "Example Branch",
      bill_to_address: "PO Box 1",
      bill_to_funding_name: "Autism Funding",
      patient_funding_id: null,
      bill_to_details: JSON.stringify([
        { id: "eeeeeeee-0000-4000-8000-000000000002", label: "Billing number", value: "" },
      ]),
    };
    const { writes } = await renderScreen(
      <InvoicePreview invoiceId={INVOICE} />,
      {
        ...rows("draft", { lines: LINES.map((line) => ({ ...line, service_date: "2026-10-28" })) }),
        invoices: [funded],
      },
      lookupFor("draft"),
    );
    expect(screen.getByText("Add the billing number before sending.")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Share PDF" }).props.accessibilityState,
    ).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByText("Mark as sent"));
    await fireEvent.press(screen.getByText("Share PDF"));
    expect(writes).toEqual([]);
    expect(mockSharePdf).not.toHaveBeenCalled();
  });

  const fundedDraft = {
    ...invoiceRow("draft"),
    bill_to_kind: "funding",
    bill_to_name: "Example Branch",
    bill_to_address: "PO Box 1",
    bill_to_funding_name: "Autism Funding",
    patient_funding_id: null,
    bill_to_details: "[]",
  };

  it("blocks a funded draft with an undated line", async () => {
    await renderScreen(
      <InvoicePreview invoiceId={INVOICE} />,
      { ...rows("draft"), invoices: [fundedDraft] },
      lookupFor("draft"),
    );
    expect(screen.getByText("Pick a visit date for each line item before sending.")).toBeTruthy();
  });

  it("lets a funded draft with every line dated go out", async () => {
    await renderScreen(
      <InvoicePreview invoiceId={INVOICE} />,
      {
        ...rows("draft", { lines: LINES.map((line) => ({ ...line, service_date: "2026-10-28" })) }),
        invoices: [fundedDraft],
      },
      lookupFor("draft"),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("blocks sending and sharing until the invoice has reached the server", async () => {
    const { writes, setPending } = await renderScreen(
      <InvoicePreview invoiceId={INVOICE} />,
      rows("draft"),
      lookupFor("draft"),
    );
    await setPending([INVOICE]);
    expect(
      screen.getByText(/hasn't reached the server yet, so its number isn't final/),
    ).toBeTruthy();
    await fireEvent.press(screen.getByText("Mark as sent"));
    await fireEvent.press(screen.getByText("Share PDF"));
    expect(writes).toEqual([]);
    expect(mockSharePdf).not.toHaveBeenCalled();

    // Once it has uploaded, both work.
    await setPending([]);
    expect(screen.queryByRole("alert")).toBeNull();
    await fireEvent.press(screen.getByText("Share PDF"));
    await waitFor(() => expect(mockSharePdf).toHaveBeenCalledTimes(1));
  });

  it("shares the PDF made from the template's own HTML, named after the invoice", async () => {
    await renderScreen(<InvoicePreview invoiceId={INVOICE} />, rows("draft"));
    await fireEvent.press(screen.getByText("Share PDF"));
    await waitFor(() => expect(mockSharePdf).toHaveBeenCalledTimes(1));
    const [html, fileName] = mockSharePdf.mock.calls[0] ?? [];
    expect(fileName).toBe("Invoice INV-0004.pdf");
    // The page as it prints, not the preview's scaled-down copy.
    expect(html).toContain("width=device-width");
    expect(html).toContain("@page { size: letter;");
    expect(html).toContain("Riley Example");
    expect(html).toContain(".page { display: block; padding: 0; aspect-ratio: auto; }");
    expect(html).not.toContain("@media print");
    expect(shownHtml()).toContain("@media print");
  });

  it("says so when the PDF can't be made", async () => {
    mockSharePdf.mockRejectedValue(new Error("printer on fire: Riley Example"));
    await renderScreen(<InvoicePreview invoiceId={INVOICE} />, rows("draft"));
    await fireEvent.press(screen.getByText("Share PDF"));
    expect(
      (await screen.findAllByText("The PDF couldn't be made. Try again.")).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/printer on fire/)).toBeNull();
  });

  it("offers only sharing once sent or paid", async () => {
    const sent = await renderScreen(<InvoicePreview invoiceId={INVOICE} />, rows("sent"));
    expect(screen.getByText("This invoice has been sent.")).toBeTruthy();
    expect(screen.queryByText("Mark as sent")).toBeNull();
    // A sent invoice can be shared again even if a later change is still uploading.
    await sent.setPending([INVOICE]);
    await fireEvent.press(screen.getByText("Share PDF"));
    await waitFor(() => expect(mockSharePdf).toHaveBeenCalledTimes(1));

    await sent.setRows(rows("paid"));
    expect(screen.getByText("This invoice has been paid.")).toBeTruthy();
  });

  it("embeds the invoice fonts, so the PDF matches desktop's", async () => {
    await renderScreen(<InvoicePreview invoiceId={INVOICE} />, rows("draft"));
    const html = shownHtml();
    expect(html).toContain('font-family: "Nunito Variable"');
    expect(html).toContain('font-family: "Inter Variable"');
    expect(html).toContain("data:font/woff2;base64,");
  });

  it("shows the logo once loaded, and waits for it before sharing", async () => {
    const download = deferred<Response>();
    const logos = logoStore(() => download.promise);
    await renderScreen(
      <LogoProvider logos={logos}>
        <InvoicePreview invoiceId={INVOICE} />
      </LogoProvider>,
      { ...rows("sent"), invoice_styles: [styleRow(LOGO_PATH)] },
    );
    expect(screen.getByText("Share PDF")).toBeDisabled();
    expect(shownHtml()).not.toContain('class="logo"');

    download.resolve(new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47])));
    await waitFor(() => expect(screen.getByText("Share PDF")).toBeEnabled());
    expect(shownHtml()).toContain('<img class="logo" src="data:image/png;base64,iVBORw=="');
  });

  it("says why the logo is missing, and still lets the invoice be shared", async () => {
    const logos = logoStore(() => Promise.resolve(new Response(null, { status: 404 })));
    await renderScreen(
      <LogoProvider logos={logos}>
        <InvoicePreview invoiceId={INVOICE} />
      </LogoProvider>,
      { ...rows("sent"), invoice_styles: [styleRow(LOGO_PATH)] },
    );
    expect(await screen.findByText(/The logo couldn't be found/)).toBeTruthy();
    expect(screen.getByText("Share PDF")).toBeEnabled();
    expect(shownHtml()).not.toContain('class="logo"');
  });

  it("shows the footer logo once loaded, and waits for it before sharing", async () => {
    const download = deferred<Response>();
    const logos = logoStore(() => download.promise);
    await renderScreen(
      <LogoProvider logos={logos}>
        <InvoicePreview invoiceId={INVOICE} />
      </LogoProvider>,
      { ...rows("sent"), invoice_styles: [styleRow(null, LOGO_PATH)] },
    );
    expect(screen.getByText("Share PDF")).toBeDisabled();
    expect(shownHtml()).not.toContain('class="footer-logo"');

    download.resolve(new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47])));
    await waitFor(() => expect(screen.getByText("Share PDF")).toBeEnabled());
    expect(shownHtml()).toContain('<img class="footer-logo" src="data:image/png;base64,iVBORw=="');
  });

  it("says why the footer logo is missing, and still lets the invoice be shared", async () => {
    const logos = logoStore(() => Promise.resolve(new Response(null, { status: 404 })));
    await renderScreen(
      <LogoProvider logos={logos}>
        <InvoicePreview invoiceId={INVOICE} />
      </LogoProvider>,
      { ...rows("sent"), invoice_styles: [styleRow(null, LOGO_PATH)] },
    );
    expect(
      await screen.findByText(/Until then, invoices show without your footer logo\./),
    ).toBeTruthy();
    expect(screen.getByText("Share PDF")).toBeEnabled();
    expect(shownHtml()).not.toContain('class="footer-logo"');
  });

  it("says so when the invoice isn't there", async () => {
    await renderScreen(
      <InvoicePreview invoiceId="ffffffff-0000-4000-8000-000000000009" />,
      rows("draft"),
    );
    expect(screen.getByRole("header", { name: "Invoice not found" })).toBeTruthy();
  });
});
