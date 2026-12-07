import {
  countLabel,
  formatCad,
  INVOICE_GROUP_SHORT_LABELS,
  initialInvoiceGroup,
  invoiceGroupPill,
  invoiceGroups,
  type InvoiceGroupKey,
} from "@kineo/shared";
import { statusTagFor, statusTags } from "@kineo/tokens";
import { router } from "expo-router";
import { Card } from "heroui-native";
import { useMemo } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { StatusTag } from "@/components/status-tag";
import { openInvoice } from "@/components/open-invoice";
import { Screen } from "@/components/screen";
import { EmptyState } from "@/components/states";
import { Text } from "@/components/text";
import { ListSkeleton } from "@/components/skeletons";
import { PracticeGate, usePendingInvoiceIds, usePracticeData } from "@/data/practice-data";
import { invoiceRows } from "@/utils/invoice-list";

/** What an empty group says. */
const EMPTY: Record<InvoiceGroupKey, { title: string; body: string }> = {
  notSent: { title: "Nothing to send", body: "Invoices you haven't sent yet show up here." },
  waiting: {
    title: "You're all caught up",
    body: "Sent invoices waiting on payment show up here.",
  },
  paid: { title: "No paid invoices yet", body: "Invoices you mark paid show up here." },
  cancelled: {
    title: "No cancelled invoices",
    body: "Invoices you cancel stay here as a record.",
  },
};

/**
 * Invoices in four groups, picked with pills: Not sent yet, Waiting on payment, Paid
 * and Cancelled, each with its count, newest first. The group shown is kept in the route
 * (`group`), so Home's Waiting on payment card can open that one.
 */
function InvoicesScreen({ group }: { group?: InvoiceGroupKey | undefined }) {
  const practice = usePracticeData();
  const pending = usePendingInvoiceIds();
  const groups = useMemo(() => invoiceGroups(practice.invoices), [practice.invoices]);
  const rows = useMemo(
    () => new Map(invoiceRows(practice, pending).map((row) => [row.id, row])),
    [practice, pending],
  );

  if (practice.invoices.length === 0) {
    return (
      <Screen title="Invoices">
        <EmptyState
          card
          icon="invoice"
          title="No invoices yet"
          body="Invoice a patient's visits and they'll show up here."
        />
      </Screen>
    );
  }

  const shownKey = initialInvoiceGroup(groups, group);
  const shown = groups.find((candidate) => candidate.key === shownKey);
  const shownRows = (shown?.invoices ?? []).flatMap((invoice) => rows.get(invoice.id) ?? []);

  const shownCents = shownRows.reduce((sum, row) => sum + row.totalCents, 0);

  return (
    <Screen title="Invoices">
      <View className="-mt-4 gap-2">
        {/* One line of pills that scrolls sideways when the text is large. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityRole="tablist"
          accessibilityLabel="Invoice groups"
          className="-mx-4"
          contentContainerClassName="gap-1.5 px-4"
        >
          {groups.map((candidate) => {
            const pill = invoiceGroupPill(candidate);
            const selected = candidate.key === shownKey;
            return (
              // A 44-tall target around the 32-tall pill.
              <Pressable
                key={candidate.key}
                accessibilityRole="tab"
                accessibilityLabel={pill.accessibilityLabel}
                accessibilityState={{ selected }}
                onPress={() => router.setParams({ group: candidate.key })}
                className="min-h-11 justify-center active:opacity-70"
              >
                <View
                  className={`min-h-8 flex-row items-center gap-1 rounded-full px-2.5 ${
                    // Teal tint, like every other selected state (and legible in dark mode).
                    selected
                      ? "border border-accent bg-accent-soft"
                      : "border border-border bg-surface"
                  }`}
                >
                  <Text
                    className={`text-[13px] font-medium ${selected ? "text-accent-soft-foreground" : "text-foreground"}`}
                  >
                    {INVOICE_GROUP_SHORT_LABELS[candidate.key]}
                  </Text>
                  <Text
                    className={`text-[13px] font-medium tabular-nums ${selected ? "text-accent-soft-foreground" : "text-muted"}`}
                  >
                    {candidate.invoices.length}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        {shownRows.length === 0 ? (
          <EmptyState
            card
            done={shownKey === "waiting"}
            icon={shownKey === "waiting" ? "check" : "invoice"}
            title={EMPTY[shownKey].title}
            body={EMPTY[shownKey].body}
          />
        ) : (
          <>
            <Card accessibilityLabel={`Invoices: ${shown?.label ?? ""}`} className="p-0">
              {shownRows.map((row, index) => (
                <Pressable
                  key={row.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${row.number}, ${row.patientName}, ${row.total}, ${statusTags[statusTagFor(row.status)].label}`}
                  onPress={() => openInvoice(row.id)}
                  className={`gap-1.5 px-4 py-3 active:opacity-70 ${index > 0 ? "border-t border-separator" : ""}`}
                >
                  <View className="flex-row items-start justify-between gap-3">
                    <Text className="shrink font-medium text-foreground">{row.patientName}</Text>
                    <Text className="font-medium text-foreground tabular-nums">{row.total}</Text>
                  </View>
                  <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <Text className="text-xs text-muted tabular-nums">{row.number}</Text>
                    <StatusTag status={row.status} />
                  </View>
                </Pressable>
              ))}
            </Card>
            <View
              accessible
              accessibilityLabel={`${countLabel(shownRows.length, "invoice")}, ${formatCad(shownCents)} in all`}
              className="flex-row items-center justify-between gap-3"
            >
              <Text className="text-xs text-muted">{countLabel(shownRows.length, "invoice")}</Text>
              <Text className="font-medium text-muted tabular-nums">{formatCad(shownCents)}</Text>
            </View>
          </>
        )}
      </View>
    </Screen>
  );
}

/** Invoices, behind a skeleton in its shape until the practice has been read. */
export function Invoices({ group }: { group?: InvoiceGroupKey | undefined }) {
  return (
    <PracticeGate
      skeleton={(showBlocks) => (
        <ListSkeleton title="Invoices" label="Loading invoices" showBlocks={showBlocks} />
      )}
    >
      <InvoicesScreen group={group} />
    </PracticeGate>
  );
}
