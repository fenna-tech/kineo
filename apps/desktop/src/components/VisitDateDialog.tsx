import { FileText } from "@gravity-ui/icons";
import { Button, FieldError, Input, Label, Modal, TextField } from "@heroui/react";
import {
  dayInputValue,
  formatNoteTitle,
  localDateString,
  readVisitDateInput,
  type Visit,
} from "@kineo/shared";
import { useState, type FormEvent } from "react";
import { useStore } from "../data/PracticeStoreProvider";
import { PendingButton } from "./PendingButton";
import { notify, notifyError } from "./Toasts";
import { userMessage } from "./userMessage";

/**
 * Change visit date on a visit that isn't on an invoice: "Visit date" (typed like
 * "11 Nov 2026") and a Change date button. Dates can't be in the future. Mount it
 * only while it's open. `inEditor` is set from the note editor, whose title is the date
 * ("Visit on 11 Nov"), so it says what the title becomes; elsewhere the note keeps its name.
 */
export function VisitDateDialog({
  visit,
  inEditor = false,
  onClose,
}: {
  visit: Visit;
  inEditor?: boolean;
  onClose: () => void;
}) {
  const store = useStore();
  const [text, setText] = useState(() => dayInputValue(visit.visitDate));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const today = localDateString(new Date());
  const typed = readVisitDateInput(text, today);
  const noteTitle = formatNoteTitle(typed.ok ? typed.value : visit.visitDate, today);

  async function save(event: FormEvent) {
    event.preventDefault();
    const read = readVisitDateInput(text, localDateString(new Date()));
    if (!read.ok) {
      setError(read.message);
      return;
    }
    setSaving(true);
    try {
      await store.setVisitDate(visit.id, read.value);
      notify("Visit date changed");
      onClose();
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      notifyError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal.Backdrop
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Modal.Container>
        <Modal.Dialog>
          <form onSubmit={(event) => void save(event)} noValidate>
            <Modal.Header>
              <Modal.Heading>Change visit date</Modal.Heading>
              <Modal.CloseTrigger />
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-4">
              <p className="text-sm text-muted">
                Only visits that aren&apos;t on an invoice can change date. Dates can&apos;t be in
                the future.
              </p>
              <TextField
                autoFocus
                value={text}
                onChange={(value) => {
                  setText(value);
                  setError(null);
                }}
                isInvalid={error !== null}
              >
                <Label>Visit date</Label>
                <Input className="h-9" placeholder="e.g. 11 Nov 2026" autoComplete="off" />
                <FieldError>{error}</FieldError>
                {error === null ? (
                  <p className="text-xs text-muted">Typed like 11 Nov 2026</p>
                ) : null}
              </TextField>
              {inEditor ? (
                <p className="flex items-center gap-2 rounded-lg bg-default px-3 py-2 text-sm text-muted">
                  <FileText aria-hidden className="size-4 shrink-0" />
                  <span>{`The note title becomes "${noteTitle}".`}</span>
                </p>
              ) : null}
            </Modal.Body>
            <Modal.Footer>
              <Button variant="ghost" className="h-9" onPress={onClose}>
                Cancel
              </Button>
              <PendingButton
                type="submit"
                variant="primary"
                className="h-9"
                pending={saving}
                pendingLabel="Saving…"
              >
                Change date
              </PendingButton>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
