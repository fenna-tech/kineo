import { CircleExclamation, Plus, TrashBin } from "@gravity-ui/icons";
import { Button, FieldError, Input, Label, TextField } from "@heroui/react";
import {
  MAX_CONTACTS,
  profileDetailsSchema,
  type PatientFieldGroup,
  type ProfileDetails,
  type StayKind,
} from "@kineo/shared";

/** One family or POA contact as the form holds it: every field is text or a flag. */
export interface ProfileContactDraft {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  email: string;
  poa: boolean;
  billTo: boolean;
}

/** The profile details as the form holds them: empty text means "not set". */
export interface ProfileDetailsDraft {
  room: string;
  wing: string;
  admittedOn: string;
  dischargedOn: string;
  stay: StayKind | "";
  careLevel: string;
  dateOfBirth: string;
  fundingSource: string;
  contacts: ProfileContactDraft[];
}

/** Error messages by field: "room", "admittedOn", "contacts" or "contacts.0.name". */
export type ProfileDetailsErrors = Record<string, string>;

export function emptyProfileDetails(): ProfileDetailsDraft {
  return {
    room: "",
    wing: "",
    admittedOn: "",
    dischargedOn: "",
    stay: "",
    careLevel: "",
    dateOfBirth: "",
    fundingSource: "",
    contacts: [],
  };
}

/** A saved patient's profile details, ready to edit. */
export function profileDetailsDraftOf(details: ProfileDetails): ProfileDetailsDraft {
  return {
    room: details.room ?? "",
    wing: details.wing ?? "",
    admittedOn: details.admittedOn ?? "",
    dischargedOn: details.dischargedOn ?? "",
    stay: details.stay ?? "",
    careLevel: details.careLevel ?? "",
    dateOfBirth: details.dateOfBirth ?? "",
    fundingSource: details.fundingSource ?? "",
    contacts: (details.contacts ?? []).map((contact) => ({
      id: contact.id,
      name: contact.name,
      relationship: contact.relationship ?? "",
      phone: contact.phone ?? "",
      email: contact.email ?? "",
      poa: contact.poa ?? false,
      billTo: contact.billTo ?? false,
    })),
  };
}

const FORM_KEYS = [
  "room",
  "wing",
  "admittedOn",
  "dischargedOn",
  "stay",
  "careLevel",
  "dateOfBirth",
  "fundingSource",
  "contacts",
] as const;

/**
 * The details to save: `base` (what's saved now, so the monthly rate the form
 * doesn't show is kept) with the form's fields on top. Blank fields are left out.
 */
export function profileDetailsOf(
  draft: ProfileDetailsDraft,
  base: ProfileDetails = {},
): ProfileDetails {
  const next: Record<string, unknown> = { ...base };
  for (const key of FORM_KEYS) delete next[key];
  const text = {
    room: draft.room,
    wing: draft.wing,
    admittedOn: draft.admittedOn,
    dischargedOn: draft.dischargedOn,
    stay: draft.stay,
    careLevel: draft.careLevel,
    dateOfBirth: draft.dateOfBirth,
    fundingSource: draft.fundingSource,
  };
  for (const [key, value] of Object.entries(text)) {
    if (value.trim() !== "") next[key] = value.trim();
  }
  if (draft.contacts.length > 0) {
    next["contacts"] = draft.contacts.map((contact) => {
      const out: Record<string, unknown> = { id: contact.id, name: contact.name };
      if (contact.relationship.trim() !== "") out["relationship"] = contact.relationship;
      if (contact.phone.trim() !== "") out["phone"] = contact.phone;
      if (contact.email.trim() !== "") out["email"] = contact.email;
      if (contact.poa) out["poa"] = true;
      if (contact.billTo) out["billTo"] = true;
      return out;
    });
  }
  return next;
}

/** Problems with the details, by field, using the shared schema's messages. */
export function profileDetailsErrors(details: ProfileDetails): ProfileDetailsErrors {
  const result = profileDetailsSchema.safeParse(details);
  const errors: ProfileDetailsErrors = {};
  if (result.success) return errors;
  for (const issue of result.error.issues) {
    const key = issue.path.join(".");
    if (errors[key] === undefined) errors[key] = issue.message;
  }
  return errors;
}

