import { profileErrors, type ProfileFieldKey, type ProfileFields } from "@kineo/shared";
import { useToast } from "heroui-native";
import { useState } from "react";
import { PendingButton } from "@/components/pending-button";
import { ProfileFieldInputs } from "@/components/profile-fields";
import { Screen } from "@/components/screen";
import { Text } from "@/components/text";
import { FormSkeleton } from "@/components/skeletons";
import { PracticeGate, usePracticeData, usePracticeWriter } from "@/data/practice-data";
import { userMessage } from "@/utils/user-message";

function pickFields(profile: ProfileFields): ProfileFields {
  return {
    fullName: profile.fullName,
    title: profile.title,
    clinicName: profile.clinicName,
    address: profile.address,
    phone: profile.phone,
  };
}

/** Your profile: five details, each with whether it appears on invoices. */
function ProfileScreen() {
  const writer = usePracticeWriter();
  const { profile } = usePracticeData();
  const { toast } = useToast();
  const [fields, setFields] = useState<ProfileFields>(() => pickFields(profile));
  const [saving, setSaving] = useState(false);
  // Errors appear after the first save attempt, then update as you type.
  const [showErrors, setShowErrors] = useState(false);

  const errors = new Map(profileErrors(fields).map((error) => [error.field, error.message]));

  function update(key: ProfileFieldKey, change: Partial<ProfileFields[ProfileFieldKey]>) {
    setFields((current) => ({ ...current, [key]: { ...current[key], ...change } }));
  }

  async function save() {
    if (errors.size > 0) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    try {
      const saved = await writer.saveProfile(fields);
      setFields(pickFields(saved));
      setShowErrors(false);
      toast.show("Profile saved");
    } catch (caught) {
      // A rule's own message is safe to show; anything else may hold personal details.
      toast.show({
        variant: "danger",
        label: userMessage(caught) ?? "Your profile couldn't be saved. Try again.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      back
      title="Your profile"
      footer={
        <PendingButton
          pending={saving}
          pendingLabel="Saving…"
          label="Save profile"
          onPress={() => void save()}
        />
      }
    >
      <Text className="text-muted">Fields shown on invoices are required.</Text>
      <ProfileFieldInputs
        fields={fields}
        invalid={new Set(showErrors ? errors.keys() : [])}
        onChange={update}
      />
    </Screen>
  );
}

/** Profile, behind a skeleton in its shape until the practice has been read. */
export function Profile() {
  return (
    <PracticeGate
      skeleton={(showBlocks) => <FormSkeleton title="Your profile" showBlocks={showBlocks} />}
    >
      <ProfileScreen />
    </PracticeGate>
  );
}
