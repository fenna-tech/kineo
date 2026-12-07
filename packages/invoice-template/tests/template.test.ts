import {
  DEFAULT_INVOICE_NUMBER_FORMAT,
  type Invoice,
  type InvoiceStyle,
  type LineItem,
  type Profile,
} from "@kineo/shared";
import { describe, expect, it } from "vitest";
import { escapeHtml, renderInvoiceHtml, type InvoiceTemplateInput } from "../src/index";

// Made-up test data only.
const owner = "user_test_owner";
const invoice: Invoice = {
  id: "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f",
  ownerId: owner,
  patientId: "8f3b0b8e-2c1d-4a8e-9f1a-1b2c3d4e5f60",
  number: 2,
  status: "sent",
  taxEnabled: true,
  taxRateBasisPoints: 500,
  sentAt: "2026-10-22T19:00:00Z",
  paidAt: null,
  cancelledAt: null,
  cancelledVisitDates: null,
  createdAt: "2026-10-22T18:00:00Z",
  updatedAt: "2026-10-22T19:00:00Z",
};
const line = (
  name: string,
  unitPriceCents: number,
  quantity: number,
  position: number,
): LineItem => ({
  id: `00000000-0000-4000-8000-00000000000${position}`,
  ownerId: owner,
  invoiceId: invoice.id,
  priceItemId: null,
  name,
  unitPriceCents,
  quantity,
  position,
});
const profile: Profile = {
  ownerId: owner,
  fullName: { value: "Alex Example", showOnInvoice: true },
  title: { value: "Registered Physiotherapist", showOnInvoice: true },
  clinicName: { value: "Example Physio", showOnInvoice: true },
  address: { value: "100 Sample St", showOnInvoice: true },
  phone: { value: "604-555-0100", showOnInvoice: false },
  updatedAt: "2026-10-01T00:00:00Z",
};
const style: InvoiceStyle = {
  ownerId: owner,
  logoPath: null,
  footerLogoPath: null,
  showMadeWith: true,
  accentColor: "sky",
  font: "clean",
  headerLayout: "logo-left",
  footerNote: "Thank you.",
  updatedAt: "2026-10-01T00:00:00Z",
};
const base: InvoiceTemplateInput = {
  invoice,
  // Out of order on purpose: the template sorts by position.
  lines: [line("Exercise band", 1500, 1, 1), line("Follow-up treatment", 9500, 2, 0)],
  patient: { fullName: "Morgan Testcase" },
  visits: [{ visitDate: "2026-10-22" }, { visitDate: "2026-10-15" }],
  profile,
  settings: {
    invoiceNumberFormat: { ...DEFAULT_INVOICE_NUMBER_FORMAT, prefix: "INV" },
    invoiceDateFormat: "day_month_year",
  },
  style,
};

