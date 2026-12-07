import type { ReactNode } from "react";
import { createMemoryRouter, Navigate, type RouteObject } from "react-router";
import { PracticeGate } from "./data/PracticeStoreProvider";
import { FundingTypeEditor } from "./screens/FundingTypeEditor";
import { FundingTypes } from "./screens/FundingTypes";
import { Home } from "./screens/Home";
import { Invoice } from "./screens/Invoice";
import { InvoiceStyle } from "./screens/InvoiceStyle";
import { Invoices } from "./screens/Invoices";
import { MonthlyInvoices } from "./screens/MonthlyInvoices";
import { NewPatient } from "./screens/NewPatient";
import { Patient } from "./screens/Patient";
import { PatientNote } from "./screens/PatientNote";
import { Patients } from "./screens/Patients";
import { PriceList } from "./screens/PriceList";
import { ReadyToInvoice } from "./screens/ReadyToInvoice";
import { Profile } from "./screens/Profile";
import { NoteTemplates } from "./screens/NoteTemplates";
import { PracticeProfile } from "./screens/PracticeProfile";
import { AccountSettings, NoteSuggestionsSettings, Settings } from "./screens/Settings";
import {
  FormSkeleton,
  HomeSkeleton,
  InvoicesSkeleton,
  PatientSkeleton,
  PatientsSkeleton,
} from "./screens/Skeletons";

/** A screen that reads the practice: it waits behind a skeleton in its own shape. */
function gated(screen: ReactNode, skeleton: (showBlocks: boolean) => ReactNode): ReactNode {
  return <PracticeGate skeleton={skeleton}>{screen}</PracticeGate>;
}

/** Every desktop screen. Each one is reached from Home and left with the back arrow. */
export const routes: RouteObject[] = [
  { path: "/", element: gated(<Home />, (showBlocks) => <HomeSkeleton showBlocks={showBlocks} />) },
  {
    path: "/patients",
    element: gated(<Patients />, (showBlocks) => <PatientsSkeleton showBlocks={showBlocks} />),
  },
  {
    path: "/patients/new",
    element: gated(<NewPatient />, (showBlocks) => (
      <FormSkeleton title="New patient" showBlocks={showBlocks} />
    )),
  },
  {
    path: "/patients/:patientId",
    element: gated(<Patient />, (showBlocks) => <PatientSkeleton showBlocks={showBlocks} />),
  },
  {
    path: "/patients/:patientId/note",
    element: gated(<PatientNote />, (showBlocks) => (
      <FormSkeleton title="Note" wide showBlocks={showBlocks} />
    )),
  },
  {
    path: "/ready-to-invoice",
    element: gated(<ReadyToInvoice />, (showBlocks) => (
      <FormSkeleton title="Ready to invoice" showBlocks={showBlocks} />
    )),
  },
  {
    path: "/invoices",
    element: gated(<Invoices />, (showBlocks) => <InvoicesSkeleton showBlocks={showBlocks} />),
  },
  {
    path: "/invoices/monthly",
    element: gated(<MonthlyInvoices />, (showBlocks) => (
      <FormSkeleton title="Monthly invoices" wide showBlocks={showBlocks} />
    )),
  },
  {
    path: "/invoices/:invoiceId",
    element: gated(<Invoice />, (showBlocks) => (
      <FormSkeleton title="Invoice" wide showBlocks={showBlocks} />
    )),
  },
  // Settings opens on Practice profile; each page has the settings nav beside it.
  { path: "/settings", element: <Settings /> },
  {
    path: "/settings/practice",
    element: gated(<PracticeProfile />, (showBlocks) => (
      <FormSkeleton title="Practice profile" showBlocks={showBlocks} />
    )),
  },
  {
    path: "/settings/profile",
    element: gated(<Profile />, (showBlocks) => (
      <FormSkeleton title="Your profile" showBlocks={showBlocks} />
    )),
  },
  {
    path: "/settings/price-list",
    element: gated(<PriceList />, (showBlocks) => (
      <FormSkeleton title="Price list and tax" showBlocks={showBlocks} />
    )),
  },
  {
    path: "/settings/invoice-numbers",
    element: gated(<PriceList section="numbers" />, (showBlocks) => (
      <FormSkeleton title="Price list and tax" showBlocks={showBlocks} />
    )),
  },
  {
    path: "/settings/note-templates",
    element: gated(<NoteTemplates />, (showBlocks) => (
      <FormSkeleton title="Note templates" wide showBlocks={showBlocks} />
    )),
  },
  {
    path: "/settings/note-suggestions",
    element: gated(<NoteSuggestionsSettings />, (showBlocks) => (
      <FormSkeleton title="Note suggestions" showBlocks={showBlocks} />
    )),
  },
  {
    path: "/settings/account",
    element: gated(<AccountSettings />, (showBlocks) => (
      <FormSkeleton title="Appearance and account" showBlocks={showBlocks} />
    )),
  },
  {
    path: "/settings/invoice-style",
    element: gated(<InvoiceStyle />, (showBlocks) => (
      <FormSkeleton title="Invoice style" wide showBlocks={showBlocks} />
    )),
  },
  {
    path: "/settings/funding-types",
    element: gated(<FundingTypes />, (showBlocks) => (
      <FormSkeleton title="Funding types" showBlocks={showBlocks} />
    )),
  },
  {
    path: "/settings/funding-types/new",
    element: gated(<FundingTypeEditor />, (showBlocks) => (
      <FormSkeleton title="Funding type" wide showBlocks={showBlocks} />
    )),
  },
  {
    path: "/settings/funding-types/:typeId",
    element: gated(<FundingTypeEditor />, (showBlocks) => (
      <FormSkeleton title="Funding type" wide showBlocks={showBlocks} />
    )),
  },
  // Anything unknown goes Home rather than showing a blank window.
  { path: "*", element: <Navigate to="/" replace /> },
];

/**
 * In-memory history: a Tauri window has no address bar. `initialEntries` lets tests
 * start on any screen.
 */
export function createAppRouter(initialEntries: string[] = ["/"]) {
  return createMemoryRouter(routes, { initialEntries });
}

/** The app's in-memory router, also used to keep Clerk redirects inside the webview. */
export const appRouter = createAppRouter();