/** The errors with `key` (and anything under it) cleared, once it has been edited. */
export function withoutProfileError(
  errors: ProfileDetailsErrors,
  key: string,
): ProfileDetailsErrors {
  const next: ProfileDetailsErrors = {};
  for (const [name, message] of Object.entries(errors)) {
    if (name !== key && !name.startsWith(`${key}.`)) next[name] = message;
  }
  return next;
}

const LABEL = "text-[13px] leading-[18px] font-medium";
const CONTROL = "h-9 rounded-lg bg-field-background px-3 text-sm text-foreground";

function Text({
  label,
  value,
  onChange,
  error,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
  type?: "text" | "email" | "tel" | "date";
  placeholder?: string;
}) {
  return (
    <TextField
      type={type}
      value={value}
      onChange={onChange}
      isInvalid={error !== undefined}
      className="min-w-0"
    >
      <Label className={LABEL}>{label}</Label>
      <Input
        className="h-9"
        autoComplete="off"
        {...(placeholder === undefined ? {} : { placeholder })}
      />
      <FieldError>{error}</FieldError>
    </TextField>
  );
}

function GroupError({ message }: { message: string | undefined }) {
  if (message === undefined) return null;
  return (
    <p role="alert" className="inline-flex items-center gap-1 text-sm text-danger">
      <CircleExclamation width={14} height={14} aria-hidden />
      {message}
    </p>
  );
}

const STAYS: readonly { value: StayKind | ""; label: string }[] = [
  { value: "", label: "Not set" },
  { value: "long_term", label: "Long term" },
  { value: "respite", label: "Respite" },
];

/**
 * The field groups beyond name, reason and contact info: date of birth, room and
 * wing, stay dates, care level, funding source and family or POA contacts. Only the groups the practice uses show. `errors` come from
 * `profileDetailsErrors`.
 */