describe("renderInvoiceHtml", () => {
  const html = renderInvoiceHtml(base);

  it("is a complete document titled with the invoice number", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("<title>Invoice INV-0002</title>");
    expect(html).toContain('<html lang="en-CA">');
  });

  it("prints a sent invoice's saved number, whatever the format says now", () => {
    const saved = renderInvoiceHtml({
      ...base,
      invoice: { ...invoice, displayNumber: "OLD/2026/02" },
      settings: {
        ...base.settings,
        invoiceNumberFormat: { ...DEFAULT_INVOICE_NUMBER_FORMAT, prefix: "NEW" },
      },
    });
    expect(saved).toContain("<title>Invoice OLD/2026/02</title>");
    expect(saved).not.toContain("NEW");
  });

  it("replaces the invoice number when numberText is provided, escaping special characters", () => {
    const withCustomText = renderInvoiceHtml({
      ...base,
      numberText: "Given when you're online",
    });
    expect(withCustomText).toContain("<title>Invoice Given when you&#39;re online</title>");
    expect(withCustomText).toContain("<p>Given when you&#39;re online</p>");
    expect(withCustomText).not.toContain("INV-0002");

    const withEscapedChars = renderInvoiceHtml({
      ...base,
      numberText: "Draft <pending> & 'unassigned'",
    });
    expect(withEscapedChars).toContain(
      "<title>Invoice Draft &lt;pending&gt; &amp; &#39;unassigned&#39;</title>",
    );
    expect(withEscapedChars).toContain("<p>Draft &lt;pending&gt; &amp; &#39;unassigned&#39;</p>");
    expect(withEscapedChars).not.toContain("INV-0002");

    // Without numberText, the output is unchanged.
    const normal = renderInvoiceHtml(base);
    expect(normal).toContain("<title>Invoice INV-0002</title>");
    expect(normal).toContain("<p>INV-0002</p>");
  });

  it("shows only the profile fields marked show on invoice", () => {
    expect(html).toContain('<p class="from-name">Alex Example</p>');
    expect(html).toContain("Registered Physiotherapist");
    expect(html).not.toContain("604-555-0100");
  });

  it("shows the patient, the visit dates in order and the sent date", () => {
    expect(html).toContain('<p class="name">Morgan Testcase</p>');
    expect(html).toContain("Visits on 15 October 2026, 22 October 2026");
    expect(html).toContain("22 October 2026</p>");
  });

  it("prints every date in the practice's chosen format", () => {
    const us = renderInvoiceHtml({
      ...base,
      settings: { ...base.settings, invoiceDateFormat: "month_day_year" },
    });
    expect(us).toContain("Visits on October 15, 2026, October 22, 2026");
    expect(us).toContain("October 22, 2026</p>");
    const iso = renderInvoiceHtml({
      ...base,
      settings: { ...base.settings, invoiceDateFormat: "iso" },
    });
    expect(iso).toContain("Visits on 2026-10-15, 2026-10-22");
  });

  it("keeps a sent invoice's date format, whatever the setting says now", () => {
    const sent = renderInvoiceHtml({
      ...base,
      invoice: { ...invoice, dateFormat: "day_mon_year" },
      settings: { ...base.settings, invoiceDateFormat: "iso" },
    });
    expect(sent).toContain("Visits on 15 Oct 2026, 22 Oct 2026");
    expect(sent).not.toContain("2026-10-15");
  });

  it("shows a day with several visits once, with a count", () => {
    const sameDay = renderInvoiceHtml({
      ...base,
      visits: [
        { visitDate: "2026-10-22" },
        { visitDate: "2026-10-15" },
        { visitDate: "2026-10-22" },
      ],
    });
    expect(sameDay).toContain("Visits on 15 October 2026, 22 October 2026 (2)");

    const oneDay = renderInvoiceHtml({
      ...base,
      visits: [{ visitDate: "2026-10-15" }, { visitDate: "2026-10-15" }],
    });
    expect(oneDay).toContain("Visits on 15 October 2026 (2)");
  });

  it("lists lines in position order with amounts, then the totals with tax", () => {
    expect(html.indexOf("Follow-up treatment")).toBeLessThan(html.indexOf("Exercise band"));
    expect(html).toContain('<td class="num">$190.00</td>');
    expect(html).toContain("<dt>Subtotal</dt><dd>$205.00</dd>");
    expect(html).toContain("<dt>Tax (5%)</dt><dd>$10.25</dd>");
    expect(html).toContain('<dt class="total">Total</dt><dd>$215.25</dd>');
  });

  it("leaves tax out when it's off", () => {
    const noTax = renderInvoiceHtml({ ...base, invoice: { ...invoice, taxEnabled: false } });
    expect(noTax).not.toContain("<dt>Tax");
    expect(noTax).toContain('<dt class="total">Total</dt><dd>$205.00</dd>');
  });

  it("says when there are no line items", () => {
    const empty = renderInvoiceHtml({ ...base, lines: [] });
    expect(empty).toContain("No line items");
    expect(empty).toContain('<dt class="total">Total</dt><dd>$0.00</dd>');
  });

  it("uses the draft's created date before it's sent", () => {
    const draft = renderInvoiceHtml({
      ...base,
      invoice: { ...invoice, status: "draft", sentAt: null, createdAt: "2026-11-03T18:00:00Z" },
    });
    expect(draft).toContain("3 November 2026</p>");
  });

  it("marks a cancelled invoice as Cancelled and shows the visit dates it kept", () => {
    const cancelled: Invoice = {
      ...invoice,
      status: "cancelled",
      cancelledAt: "2026-10-25T18:00:00Z",
      cancelledVisitDates: ["2026-10-20", "2026-10-15"],
    };
    const cancelledHtml = renderInvoiceHtml({ ...base, invoice: cancelled, visits: [] });
    expect(cancelledHtml).toContain('<p class="cancelled-mark">Cancelled</p>');
    expect(cancelledHtml.indexOf("15 October 2026")).toBeGreaterThan(-1);
    expect(cancelledHtml.indexOf("15 October 2026")).toBeLessThan(
      cancelledHtml.indexOf("20 October 2026"),
    );
  });

  it("doesn't mark a sent or paid invoice as cancelled", () => {
    expect(html).not.toContain('cancelled-mark">');
  });

  it("applies the style: accent colour, font, centred header and footer note", () => {
    const styled = renderInvoiceHtml({
      ...base,
      style: {
        ...style,
        accentColor: "forest",
        font: "serif",
        headerLayout: "centred",
        footerNote: "",
      },
    });
    expect(styled).toContain("color: #166534");
    expect(styled).toContain("font-family: Georgia");
    expect(styled).toContain('<header class="header centred">');
    expect(styled).not.toContain('class="footer-note"');
    expect(html).toContain('<p class="footer-note">Thank you.</p>');
  });

  it("shows the logo only when the style has one and the app passes its source", () => {
    expect(html).not.toContain('class="logo"');
    const withLogo = renderInvoiceHtml({
      ...base,
      style: { ...style, logoPath: "logos/owner.png" },
      logoSrc: "data:image/png;base64,AAAA",
    });
    expect(withLogo).toContain('<img class="logo" src="data:image/png;base64,AAAA" alt="" />');
  });

  it("shows the footer logo only with both the path and the source, escaped", () => {
    expect(html).not.toContain('class="footer-logo"');
    const pathOnly = renderInvoiceHtml({
      ...base,
      style: { ...style, footerLogoPath: "logos/footer.png" },
    });
    expect(pathOnly).not.toContain('class="footer-logo"');
    const srcOnly = renderInvoiceHtml({ ...base, footerLogoSrc: "data:image/png;base64,BBBB" });
    expect(srcOnly).not.toContain('class="footer-logo"');
    const both = renderInvoiceHtml({
      ...base,
      style: { ...style, footerLogoPath: "logos/footer.png" },
      footerLogoSrc: 'x.png" onerror="y',
    });
    expect(both).toContain('<img class="footer-logo" src="x.png&quot; onerror=&quot;y" alt="" />');
    expect(both.indexOf("Thank you.")).toBeLessThan(both.indexOf('class="footer-logo"'));
    expect(both.indexOf('class="footer-logo"')).toBeLessThan(both.indexOf("Made with"));
    expect(both).toContain("max-height: 40px; max-width: 160px");
  });

  it("hides Made with kineō when the style turns it off", () => {
    const off = renderInvoiceHtml({ ...base, style: { ...style, showMadeWith: false } });
    expect(off).not.toContain('<p class="made-with">');
    expect(off).toContain('<p class="footer-note">Thank you.</p>');
  });

  it("leaves the footer out when it would be empty", () => {
    const empty = renderInvoiceHtml({
      ...base,
      style: { ...style, footerNote: " ", showMadeWith: false },
    });
    expect(empty).not.toContain("<footer");
    expect(html).toContain('<footer class="section page-footer">');
  });

  it("orders the sections header, bill to, items, footer", () => {
    const order = [
      'class="section header-section"',
      'class="bill-to"',
      'class="section items-section"',
      'class="section page-footer"',
    ].map((marker) => html.indexOf(marker));
    expect(order.every((index) => index > -1)).toBe(true);
    expect(order).toEqual(order.toSorted((a, b) => a - b));
  });

  it("lays the page out as a letter page on screen, with the footer following the totals", () => {
    expect(html).toContain("aspect-ratio: 8.5 / 11");
    expect(html).toContain("gap: 32px");
    expect(html).toContain(".page-footer { gap: 12px; margin-top: 16px; }");
    expect(html).not.toContain("margin-top: auto");
  });

  it("prints as block flow with no page-high box, keeping the footer in one piece", () => {
    const print = html.slice(html.indexOf("@media print {"), html.indexOf("</style>"));
    expect(print).toContain(".page { display: block; padding: 0; aspect-ratio: auto; }");
    expect(print).toContain(".section { display: block; }");
    expect(print).toContain(
      "tr, .totals, .page-footer { break-inside: avoid; page-break-inside: avoid; }",
    );
    expect(html).not.toContain("min-height");
    // The print rules come last, so they override the screen margins they share.
    expect(html.lastIndexOf(".totals {")).toBeLessThan(html.indexOf("@media print {"));
    expect(html.lastIndexOf(".footer-logo {")).toBeLessThan(html.indexOf("@media print {"));
  });

  it("emits print block-flow rules directly without @media print when forPdf is true", () => {
    const pdfHtml = renderInvoiceHtml({ ...base, forPdf: true });
    expect(pdfHtml).not.toContain("@media print");
    const styleBlock = pdfHtml.slice(pdfHtml.indexOf("<style>"), pdfHtml.indexOf("</style>"));
    expect(styleBlock).toContain(".page { display: block; padding: 0; aspect-ratio: auto; }");
    expect(styleBlock).toContain(
      "tr, .totals, .page-footer { break-inside: avoid; page-break-inside: avoid; }",
    );

    const withForPdfFalse = renderInvoiceHtml({ ...base, forPdf: false });
    expect(withForPdfFalse).toBe(html);
  });

  it("includes the app's font CSS", () => {
    const withFonts = renderInvoiceHtml({
      ...base,
      fontFaceCss: "@font-face { font-family: Inter; }",
    });
    expect(withFonts).toContain("@font-face { font-family: Inter; }");
  });

  it("escapes everything the practitioner or patient typed", () => {
    const tricky = renderInvoiceHtml({
      ...base,
      patient: { fullName: '<script>alert("x")</script>' },
      lines: [line("A & B <i>", 100, 1, 0)],
      style: { ...style, footerNote: "Thanks <b>" },
    });
    expect(tricky).not.toContain("<script>");
    expect(tricky).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(tricky).toContain("A &amp; B &lt;i&gt;");
    expect(tricky).toContain("Thanks &lt;b&gt;");
  });

  it("ends with a small Made with kineō line using the drawn macron", () => {
    expect(html).toContain(
      'Made with <span class="wordmark" aria-label="Kineō">kine<span class="o">o</span></span>',
    );
  });
});

