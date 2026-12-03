import { CircleExclamation, Plus, TrashBin } from "@gravity-ui/icons";
import {
  Button,
  FieldError,
  Input,
  Label,
  Modal,
  Switch,
  TextArea,
  TextField,
} from "@heroui/react";
import {
  FUNDING_PRESETS,
  fundingEndedOn,
  fundingTypeErrors,
  fundingTypeUsage,
  localDateString,
  formatDayMonth,
  personWords,
  presetDraft,
  resolvedPersonTerm,
  type FundingDetail,
  type FundingTypeDraft,
} from "@kineo/shared";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { PendingButton } from "../components/PendingButton";
import { Screen } from "../components/Screen";
import { notify, notifyError } from "../components/Toasts";
import { userMessage } from "../components/userMessage";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";

const MAX_DETAILS = 20;
const LIST_PATH = "/settings/funding-types";

/** The hint beside a label ("Required", "Optional"), in the placeholder colour. */
function LabelWithHint({ label, hint }: { label: string; hint: string }) {
  return (
    <span className="flex items-baseline">
      <Label>{label}</Label>
      <span className="ml-1.5 text-[13px] text-field-placeholder">{hint}</span>
    </span>
  );
}

/** A problem with a field, in the error colour with an alert icon. */
function Problem({ message }: { message: string | null }) {
  return (
    <FieldError>
      {message === null ? null : (
        <span className="inline-flex items-center gap-1">
          <CircleExclamation width={14} height={14} aria-hidden />
          {message}
        </span>
      )}
    </FieldError>
  );
}

const EMPTY: FundingTypeDraft = { name: "", recipientName: "", recipientAddress: "", details: [] };

/** Where a new type starts: a common type's starting point, or blank for an unknown key. */
function startingDraft(presetKey: string | null): FundingTypeDraft {
  const preset = FUNDING_PRESETS.find((candidate) => candidate.key === presetKey);
  return preset ? presetDraft(preset.key, () => crypto.randomUUID()) : EMPTY;
}

/**
 * Funding type editor: a type's name, recipient and the details that print on the invoice,
 * beside the people using it. A new type from a common type starts filled in;
 * nothing is saved until Save type.
 */
