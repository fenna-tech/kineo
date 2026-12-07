import { formatNoteTitle, isNoteLocked, type Visit } from "@kineo/shared";
import { statusTagFor } from "@kineo/tokens";
import { BottomSheet } from "heroui-native";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { Text } from "@/components/text";
import { useThemeColors, useThemeStatusTags } from "@/theme/theme-colors";
import type { VisitStatus } from "@/utils/visits";

/** What can be done with a visit from its sheet. */
export type VisitAction = "edit" | "date" | "delete" | "invoice";

function Icon({ action, color }: { action: VisitAction; color: string }) {
  const stroke = {
    stroke: color,
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  } as const;
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      {action === "edit" ? <Path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" {...stroke} /> : null}
      {action === "date" ? (
        <>
          <Rect x={4} y={5} width={16} height={15} rx={2} {...stroke} />
          <Path d="M4 10h16M9 3v4M15 3v4" {...stroke} />
        </>
      ) : null}
      {action === "delete" ? (
        <Path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v6M14 11v6" {...stroke} />
      ) : null}
      {action === "invoice" ? (
        <Path d="M7 3h7l4 4v14H7V3zM14 3v4h4M10 12h5M10 16h5" {...stroke} />
      ) : null}
    </Svg>
  );
}

/**
 * The sheet a visit opens: its date and status, then Edit note, Change date and
 * Delete visit. A visit on an invoice can't be re-dated or deleted, so it offers
 * Open invoice instead; a note on a paid invoice can only be viewed.
 * Keep it mounted (HeroUI's sheet only slides up when isOpen changes to true), and
 * keep `visit` after closing so the sheet keeps its content as it slides away.
 */
export function VisitActionsSheet({
  visit,
  status,
  isOpen,
  today,
  noteWord,
  onAction,
  onClose,
}: {
  visit: Visit | null;
  status: VisitStatus | null;
  isOpen: boolean;
  /** The practitioner's today, YYYY-MM-DD. */
  today: string;
  /** What the practice calls a note: "note", "care note" or "shift note". */
  noteWord: string;
  onAction: (action: VisitAction) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <BottomSheet.Portal>
        <BottomSheet.Overlay />
        <BottomSheet.Content>
          {visit && status ? (
            <VisitActions
              visit={visit}
              status={status}
              today={today}
              noteWord={noteWord}
              onAction={(action) => {
                onClose();
                onAction(action);
              }}
            />
          ) : null}
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}

function VisitActions({
  visit,
  status,
  today,
  noteWord,
  onAction,
}: {
  visit: Visit;
  status: VisitStatus;
  today: string;
  noteWord: string;
  onAction: (action: VisitAction) => void;
}) {
  const colors = useThemeColors();
  const tags = useThemeStatusTags();
  const locked = isNoteLocked(status === "uninvoiced" ? null : status);
  const onInvoice = visit.invoiceId !== null;
  const title = formatNoteTitle(visit.visitDate, today);
  const rows: { action: VisitAction; label: string; danger?: boolean }[] = [
    { action: "edit", label: locked ? `View ${noteWord}` : `Edit ${noteWord}` },
    ...(onInvoice
      ? [{ action: "invoice" as const, label: "Open invoice" }]
      : [
          { action: "date" as const, label: "Change date" },
          { action: "delete" as const, label: "Delete visit", danger: true },
        ]),
  ];

  return (
    <View className="gap-4 pb-6">
      <View className="gap-1">
        <BottomSheet.Title>{title}</BottomSheet.Title>
        <Text className="text-[13px] text-muted">
          {tags[statusTagFor(status)].label}
          {locked ? ` · ${noteWord} locked` : ""}
        </Text>
      </View>
      <View
        accessibilityLabel="Visit actions"
        className="overflow-hidden rounded-lg border border-border bg-surface"
      >
        {rows.map((row, index): ReactNode => {
          const color = row.danger ? colors.error : colors.text;
          return (
            <Pressable
              key={row.action}
              accessibilityRole="button"
              onPress={() => onAction(row.action)}
              className={`min-h-12 flex-row items-center gap-3 px-4 active:opacity-70 ${
                index > 0 ? "border-t border-separator" : ""
              }`}
            >
              <Icon action={row.action} color={color} />
              <Text className={`text-[15px] ${row.danger ? "text-danger" : "text-foreground"}`}>
                {row.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
