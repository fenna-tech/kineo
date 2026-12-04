import { Button, FieldError, Input, Label, Modal, TextField } from "@heroui/react";
import {
  patientDetailsErrors,
  resolvedFieldGroups,
  withPracticeFields,
  withoutEmptyPracticeFields,
  type Patient,
  type PatientDetailsErrors,
} from "@kineo/shared";
import { useState, type FormEvent } from "react";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";
import {
  PatientInfoFields,
  patientInfoOf,
  withoutError,
  type PatientInfo,
} from "./PatientInfoFields";
import {
  ProfileDetailsFields,
  profileDetailsDraftOf,
  profileDetailsErrors,
  profileDetailsOf,
  withoutProfileError,
  type ProfileDetailsDraft,
  type ProfileDetailsErrors,
} from "./ProfileDetailsFields";
import { PendingButton } from "./PendingButton";
import { notify, notifyError } from "./Toasts";
import { userMessage } from "./userMessage";

/**
 * Edit details on a patient: their name, reason for visit and information. Draft
 * invoices take the new name and shown details; sent ones keep theirs. Patients
 * added before email and phone were needed can leave them blank.
 */
export function PatientDetailsDialog({
  patient,
  isOpen,
  onOpenChange,
}: {
  patient: Patient;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const store = useStore();
  const { settings } = usePracticeData();
  const groups = resolvedFieldGroups(settings);
  const [fullName, setFullName] = useState(patient.fullName);
  const [reason, setReason] = useState(patient.reasonForVisit ?? "");
  const [info, setInfo] = useState<PatientInfo>(() => {
    const current = patientInfoOf(patient);
    return {
      ...current,
      customDetails: withPracticeFields(current.customDetails, settings.customFields),
    };
  });
  const [profile, setProfile] = useState<ProfileDetailsDraft>(() =>
    profileDetailsDraftOf(patient.profileDetails),
  );
  const [errors, setErrors] = useState<PatientDetailsErrors>({});
  const [profileErrors, setProfileErrors] = useState<ProfileDetailsErrors>({});
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    const profileDetails = profileDetailsOf(profile, patient.profileDetails);
    const input = {
      fullName,
      reasonForVisit: reason,
      ...info,
      customDetails: withoutEmptyPracticeFields(info.customDetails, settings.customFields),
      profileDetails,
    };
    const problems = patientDetailsErrors(input, { required: patient.detailsRequired });
    const profileProblems = profileDetailsErrors(profileDetails);
    setErrors(problems);
    setProfileErrors(profileProblems);
    if (Object.keys(problems).length > 0 || Object.keys(profileProblems).length > 0) return;
    setSaving(true);
    try {
      await store.updatePatient(patient.id, input);
      notify("Patient updated");
      onOpenChange(false);
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      notifyError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Container scroll="inside">
        <Modal.Dialog className="w-full max-w-[600px]">
          <form onSubmit={(event) => void save(event)} noValidate>
            <Modal.Header>
              <Modal.Heading>Edit details</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-4">
              <TextField
                autoFocus
                value={fullName}
                onChange={(value) => {
                  setFullName(value);
                  setErrors((current) => withoutError(current, "fullName"));
                }}
                isInvalid={errors.fullName !== undefined}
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
                required={patient.detailsRequired}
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
              <p className="text-sm text-muted">
                Invoices not sent yet show the new details. Sent invoices keep the ones they were
                sent with.
              </p>
            </Modal.Body>
            <Modal.Footer>
              <Button variant="ghost" className="h-9" onPress={() => onOpenChange(false)}>
                Cancel
              </Button>
              <PendingButton
                type="submit"
                variant="primary"
                className="h-9"
                pending={saving}
                pendingLabel="Saving…"
              >
                Save details
              </PendingButton>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