export function FundingTypeEditor() {
  const store = useStore();
  const navigate = useNavigate();
  const { typeId } = useParams();
  const [search] = useSearchParams();
  const { fundingTypes, patientFundings, patients, settings } = usePracticeData();

  const existing = typeId === undefined ? null : fundingTypes.find((type) => type.id === typeId);
  const [draft, setDraft] = useState<FundingTypeDraft>(() =>
    existing
      ? {
          name: existing.name,
          recipientName: existing.recipientName,
          recipientAddress: existing.recipientAddress,
          details: existing.details,
        }
      : startingDraft(search.get("preset")),
  );
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const nameInput = useRef<HTMLInputElement | null>(null);
  const detailInputs = useRef(new Map<string, HTMLInputElement | null>());
  // A detail just added, whose label takes focus once it's on screen.
  const [focusDetail, setFocusDetail] = useState<string | null>(null);

  useEffect(() => {
    if (focusDetail === null) return;
    detailInputs.current.get(focusDetail)?.focus();
    setFocusDetail(null);
  }, [focusDetail]);

  if (typeId !== undefined && !existing) {
    return (
      <Screen back title="Funding type not found">
        <p className="text-muted">
          This funding type isn't on this computer any more. Go back and pick one from the list.
        </p>
      </Screen>
    );
  }

  const errors = fundingTypeErrors(draft);
  const nameError = errors.find((error) => error.field === "name")?.message ?? null;
  const detailError = (id: string) =>
    errors.find((error) => error.field === "detail" && error.detailId === id)?.message ?? null;
  const title = draft.name.trim() === "" ? "New funding type" : draft.name.trim();
  const usage = existing
    ? fundingTypeUsage(existing.id, patientFundings, localDateString(new Date()))
    : 0;

  function updateDetail(id: string, change: Partial<FundingDetail>) {
    setDraft((current) => ({
      ...current,
      details: current.details.map((detail) =>
        detail.id === id ? { ...detail, ...change } : detail,
      ),
    }));
  }

  function addDetail() {
    const id = crypto.randomUUID();
    setDraft((current) => ({
      ...current,
      details: [...current.details, { id, label: "", kind: "text", showOnInvoice: true }],
    }));
    setFocusDetail(id);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const [first] = errors;
    if (first) {
      setShowErrors(true);
      if (first.field === "name") nameInput.current?.focus();
      else detailInputs.current.get(first.detailId)?.focus();
      return;
    }
    setSaving(true);
    try {
      await store.saveFundingType({ ...draft, ...(existing ? { id: existing.id } : {}) });
      void navigate(LIST_PATH, { replace: true });
      notify("Funding type saved");
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      notifyError(message);
      setSaving(false);
    }
  }

  async function remove() {
    if (!existing) return;
    setDeleting(true);
    try {
      await store.deleteFundingType(existing.id);
      setConfirmingDelete(false);
      void navigate(LIST_PATH, { replace: true });
      notify("Funding type deleted");
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      notifyError(message);
      setConfirmingDelete(false);
      setDeleting(false);
    }
  }

  const today = localDateString(new Date());
  const words = personWords(resolvedPersonTerm(settings));
  const unit = (count: number) => (count === 1 ? words.singular : words.plural);
  const usedBy = `Move them to another type before deleting this type.`;
  const firstShown = existing?.details.find((detail) => detail.showOnInvoice);
  const people = existing
    ? patientFundings
        .filter((funding) => funding.fundingTypeId === existing.id)
        .flatMap((funding) => {
          const patient = patients.find((candidate) => candidate.id === funding.patientId);
          if (!patient) return [];
          const endedOn = fundingEndedOn(funding, today);
          const value = firstShown ? (funding.detailValues[firstShown.id] ?? "").trim() : "";
          return [
            {
              id: funding.id,
              name: patient.fullName,
              note:
                endedOn !== null
                  ? `ended ${formatDayMonth(endedOn, today)}`
                  : value === ""
                    ? null
                    : value,
              ended: endedOn !== null,
            },
          ];
        })
        .toSorted((a, b) => Number(a.ended) - Number(b.ended) || a.name.localeCompare(b.name))
    : [];

  return (
    <Screen
      back
      wide
      title={title}
      subtitle={existing ? `Used by ${usage} ${unit(usage)}` : null}
      action={
        <>
          {existing ? (
            <Button
              variant="ghost"
              className="h-9"
              isDisabled={usage > 0}
              {...(usage > 0 ? { "aria-describedby": "delete-hint" } : {})}
              onPress={() => setConfirmingDelete(true)}
            >
              Delete type
            </Button>
          ) : null}
          <PendingButton
            type="submit"
            form="funding-type-form"
            variant="primary"
            className="h-9"
            pending={saving}
            pendingLabel="Saving…"
          >
            Save type
          </PendingButton>
        </>
      }
    >
      <form
        id="funding-type-form"
        noValidate
        onSubmit={(event) => void save(event)}
        className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.65fr)] items-start gap-6"
      >
        <div className="flex min-w-0 flex-col gap-5 rounded-xl border border-border bg-surface p-6">
          <h2 className="text-[15px] font-semibold">Recipient</h2>
          <TextField
            value={draft.name}
            onChange={(name) => setDraft((current) => ({ ...current, name }))}
            isInvalid={showErrors && nameError !== null}
            isRequired
          >
            <Label>Type name</Label>
            <Input
              ref={nameInput}
              className="h-10 w-full text-sm"
              autoComplete="off"
              aria-label="Type name"
            />
            <Problem message={showErrors ? nameError : null} />
          </TextField>
          <TextField
            value={draft.recipientName}
            onChange={(recipientName) => setDraft((current) => ({ ...current, recipientName }))}
          >
            <LabelWithHint label="Recipient name" hint="Required" />
            <Input className="h-10 w-full text-sm" autoComplete="off" aria-label="Recipient name" />
            {draft.recipientName.trim() === "" ? (
              <span className="text-[13px] text-muted">
                Required before you can send an invoice to this funder.
              </span>
            ) : null}
          </TextField>
          <TextField
            value={draft.recipientAddress}
            onChange={(recipientAddress) =>
              setDraft((current) => ({ ...current, recipientAddress }))
            }
          >
            <LabelWithHint label="Recipient address" hint="Required" />
            <TextArea rows={3} className="text-sm" aria-label="Recipient address" />
            <span className="text-[13px] text-muted">
              Shown under Bill to on every invoice for this type.
            </span>
          </TextField>

          <section
            aria-labelledby="details-heading"
            className="flex flex-col gap-3 border-t border-border pt-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="details-heading" className="text-[15px] font-semibold">
                Details for each {words.singular}
              </h2>
              {draft.details.length >= MAX_DETAILS ? null : (
                <Button variant="ghost" className="h-9" onPress={addDetail}>
                  <Plus width={16} height={16} aria-hidden />
                  Add detail
                </Button>
              )}
            </div>
            <p className="text-sm text-muted">
              Details shown on invoices must be filled in before an invoice can be sent.
            </p>
            {draft.details.map((detail, index) => {
              const label =
                detail.label.trim() === "" ? `detail ${index + 1}` : detail.label.trim();
              const problem = detailError(detail.id);
              return (
                <div key={detail.id} className="flex flex-col gap-1">
                  <div className="flex items-center gap-2 rounded-lg bg-(--muted-fill) px-2 py-1.5">
                    <TextField
                      className="min-w-0 flex-1"
                      value={detail.label}
                      onChange={(value) => updateDetail(detail.id, { label: value })}
                      isInvalid={showErrors && problem !== null}
                    >
                      <Label className="sr-only">{`Name of detail ${index + 1}`}</Label>
                      <Input
                        ref={(node: HTMLInputElement | null) => {
                          detailInputs.current.set(detail.id, node);
                        }}
                        className="h-9 text-sm"
                        autoComplete="off"
                        aria-label={`Name of detail ${index + 1}`}
                      />
                    </TextField>
                    <select
                      aria-label={`Kind for ${label}`}
                      value={detail.kind}
                      onChange={(event) =>
                        updateDetail(detail.id, {
                          kind: event.target.value === "date" ? "date" : "text",
                        })
                      }
                      className="h-9 w-22 rounded-lg bg-field-background px-2 text-sm text-muted"
                    >
                      <option value="text">Text</option>
                      <option value="date">Date</option>
                    </select>
                    <Switch
                      isSelected={detail.showOnInvoice}
                      onChange={(showOnInvoice) => updateDetail(detail.id, { showOnInvoice })}
                      aria-label={`Show ${label} on invoice`}
                    >
                      <Switch.Content className="flex flex-row items-center gap-2">
                        <span className="text-[13px] text-muted">On invoice</span>
                        <Switch.Control>
                          <Switch.Thumb />
                        </Switch.Control>
                      </Switch.Content>
                    </Switch>
                    <Button
                      isIconOnly
                      variant="ghost"
                      className="size-9 min-w-9"
                      aria-label={`Remove ${label}`}
                      onPress={() =>
                        setDraft((current) => ({
                          ...current,
                          details: current.details.filter(
                            (candidate) => candidate.id !== detail.id,
                          ),
                        }))
                      }
                    >
                      <TrashBin width={16} height={16} aria-hidden />
                    </Button>
                  </div>
                  {showErrors && problem !== null ? (
                    <p role="alert" className="inline-flex items-center gap-1 text-sm text-danger">
                      <CircleExclamation width={14} height={14} aria-hidden />
                      {problem}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </section>
        </div>

        {existing ? (
          <section
            aria-labelledby="people-heading"
            className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-surface p-6"
          >
            <h2 id="people-heading" className="text-[15px] font-semibold">
              {`${words.Plural} on ${existing.name}`}
            </h2>
            {people.length === 0 ? (
              <p className="text-sm text-muted">{`No ${words.plural} use this type yet.`}</p>
            ) : (
              <ul
                aria-label={`${words.Plural} on ${existing.name}`}
                className="flex flex-col gap-2"
              >
                {people.map((person) => (
                  <li key={person.id} className="text-sm">
                    {person.name}
                    {person.note === null ? null : (
                      <span className="text-muted">{` · ${person.note}`}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {usage > 0 ? (
              <p id="delete-hint" className="text-[13px] text-muted">
                {usedBy}
              </p>
            ) : null}
          </section>
        ) : null}
      </form>

      <Modal.Backdrop isOpen={confirmingDelete} onOpenChange={setConfirmingDelete}>
        <Modal.Container>
          <Modal.Dialog>
            <Modal.Header>
              <Modal.Heading>{`Delete ${existing?.name ?? "this funding type"}?`}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <p className="text-muted">
                Ended fundings of this type are hidden from patients. Invoices already made keep
                their details.
              </p>
            </Modal.Body>
            <Modal.Footer>
              <Button variant="ghost" className="h-11" onPress={() => setConfirmingDelete(false)}>
                Cancel
              </Button>
              <PendingButton
                variant="danger"
                className="h-11"
                pending={deleting}
                pendingLabel="Deleting…"
                onPress={() => void remove()}
              >
                Delete funding type
              </PendingButton>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Screen>
  );
}
