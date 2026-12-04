import { Button, FieldError, Input, Label, TextField } from "@heroui/react";
import {
  patientDetailsErrors,
  personWords,
  resolvedFieldGroups,
  resolvedPersonTerm,
  withPracticeFields,
  withoutEmptyPracticeFields,
  type PatientDetailsErrors,
} from "@kineo/shared";
import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  PatientInfoFields,
  emptyPatientInfo,
  withoutError,
  type PatientInfo,
} from "../components/PatientInfoFields";
import {
  ProfileDetailsFields,
  emptyProfileDetails,
  profileDetailsErrors,
  profileDetailsOf,
  withoutProfileError,
  type ProfileDetailsDraft,
  type ProfileDetailsErrors,
} from "../components/ProfileDetailsFields";
import { PendingButton } from "../components/PendingButton";
import { Screen } from "../components/Screen";
import { notify } from "../components/Toasts";
import { userMessage } from "../components/userMessage";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";

/** Home passes the name that was searched for, so it's already filled in. */
export interface NewPatientState {
  name?: string;
}

function initialName(state: unknown): string {
  if (typeof state === "object" && state !== null && "name" in state) {
    const { name } = state;
    if (typeof name === "string") return name.trim();
  }
  return "";
}

/**
 * New patient: name, an optional reason for visit, and their information (email
 * and phone are needed, a child's parents too), then straight to their note.
 */
export function NewPatient() {
  const store = useStore();
  const { settings } = usePracticeData();
  const groups = resolvedFieldGroups(settings);
  const person = personWords(resolvedPersonTerm(settings)).singular;
  // As in the data layer: email and phone are needed only while those fields are shown.
  const required = groups.includes("contact");
  const navigate = useNavigate();
  const location = useLocation();
  const [fullName, setFullName] = useState(() => initialName(location.state));
  const [reason, setReason] = useState("");
  const [info, setInfo] = useState<PatientInfo>(() => ({
    ...emptyPatientInfo(),
    customDetails: withPracticeFields([], settings.customFields),
  }));
  const [profile, setProfile] = useState<ProfileDetailsDraft>(emptyProfileDetails);
  const [errors, setErrors] = useState<PatientDetailsErrors>({});
  const [profileErrors, setProfileErrors] = useState<ProfileDetailsErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const profileDetails = profileDetailsOf(profile);
    const input = {
      fullName,
      reasonForVisit: reason,
      ...info,
      customDetails: withoutEmptyPracticeFields(info.customDetails, settings.customFields),
      profileDetails,
    };
    const problems = patientDetailsErrors(input, { required });
    const profileProblems = profileDetailsErrors(profileDetails);
    setErrors(problems);
    setProfileErrors(profileProblems);
    setFormError(null);
    if (Object.keys(problems).length > 0 || Object.keys(profileProblems).length > 0) return;
    setSaving(true);
    try {
      const patient = await store.addPatient(input);
      notify(`${person.charAt(0).toUpperCase()}${person.slice(1)} added`);
      void navigate(`/patients/${patient.id}`, { replace: true });
    } catch (error) {
      const message = userMessage(error);
      if (message === null) throw error;
      setFormError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen back title={`New ${person}`}>
      <form
        className="flex max-w-xl flex-col gap-4"
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        <TextField
          isRequired
          isInvalid={errors.fullName !== undefined}
          value={fullName}
          onChange={(value) => {
            setFullName(value);
            setErrors((current) => withoutError(current, "fullName"));
          }}
          autoFocus
        >
          <Label className="text-[13px] leading-[18px] font-medium">Full name</Label>
          <Input className="h-9" autoComplete="off" />
          <FieldError>{errors.fullName}</FieldError>
        </TextField>

        {groups.includes("reason") ? (
          <TextField value={reason} onChange={setReason}>
            <Label className="text-[13px] leading-[18px] font-medium">
              Reason for visit (optional)
            </Label>
            <Input className="h-9" autoComplete="off" />
          </TextField>
        ) : null}

        <PatientInfoFields
          value={info}
          onChange={(next, field) => {
            setInfo(next);
            setErrors((current) => withoutError(current, field));
          }}
          errors={errors}
          required={required}
          groups={groups}
        />

        <ProfileDetailsFields
          groups={groups}
          value={profile}
          onChange={(next, field) => {
            setProfile(next);
            setProfileErrors((current) => withoutProfileError(current, field));
          }}
          errors={profileErrors}
        />

        {formError !== null ? (
          <p role="alert" className="text-sm text-danger">
            {formError}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" className="h-9" onPress={() => void navigate(-1)}>
            Cancel
          </Button>
          <PendingButton
            type="submit"
            variant="primary"
            className="h-9 px-4"
            pending={saving}
            pendingLabel="Saving…"
          >
            {`Add ${person}`}
          </PendingButton>
        </div>
      </form>
    </Screen>
  );
}