export function ProfileDetailsFields({
  groups,
  value,
  onChange,
  errors,
}: {
  groups: readonly PatientFieldGroup[];
  value: ProfileDetailsDraft;
  /** The new value, and which error key it may have fixed. */
  onChange: (next: ProfileDetailsDraft, field: string) => void;
  errors: ProfileDetailsErrors;
}) {
  function set<K extends keyof ProfileDetailsDraft>(key: K, next: ProfileDetailsDraft[K]) {
    onChange({ ...value, [key]: next }, key);
  }

  function setContact(id: string, change: Partial<ProfileContactDraft>, field: string) {
    onChange(
      {
        ...value,
        contacts: value.contacts.map((contact) =>
          contact.id === id ? { ...contact, ...change } : contact,
        ),
      },
      field,
    );
  }

  return (
    <>
      {(["date_of_birth", "room", "stay_dates", "care_level"] as const).some((group) =>
        groups.includes(group),
      ) ? (
        <div className="grid grid-cols-2 gap-4">
          {groups.includes("date_of_birth") ? (
            <Text
              label="Date of birth"
              type="date"
              value={value.dateOfBirth}
              onChange={(dateOfBirth) => set("dateOfBirth", dateOfBirth)}
              error={errors["dateOfBirth"]}
            />
          ) : null}
          {groups.includes("room") ? (
            <>
              <Text
                label="Room"
                value={value.room}
                onChange={(room) => set("room", room)}
                error={errors["room"]}
                placeholder="18"
              />
              <Text
                label="Wing"
                value={value.wing}
                onChange={(wing) => set("wing", wing)}
                error={errors["wing"]}
                placeholder="West"
              />
            </>
          ) : null}
          {groups.includes("stay_dates") ? (
            <>
              <Text
                label="Admission date"
                type="date"
                value={value.admittedOn}
                onChange={(admittedOn) => set("admittedOn", admittedOn)}
                error={errors["admittedOn"]}
              />
              <Text
                label="Discharge date"
                type="date"
                value={value.dischargedOn}
                onChange={(dischargedOn) => set("dischargedOn", dischargedOn)}
                error={errors["dischargedOn"]}
              />
              <div className="flex flex-col gap-1">
                <label htmlFor="profile-stay" className={LABEL}>
                  Stay
                </label>
                <select
                  id="profile-stay"
                  className={CONTROL}
                  value={value.stay}
                  onChange={(event) =>
                    set(
                      "stay",
                      STAYS.find((o) => o.value === event.currentTarget.value)?.value ?? "",
                    )
                  }
                >
                  {STAYS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : null}
          {groups.includes("care_level") ? (
            <Text
              label="Care level"
              value={value.careLevel}
              onChange={(careLevel) => set("careLevel", careLevel)}
              error={errors["careLevel"]}
            />
          ) : null}
        </div>
      ) : null}

      {groups.includes("funding_source") ? (
        <Text
          label="Funding source"
          value={value.fundingSource}
          onChange={(fundingSource) => set("fundingSource", fundingSource)}
          error={errors["fundingSource"]}
          placeholder="Facility pays"
        />
      ) : null}

      {groups.includes("contacts") ? (
        <div role="group" aria-label="Contacts" className="flex flex-col gap-3">
          <span className={LABEL}>Family or POA contacts</span>
          {value.contacts.map((contact, index) => {
            const number = index + 1;
            const key = `contacts.${index}`;
            return (
              <div
                key={contact.id}
                role="group"
                aria-label={`Contact ${number}`}
                className="flex flex-col gap-3 rounded-xl border border-border p-3"
              >
                <div className="grid grid-cols-2 gap-3">
                  <Text
                    label="Name"
                    value={contact.name}
                    onChange={(name) => setContact(contact.id, { name }, `${key}.name`)}
                    error={errors[`${key}.name`]}
                    placeholder="Claire Clarke"
                  />
                  <Text
                    label="Relationship"
                    value={contact.relationship}
                    onChange={(relationship) =>
                      setContact(contact.id, { relationship }, `${key}.relationship`)
                    }
                    error={errors[`${key}.relationship`]}
                    placeholder="Daughter"
                  />
                  <Text
                    label="Phone"
                    type="tel"
                    value={contact.phone}
                    onChange={(phone) => setContact(contact.id, { phone }, `${key}.phone`)}
                    error={errors[`${key}.phone`]}
                    placeholder="604-555-0100"
                  />
                  <Text
                    label="Email"
                    type="email"
                    value={contact.email}
                    onChange={(email) => setContact(contact.id, { email }, `${key}.email`)}
                    error={errors[`${key}.email`]}
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4 text-sm">
                    <label className="flex min-h-11 items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-4 accent-accent"
                        checked={contact.poa}
                        onChange={(event) =>
                          setContact(contact.id, { poa: event.currentTarget.checked }, `${key}.poa`)
                        }
                      />
                      Has power of attorney
                    </label>
                    <label className="flex min-h-11 items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-4 accent-accent"
                        checked={contact.billTo}
                        onChange={(event) =>
                          setContact(
                            contact.id,
                            { billTo: event.currentTarget.checked },
                            "contacts",
                          )
                        }
                      />
                      Bill to this contact
                    </label>
                  </div>
                  <Button
                    isIconOnly
                    variant="ghost"
                    className="size-11 min-w-11"
                    aria-label={`Remove contact ${number}`}
                    onPress={() =>
                      onChange(
                        {
                          ...value,
                          contacts: value.contacts.filter((other) => other.id !== contact.id),
                        },
                        "contacts",
                      )
                    }
                  >
                    <TrashBin width={18} height={18} aria-hidden />
                  </Button>
                </div>
              </div>
            );
          })}
          <GroupError message={errors["contacts"]} />
          {value.contacts.length < MAX_CONTACTS ? (
            <div>
              <Button
                variant="ghost"
                className="-ml-3 h-11"
                onPress={() =>
                  onChange(
                    {
                      ...value,
                      contacts: [
                        ...value.contacts,
                        {
                          id: crypto.randomUUID(),
                          name: "",
                          relationship: "",
                          phone: "",
                          email: "",
                          poa: false,
                          billTo: false,
                        },
                      ],
                    },
                    "contacts",
                  )
                }
              >
                <Plus width={16} height={16} aria-hidden />
                Add contact
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
