import {
  addItemToDraft,
  formatCad,
  removeDraftItem,
  setDraftQuantity,
  type PriceItem,
  type VisitItem,
  type VisitItemDraft,
} from "@kineo/shared";
import { router } from "expo-router";
import { BottomSheet, Button } from "heroui-native";
import { useState } from "react";
import { Keyboard, Pressable, View } from "react-native";
import { Text } from "@/components/text";
import { usePracticeData } from "@/data/practice-data";

/** A saved visit's items as drafts, in position order. */
export function draftsFromItems(items: readonly VisitItem[]): VisitItemDraft[] {
  return items
    .toSorted((a, b) => a.position - b.position)
    .map((item) => ({
      priceItemId: item.priceItemId,
      name: item.name,
      unitPriceCents: item.unitPriceCents,
      quantity: item.quantity,
    }));
}

/** The price list as tappable rows ("Name", "$price"); tapping one calls `onPick`. */
function PriceItemList({
  priceItems,
  onPick,
}: {
  priceItems: readonly PriceItem[];
  onPick: (item: PriceItem) => void;
}) {
  if (priceItems.length === 0) {
    return <Text className="text-sm text-muted">Your price list is empty.</Text>;
  }
  return (
    <View accessibilityLabel="Your price list">
      {priceItems.map((item, index) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={`Add ${item.name}, ${formatCad(item.unitPriceCents)}`}
          onPress={() => onPick(item)}
          className={`min-h-13 flex-row items-center justify-between gap-3 active:opacity-70 ${index > 0 ? "border-t border-separator" : ""}`}
        >
          <Text className="shrink text-foreground">{item.name}</Text>
          <Text className="text-muted tabular-nums">{formatCad(item.unitPriceCents)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * A stable key per row from its values: the price item's id, or name and price for
 * one whose price item was deleted, plus how many identical rows came before it.
 */
function itemKeys(items: readonly VisitItemDraft[]): string[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const base = item.priceItemId ?? `${item.name}|${item.unitPriceCents}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return `${base}#${count}`;
  });
}

/**
 * Closes the keyboard, then runs `then` once it has gone. A sheet opened while the
 * keyboard is still sliding down sits where the keyboard was and stays there, so
 * the price list ends up under it. The timer covers a hide event that never comes.
 */
function afterKeyboardCloses(then: () => void) {
  if (!Keyboard.isVisible()) {
    then();
    return;
  }
  const done = () => {
    subscription.remove();
    clearTimeout(timer);
    then();
  };
  const subscription = Keyboard.addListener("keyboardDidHide", done);
  const timer = setTimeout(done, 600);
  Keyboard.dismiss();
}

/**
 * The chosen items as rows (name, price, a stepper and Remove) and "+ Add item".
 * With an empty price list it points to the price list screen instead.
 */
function ItemRows({
  items,
  onChange,
  onAdd,
  priceListEmpty,
  disabled = false,
}: {
  items: readonly VisitItemDraft[];
  onChange: (items: VisitItemDraft[]) => void;
  onAdd: () => void;
  /** Read by the caller: a sheet's content renders outside the data provider. */
  priceListEmpty: boolean;
  disabled?: boolean;
}) {
  const keys = itemKeys(items);
  return (
    <View accessibilityLabel="Items" className="gap-1">
      {items.map((item, index) => (
        <View
          key={keys[index]}
          accessibilityLabel={item.name}
          className="min-h-11 flex-row items-center justify-between gap-2"
        >
          <View className="shrink gap-0.5">
            <Text className="text-foreground">{item.name}</Text>
            <Text className="text-sm text-muted tabular-nums">
              {formatCad(item.unitPriceCents)}
            </Text>
          </View>
          <View className="flex-row items-center">
            <Button
              variant="ghost"
              className="min-h-11 min-w-11"
              accessibilityLabel={`Fewer ${item.name}`}
              isDisabled={disabled || item.quantity <= 1}
              onPress={() => onChange(setDraftQuantity(items, index, item.quantity - 1))}
            >
              −
            </Button>
            <Text
              accessibilityLabel={`Quantity ${item.quantity}`}
              className="min-w-6 text-center text-foreground tabular-nums"
            >
              {item.quantity}
            </Text>
            <Button
              variant="ghost"
              className="min-h-11 min-w-11"
              accessibilityLabel={`More ${item.name}`}
              isDisabled={disabled}
              onPress={() => onChange(setDraftQuantity(items, index, item.quantity + 1))}
            >
              +
            </Button>
            <Button
              variant="ghost"
              className="min-h-11"
              accessibilityLabel={`Remove ${item.name}`}
              isDisabled={disabled}
              onPress={() => onChange(removeDraftItem(items, index))}
            >
              Remove
            </Button>
          </View>
        </View>
      ))}
      {priceListEmpty ? (
        <View className="gap-1">
          <Text className="text-sm text-muted">
            Add items to your price list to bill them with a note.
          </Text>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.navigate("/price-list")}
            className="min-h-11 justify-center self-start active:opacity-70"
          >
            <Text className="font-medium text-link">Open your price list</Text>
          </Pressable>
        </View>
      ) : (
        <Button
          variant="ghost"
          className="-ml-4 min-h-11 self-start"
          isDisabled={disabled}
          onPress={() => afterKeyboardCloses(onAdd)}
        >
          <Button.Label className="text-link">+ Add item</Button.Label>
        </Button>
      )}
    </View>
  );
}

/**
 * The Items area under the note box: chosen items and "+ Add item", which opens a
 * sheet with the price list. Tapping a price item adds it (or raises its quantity)
 * and closes the sheet.
 */
export function VisitItemsPicker({
  items,
  onChange,
  disabled = false,
}: {
  items: readonly VisitItemDraft[];
  onChange: (items: VisitItemDraft[]) => void;
  disabled?: boolean;
}) {
  const { priceItems } = usePracticeData();
  const [picking, setPicking] = useState(false);
  return (
    <>
      <ItemRows
        items={items}
        onChange={onChange}
        onAdd={() => setPicking(true)}
        priceListEmpty={priceItems.length === 0}
        disabled={disabled}
      />
      <BottomSheet isOpen={picking} onOpenChange={setPicking}>
        <BottomSheet.Portal>
          <BottomSheet.Overlay />
          <BottomSheet.Content>
            <View className="gap-3 pb-6">
              <BottomSheet.Title>Add item</BottomSheet.Title>
              <PriceItemList
                priceItems={priceItems}
                onPick={(item) => {
                  onChange(addItemToDraft(items, item));
                  setPicking(false);
                }}
              />
            </View>
          </BottomSheet.Content>
        </BottomSheet.Portal>
      </BottomSheet>
    </>
  );
}
