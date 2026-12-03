import { TrashBin } from "@gravity-ui/icons";
import { Button, Dropdown } from "@heroui/react";
import {
  addItemToDraft,
  formatCad,
  removeDraftItem,
  setDraftQuantity,
  type PriceItem,
  type VisitItemDraft,
} from "@kineo/shared";
import { Link } from "react-router";

/**
 * The items on a visit, chosen from the price list: "Items for this visit" with
 * "Add item" at the right, and a filled row each with a quantity stepper, amount and
 * remove. Used by the note editor.
 */
export function VisitItemsField({
  items,
  onChange,
  priceItems,
}: {
  items: readonly VisitItemDraft[];
  onChange: (items: VisitItemDraft[]) => void;
  priceItems: readonly Pick<PriceItem, "id" | "name" | "unitPriceCents">[];
}) {
  return (
    <div role="group" aria-labelledby="visit-items-label" className="flex flex-col gap-2">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <span id="visit-items-label" className="text-sm font-medium">
          Items for this visit
        </span>
        {priceItems.length === 0 ? null : (
          <Dropdown>
            <Button variant="ghost" className="-mr-3 h-11 text-accent">
              Add item
            </Button>
            <Dropdown.Popover placement="bottom end" className="min-w-80">
              <Dropdown.Menu
                aria-label="Price list"
                onAction={(key) => {
                  const chosen = priceItems.find((candidate) => candidate.id === key);
                  if (chosen) onChange(addItemToDraft(items, chosen));
                }}
              >
                {priceItems.map((item) => (
                  <Dropdown.Item
                    key={item.id}
                    id={item.id}
                    textValue={`${item.name} · ${formatCad(item.unitPriceCents)}`}
                    className="min-h-11"
                  >
                    {`${item.name} · ${formatCad(item.unitPriceCents)}`}
                  </Dropdown.Item>
                ))}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        )}
      </div>
      {items.length > 0 ? (
        <ul aria-label="Chosen items" className="flex flex-col gap-2">
          {items.map((item, index) => (
            <li
              key={item.priceItemId ?? `${item.name}-${index}`}
              className="flex min-h-12 items-center gap-3 rounded-xl bg-(--subtle) px-3"
            >
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{item.name}</span>
              <span className="w-20 text-right text-sm tabular-nums">
                {formatCad(item.unitPriceCents)}
              </span>
              <div className="flex items-center rounded-lg border border-border bg-surface">
                <Button
                  isIconOnly
                  variant="ghost"
                  className="size-11 min-w-11"
                  aria-label={`Fewer ${item.name}`}
                  isDisabled={item.quantity <= 1}
                  onPress={() => onChange(setDraftQuantity(items, index, item.quantity - 1))}
                >
                  <span aria-hidden>−</span>
                </Button>
                <span
                  className="w-6 text-center tabular-nums"
                  aria-label={`Quantity ${item.quantity}`}
                >
                  {item.quantity}
                </span>
                <Button
                  isIconOnly
                  variant="ghost"
                  className="size-11 min-w-11"
                  aria-label={`More ${item.name}`}
                  onPress={() => onChange(setDraftQuantity(items, index, item.quantity + 1))}
                >
                  <span aria-hidden>+</span>
                </Button>
              </div>
              <Button
                isIconOnly
                variant="ghost"
                className="size-11 min-w-11"
                aria-label={`Remove ${item.name}`}
                onPress={() => onChange(removeDraftItem(items, index))}
              >
                <TrashBin width={18} height={18} aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {priceItems.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          Add items to your price list to bill them with a note.
          <Link
            to="/settings/price-list"
            className="inline-flex min-h-11 items-center text-accent underline"
          >
            Price list
          </Link>
        </p>
      ) : null}
    </div>
  );
}