const dated = (name: string, position: number, serviceDate: string | null): LineItem => ({
  ...line(name, 9500, 1, position),
  serviceDate,
});

describe("funded invoices", () => {
  const fundedInvoice: Invoice = {
    ...invoice,
    billTo: {
      kind: "funding",
      patientFundingId: null,
      fundingName: "Example Funder",
      name: "Example Funding Branch",
      address: "PO Box 1\nVictoria BC V8W 1A1",
      details: [
        { id: "5e6f7a8b-9c0d-4e1f-8a3b-4c5d6e7f8091", label: "Billing number", value: "4821" },
        { id: "6f7a8b9c-0d1e-4f2a-9b4c-5d6e7f809102", label: "Empty one", value: " " },
      ],
    },
  };
  const funded = renderInvoiceHtml({
    ...base,
    invoice: fundedInvoice,
    lines: [dated("Later visit", 0, "2026-11-12"), dated("Earlier visit", 1, "2026-11-04")],
  });

  it("bills the recipient and names the client with their details", () => {
    expect(funded).toContain('<p class="name">Example Funding Branch</p>');
    expect(funded).toContain("<p>PO Box 1</p>");
    expect(funded).toContain("<p>Victoria BC V8W 1A1</p>");
    expect(funded).toContain('<p class="label">Bill for</p>');
    expect(funded).toContain('<p class="name">Morgan Testcase</p>');
    expect(funded).toContain('<p class="label">Billing number</p><p class="name id">4821</p>');
    // An empty detail still prints, with a dash, so the preview shows what's missing.
    expect(funded).toContain('<p class="label">Empty one</p><p class="name id">—</p>');
  });

  it("dates the lines, earliest first, and leaves out the visits line", () => {
    expect(funded).toContain("<th>Date</th><th>Service</th>");
    expect(funded).toContain('<th class="num">Rate</th>');
    expect(funded.indexOf("4 November 2026")).toBeGreaterThan(-1);
    expect(funded.indexOf("4 November 2026")).toBeLessThan(funded.indexOf("12 November 2026"));
    expect(funded).not.toContain("Visits on");
    expect(funded).not.toContain("Visit on");
  });

  it("puts undated lines last with a dash, and widens the empty row", () => {
    const mixed = renderInvoiceHtml({
      ...base,
      invoice: fundedInvoice,
      lines: [dated("No date", 0, null), dated("Dated", 1, "2026-11-04")],
    });
    expect(mixed.indexOf("Dated")).toBeLessThan(mixed.indexOf("No date"));
    expect(mixed).toContain("<td>\u2014</td>");
    expect(renderInvoiceHtml({ ...base, invoice: fundedInvoice, lines: [] })).toContain(
      'colspan="5"',
    );
  });

  it("escapes labels, values and the recipient", () => {
    const tricky = renderInvoiceHtml({
      ...base,
      invoice: {
        ...fundedInvoice,
        billTo: {
          kind: "funding",
          patientFundingId: null,
          fundingName: "F",
          name: "<b>Name</b>",
          address: "<i>Addr</i>",
          details: [
            {
              id: "5e6f7a8b-9c0d-4e1f-8a3b-4c5d6e7f8091",
              label: "<u>Label</u>",
              value: "<script>x</script>",
            },
          ],
        },
      },
    });
    expect(tricky).not.toContain("<script>");
    expect(tricky).not.toContain("<u>Label");
    expect(tricky).toContain("&lt;b&gt;Name&lt;/b&gt;");
    expect(tricky).toContain("&lt;i&gt;Addr&lt;/i&gt;");
    expect(tricky).toContain("&lt;u&gt;Label&lt;/u&gt;");
  });
});

