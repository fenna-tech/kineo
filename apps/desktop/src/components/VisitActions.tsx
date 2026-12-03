import { Calendar, Ellipsis, Pencil, TrashBin } from "@gravity-ui/icons";
import { Button, Dropdown } from "@heroui/react";
import { isNoteLocked, type Visit } from "@kineo/shared";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";
import { notify, notifyError } from "./Toasts";
import { userMessage } from "./userMessage";

const ON_INVOICE = "On an invoice";
const PAID = "Paid invoice";

/**
 * The "⋯" menu on a visit row: Edit note, Change date and Delete visit. Edit note is
 * only off once the invoice is paid; Change date and Delete visit are off while the
 * visit is on an invoice. Each disabled item says why. Delete shows a toast with Undo.
 */
export function VisitActions({
  visit,
  onEdit,
  onChangeDate,
}: {
  visit: Visit;
  onEdit: () => void;
  onChangeDate: () => void;
}) {
  const store = useStore();
  const { invoices } = usePracticeData();
  const invoiceStatus =
    visit.invoiceId === null
      ? null
      : (invoices.find((invoice) => invoice.id === visit.invoiceId)?.status ?? null);
  const onInvoice = visit.invoiceId !== null;
  const noteLocked = isNoteLocked(invoiceStatus);

  async function deleteVisit() {
    try {
      const deleted = await store.deleteVisit(visit.id);
      notify("Visit deleted", () => {
        store.restoreVisit(deleted).catch((caught: unknown) => {
          const message = userMessage(caught);
          if (message === null) throw caught;
          notifyError(message);
        });
      });
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      notifyError(message);
    }
  }

  return (
    <Dropdown>
      <Button isIconOnly variant="ghost" className="size-9 min-w-9" aria-label="Visit actions">
        <Ellipsis aria-hidden />
      </Button>
      <Dropdown.Popover placement="bottom end" className="min-w-52">
        <Dropdown.Menu
          aria-label="Visit actions"
          disabledKeys={[...(noteLocked ? ["edit"] : []), ...(onInvoice ? ["date", "delete"] : [])]}
          onAction={(key) => {
            if (key === "edit") onEdit();
            else if (key === "date") onChangeDate();
            else if (key === "delete") void deleteVisit();
          }}
        >
          <Dropdown.Item id="edit" textValue="Edit note" className="min-h-9">
            <Pencil aria-hidden className="size-4" />
            <span>Edit note</span>
            {noteLocked ? <span className="ml-auto text-xs text-muted">{PAID}</span> : null}
          </Dropdown.Item>
          <Dropdown.Item id="date" textValue="Change date" className="min-h-9">
            <Calendar aria-hidden className="size-4" />
            <span>Change date</span>
            {onInvoice ? <span className="ml-auto text-xs text-muted">{ON_INVOICE}</span> : null}
          </Dropdown.Item>
          <Dropdown.Item id="delete" textValue="Delete visit" variant="danger" className="min-h-9">
            <TrashBin aria-hidden className="size-4" />
            <span>Delete visit</span>
            {onInvoice ? <span className="ml-auto text-xs text-muted">{ON_INVOICE}</span> : null}
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
