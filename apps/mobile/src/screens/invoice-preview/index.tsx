import {
  invoiceFontFaceCss,
  renderInvoiceHtml,
  type InvoiceTemplateInput,
} from "@kineo/invoice-template";
import { invoiceNumberLabel, resolvedBillTo, sendProblems } from "@kineo/shared";
import { router } from "expo-router";
import { BottomSheet, Button } from "heroui-native";
import { useToast } from "@/components/toast";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { PendingButton } from "@/components/pending-button";
import { Screen } from "@/components/screen";
import { Text } from "@/components/text";
import { INVOICE_FONT_SOURCES } from "@/invoice/fonts.generated";
import { useLogo } from "@/invoice/logo-context";
import { FormSkeleton } from "@/components/skeletons";
import {
  PracticeGate,
  useInvoicePending,
  usePracticeData,
  usePracticeWriter,
} from "@/data/practice-data";
import { pdfFileName, previewHtml } from "@/utils/invoice-preview";
import { sharePdf, ShareUnavailableError } from "@/utils/share-pdf";
import { useThemeColors } from "@/theme/theme-colors";
import { userMessage } from "@/utils/user-message";

/** The invoice fonts, embedded so the PDF matches desktop's (see scripts/invoice-fonts.mts). */
const FONT_FACE_CSS = invoiceFontFaceCss(INVOICE_FONT_SOURCES);

/** Your profile, in the Settings tab, where an empty field shown on invoices is filled in. */
function openProfile(): void {
  router.navigate("/profile");
}

/**
 * Invoice preview: exactly what the patient receives, and the place to send it.
 * Anything stopping a draft from going out shows above it in one alert (with a link
 * to Your profile when a field there is missing). Share PDF is the one primary
 * action; Mark as sent records that it went out.
 */