describe("self-pay invoices", () => {
  it("bills the patient, with their billing address when set, and keeps the old table", () => {
    const html = renderInvoiceHtml({
      ...base,
      patient: { fullName: "Morgan Testcase", billingAddress: "5 Sample Ave\nBurnaby BC" },
    });
    expect(html).toContain('<p class="label">Bill to</p>');
    expect(html).toContain('<p class="name">Morgan Testcase</p>');
    expect(html).toContain("<p>5 Sample Ave</p>");
    expect(html).toContain("<p>Burnaby BC</p>");
    expect(html).not.toContain('<p class="label">Bill for</p>');
    expect(html).toContain("<th>Item</th>");
    expect(html).not.toContain("<th>Date</th>");
    expect(html).toContain("Visits on");
  });

  it("uses the invoice's own self-pay name over the patient's", () => {
    const html = renderInvoiceHtml({
      ...base,
      invoice: { ...invoice, billTo: { kind: "patient", name: "Kept Name", address: "" } },
    });
    expect(html).toContain('<p class="name">Kept Name</p>');
  });

  it("keeps 4 columns for an empty table", () => {
    expect(renderInvoiceHtml({ ...base, lines: [] })).toContain('colspan="4"');
  });
});

describe("escapeHtml", () => {
  it("escapes the five HTML special characters", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
    );
  });
});

describe("patientDetails on invoices", () => {
  const sampleDetails = [
    { id: "detail-1", label: "Parent or guardian", value: "Jordan Example" },
    { id: "detail-2", label: "Phone", value: "604-555-0142" },
  ];

  const fundedInvoiceBase: Invoice = {
    ...invoice,
    billTo: {
      kind: "funding",
      patientFundingId: null,
      fundingName: "Example Funder",
      name: "Example Funding Branch",
      address: "PO Box 1\nVictoria BC V8W 1A1",
      details: [
        { id: "5e6f7a8b-9c0d-4e1f-8a3b-4c5d6e7f8091", label: "Billing number", value: "4821" },
      ],
    },
  };

  it("prints self-pay patientDetails under billTo name and address before visits", () => {
    const html = renderInvoiceHtml({
      ...base,
      patient: { fullName: "Morgan Testcase", billingAddress: "5 Sample Ave\nBurnaby BC" },
      invoice: { ...invoice, patientDetails: sampleDetails },
    });

    const billToSection = html.slice(
      html.indexOf('<section class="bill-to">'),
      html.indexOf("</section>"),
    );

    const parentHtml = '<p class="label">Parent or guardian</p><p>Jordan Example</p>';
    const phoneHtml = '<p class="label">Phone</p><p>604-555-0142</p>';

    expect(billToSection).toContain(parentHtml);
    expect(billToSection).toContain(phoneHtml);

    const nameIdx = billToSection.indexOf('<p class="name">Morgan Testcase</p>');
    const addressIdx = billToSection.indexOf("<p>Burnaby BC</p>");
    const parentIdx = billToSection.indexOf(parentHtml);
    const phoneIdx = billToSection.indexOf(phoneHtml);
    const visitsIdx = billToSection.indexOf("Visits on 15 October 2026, 22 October 2026");

    expect(nameIdx).toBeGreaterThan(-1);
    expect(addressIdx).toBeGreaterThan(nameIdx);
    expect(parentIdx).toBeGreaterThan(addressIdx);
    expect(phoneIdx).toBeGreaterThan(parentIdx);
    expect(visitsIdx).toBeGreaterThan(phoneIdx);
  });

  it("prints funded patientDetails in the Bill for column under patient name and before funder details", () => {
    const html = renderInvoiceHtml({
      ...base,
      invoice: { ...fundedInvoiceBase, patientDetails: sampleDetails },
      lines: [dated("Initial visit", 0, "2026-11-04")],
    });

    const billToSection = html.slice(
      html.indexOf('<section class="bill-to">'),
      html.indexOf("</section>"),
    );
    const billForIdx = billToSection.indexOf('<p class="label">Bill for</p>');
    const billToCol = billToSection.slice(0, billForIdx);
    const billForCol = billToSection.slice(billForIdx);

    const parentHtml = '<p class="label">Parent or guardian</p><p>Jordan Example</p>';
    const phoneHtml = '<p class="label">Phone</p><p>604-555-0142</p>';

    expect(billToCol).not.toContain("Parent or guardian");
    expect(billToCol).not.toContain("Jordan Example");

    expect(billForCol).toContain(parentHtml);
    expect(billForCol).toContain(phoneHtml);

    const patientIdx = billForCol.indexOf('<p class="name">Morgan Testcase</p>');
    const parentIdx = billForCol.indexOf(parentHtml);
    const phoneIdx = billForCol.indexOf(phoneHtml);
    const funderDetailIdx = billForCol.indexOf(
      '<p class="label">Billing number</p><p class="name id">4821</p>',
    );

    expect(patientIdx).toBeGreaterThan(-1);
    expect(parentIdx).toBeGreaterThan(patientIdx);
    expect(phoneIdx).toBeGreaterThan(parentIdx);
    expect(funderDetailIdx).toBeGreaterThan(phoneIdx);
  });

  it("produces identical HTML when patientDetails is empty or omitted, and skips empty values", () => {
    const selfPayOmitted = renderInvoiceHtml(base);
    const selfPayEmpty = renderInvoiceHtml({
      ...base,
      invoice: { ...invoice, patientDetails: [] },
    });
    const selfPayBlankValues = renderInvoiceHtml({
      ...base,
      invoice: {
        ...invoice,
        patientDetails: [
          { id: "blank-1", label: "Phone", value: "" },
          { id: "blank-2", label: "Email", value: "   " },
        ],
      },
    });

    expect(selfPayEmpty).toBe(selfPayOmitted);
    expect(selfPayBlankValues).toBe(selfPayOmitted);
    expect(selfPayBlankValues).not.toContain('<p class="label">Phone</p>');
    expect(selfPayBlankValues).not.toContain('<p class="label">Email</p>');
    expect(selfPayBlankValues).not.toContain("<p></p>");

    const fundedInput = {
      ...base,
      invoice: fundedInvoiceBase,
      lines: [dated("Initial visit", 0, "2026-11-04")],
    };
    const fundedOmitted = renderInvoiceHtml(fundedInput);
    const fundedEmpty = renderInvoiceHtml({
      ...fundedInput,
      invoice: { ...fundedInvoiceBase, patientDetails: [] },
    });
    const fundedBlankValues = renderInvoiceHtml({
      ...fundedInput,
      invoice: {
        ...fundedInvoiceBase,
        patientDetails: [
          { id: "blank-1", label: "Phone", value: "" },
          { id: "blank-2", label: "Email", value: "   " },
        ],
      },
    });

    expect(fundedEmpty).toBe(fundedOmitted);
    expect(fundedBlankValues).toBe(fundedOmitted);
    expect(fundedBlankValues).not.toContain('<p class="label">Phone</p>');
    expect(fundedBlankValues).not.toContain('<p class="label">Email</p>');
    expect(fundedBlankValues).not.toContain("<p></p>");

    const selfPayMixed = renderInvoiceHtml({
      ...base,
      invoice: {
        ...invoice,
        patientDetails: [
          { id: "blank-1", label: "Phone", value: "   " },
          { id: "valid-1", label: "Email", value: "jordan@example.com" },
        ],
      },
    });
    expect(selfPayMixed).not.toContain('<p class="label">Phone</p>');
    expect(selfPayMixed).not.toContain("<p></p>");
    expect(selfPayMixed).toContain('<p class="label">Email</p><p>jordan@example.com</p>');
  });

  it("escapes HTML special characters in patientDetails labels and values", () => {
    const trickyDetails = [
      {
        id: "tricky-1",
        label: `<script>alert("l")</script> & 'Tag'`,
        value: `<script>alert("v")</script> & "Val" 'q'`,
      },
    ];
    const expectedEscaped =
      '<p class="label">&lt;script&gt;alert(&quot;l&quot;)&lt;/script&gt; &amp; &#39;Tag&#39;</p>' +
      "<p>&lt;script&gt;alert(&quot;v&quot;)&lt;/script&gt; &amp; &quot;Val&quot; &#39;q&#39;</p>";

    const selfPayHtml = renderInvoiceHtml({
      ...base,
      invoice: { ...invoice, patientDetails: trickyDetails },
    });
    expect(selfPayHtml).not.toContain("<script>");
    expect(selfPayHtml).toContain(expectedEscaped);

    const fundedHtml = renderInvoiceHtml({
      ...base,
      invoice: { ...fundedInvoiceBase, patientDetails: trickyDetails },
      lines: [dated("Initial visit", 0, "2026-11-04")],
    });
    expect(fundedHtml).not.toContain("<script>");
    expect(fundedHtml).toContain(expectedEscaped);
  });
});