function InvoicePreviewScreen({ invoiceId }: { invoiceId: string }) {
  const writer = usePracticeWriter();
  const { invoices, patients, visits, lineItems, profile, settings, invoiceStyle } =
    usePracticeData();
  const { toast } = useToast();
  const colors = useThemeColors();
  // Until it reaches the server, its number may still change (another device used it).
  const pending = useInvoicePending(invoiceId);
  // What is being done, so only that button shows it: sending or preparing the PDF.
  const [busy, setBusy] = useState<"send" | "share" | null>(null);
  // Sending can't be undone, so a sheet asks first (as desktop does).
  const [confirmingSend, setConfirmingSend] = useState(false);
  const logo = useLogo(invoiceStyle.logoPath);
  const logoSrc = logo.status === "ready" ? logo.src : null;
  const footerLogo = useLogo(invoiceStyle.footerLogoPath);
  const footerLogoSrc = footerLogo.status === "ready" ? footerLogo.src : null;

  const invoice = invoices.find((candidate) => candidate.id === invoiceId);

  const templateInput = useMemo<InvoiceTemplateInput | null>(() => {
    if (!invoice) return null;
    return {
      invoice,
      lines: lineItems.filter((line) => line.invoiceId === invoice.id),
      patient: patients.find((candidate) => candidate.id === invoice.patientId) ?? null,
      visits: visits.filter((visit) => visit.invoiceId === invoice.id),
      profile,
      settings,
      style: invoiceStyle,
      logoSrc,
      footerLogoSrc,
      fontFaceCss: FONT_FACE_CSS,
    };
  }, [
    invoice,
    lineItems,
    patients,
    visits,
    profile,
    settings,
    invoiceStyle,
    logoSrc,
    footerLogoSrc,
  ]);

  const html = useMemo(() => {
    if (!templateInput) return "";
    return renderInvoiceHtml(templateInput);
  }, [templateInput]);

  if (!invoice) {
    return (
      <Screen back title="Invoice not found">
        <Text className="text-muted">
          This invoice isn't on this phone any more. Go back and pick one from Invoices.
        </Text>
      </Screen>
    );
  }

  const number = invoiceNumberLabel(invoice, settings.invoiceNumberFormat);
  const invoiceLines = lineItems.filter((line) => line.invoiceId === invoice.id);
  const problems = sendProblems({
    invoice,
    lineCount: invoiceLines.length,
    profile,
    pending,
    billing: {
      billTo: resolvedBillTo(
        invoice,
        patients.find((candidate) => candidate.id === invoice.patientId) ?? null,
      ),
      lines: invoiceLines,
      visitDates: visits.filter((visit) => visit.invoiceId === invoice.id).map((v) => v.visitDate),
    },
  });
  const blocked = problems.length > 0;

  async function send() {
    if (!invoice) return;
    setBusy("send");
    try {
      await writer.sendInvoice(invoice.id);
      setConfirmingSend(false);
      toast.show("Invoice sent");
      // Back to the editor, which now shows it as sent.
      if (router.canGoBack()) router.back();
    } catch (caught) {
      // A rule's own message is safe to show; anything else may hold patient details.
      toast.show({
        variant: "danger",
        label: userMessage(caught) ?? "The invoice couldn't be marked as sent. Try again.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function share() {
    if (!templateInput) return;
    setBusy("share");
    try {
      const pdfHtml = renderInvoiceHtml({ ...templateInput, forPdf: true });
      await sharePdf(pdfHtml, pdfFileName(number));
    } catch (caught) {
      toast.show({
        variant: "danger",
        label:
          caught instanceof ShareUnavailableError
            ? caught.message
            : "The PDF couldn't be made. Try again.",
      });
    } finally {
      setBusy(null);
    }
  }

  const footer = (
    <View className="gap-1">
      <PendingButton
        pending={busy === "share"}
        pendingLabel="Preparing PDF…"
        label="Share PDF"
        className="min-h-12 w-full"
        // A PDF goes to the patient: not while the draft can't be sent, nor before
        // the logo is on the page.
        isDisabled={
          blocked || logo.status === "loading" || footerLogo.status === "loading" || busy !== null
        }
        onPress={() => void share()}
      />
      {invoice.status === "draft" ? (
        <Button
          variant="ghost"
          className="min-h-11 w-full"
          isDisabled={blocked || busy !== null}
          onPress={() => setConfirmingSend(true)}
        >
          Mark as sent
        </Button>
      ) : null}
    </View>
  );

  return (
    <Screen back title="Preview" eyebrow={`Invoice ${number}`} footer={footer}>
      {blocked ? (
        <View accessibilityRole="alert" className="gap-2 rounded-xl bg-danger-soft px-4 py-3">
          {problems.map((problem) => (
            <View key={problem.message} className="gap-1">
              <Text className="text-sm text-danger">{problem.message}</Text>
              {problem.inProfile ? (
                <Text className="text-sm text-danger">Come back here once it's saved.</Text>
              ) : null}
              {problem.inProfile ? (
                <Button variant="ghost" className="-ml-3 min-h-11 self-start" onPress={openProfile}>
                  <Button.Label className="font-semibold text-danger">
                    Open Your profile
                  </Button.Label>
                </Button>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
      {invoice.status === "draft" ? null : (
        <Text className="-mt-4 text-sm text-muted">
          {invoice.status === "paid"
            ? "This invoice has been paid."
            : invoice.status === "cancelled"
              ? "This invoice has been cancelled."
              : "This invoice has been sent."}
        </Text>
      )}

      {logo.status === "failed" ? (
        <Text className="text-muted">
          {logo.message} Until then, invoices show your name without it.
        </Text>
      ) : null}
      {footerLogo.status === "failed" ? (
        <Text className="text-muted">
          {footerLogo.message} Until then, invoices show without your footer logo.
        </Text>
      ) : null}

      {/* A letter page on a grey desk, scaled to the screen's width. No scripts: it's only shown. */}
      <View className="-mx-4 px-3 py-3" style={{ backgroundColor: colors.muted }}>
        <View
          accessibilityLabel={`Invoice ${number} as the patient sees it`}
          className="aspect-[17/22] w-full overflow-hidden rounded-sm bg-white"
        >
          <WebView
            originWhitelist={["*"]}
            source={{ html: previewHtml(html) }}
            javaScriptEnabled={false}
            scrollEnabled={false}
            style={{ flex: 1, backgroundColor: "transparent" }}
          />
        </View>
      </View>
      {invoice.status === "draft" ? (
        <BottomSheet
          isOpen={confirmingSend}
          onOpenChange={(open) => {
            if (busy !== "send") setConfirmingSend(open);
          }}
        >
          <BottomSheet.Portal>
            <BottomSheet.Overlay />
            <BottomSheet.Content>
              <View className="gap-4 pb-6">
                <View className="gap-1">
                  <BottomSheet.Title>{`Send ${number}?`}</BottomSheet.Title>
                  <BottomSheet.Description>
                    Share the PDF first if you haven't yet. Once it's marked as sent, it can't be
                    changed.
                  </BottomSheet.Description>
                </View>
                <PendingButton
                  pending={busy === "send"}
                  pendingLabel="Sending…"
                  label="Mark as sent"
                  className="min-h-12 w-full"
                  onPress={() => void send()}
                />
                <Button
                  variant="ghost"
                  className="min-h-11 w-full"
                  isDisabled={busy === "send"}
                  onPress={() => setConfirmingSend(false)}
                >
                  Not yet
                </Button>
              </View>
            </BottomSheet.Content>
          </BottomSheet.Portal>
        </BottomSheet>
      ) : null}
    </Screen>
  );
}

/** InvoicePreview, behind a skeleton in its shape until the practice has been read. */
export function InvoicePreview({ invoiceId }: { invoiceId: string }) {
  return (
    <PracticeGate
      skeleton={(showBlocks) => <FormSkeleton title="Preview" showBlocks={showBlocks} />}
    >
      <InvoicePreviewScreen invoiceId={invoiceId} />
    </PracticeGate>
  );
}
