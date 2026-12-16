import {
  ACCOUNT_DELETION_FAILED,
  AccountDeletionError,
  accountRequestMailto,
  appearanceSummary,
  deleteAccountConfirmation,
  expectedDeletionDate,
  formatDeletionDate,
  requestAccountDeletion,
  FEEDBACK_EMAIL,
  feedbackMailto,
  fundingTypesSummary,
  LEGAL_LINKS,
  noteTemplatesSummary,
  practiceProfileSummary,
  priceListSummary,
  profileSummary,
} from "@kineo/shared";
import Constants from "expo-constants";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Alert, Linking, Pressable, View } from "react-native";
import { useUniwind } from "uniwind";
import { useAccount } from "@/auth/account";
import { Icon } from "@/components/icons";
import { LinkRow, ListCard } from "@/components/list-card";
import { PendingButton } from "@/components/pending-button";
import { Screen } from "@/components/screen";
import { SettingsSkeleton } from "@/components/skeletons";
import { Text } from "@/components/text";
import { useToast } from "@/components/toast";
import { PracticeGate, usePracticeData } from "@/data/practice-data";
import { useAppearanceSetting } from "@/theme/appearance";
import { colorSchemeOf } from "@/theme/color-scheme";

/**
 * Settings (Figma "M / Settings"): the practice's pages with what each holds now (and
 * what's missing), then this phone's Appearance and the desktop-only Invoice style,
 * who's signed in with Sign out and Delete account, and the quiet links at the bottom.
 */
export function Settings() {
  return (
    <PracticeGate skeleton={(showBlocks) => <SettingsSkeleton showBlocks={showBlocks} />}>
      <SettingsScreen />
    </PracticeGate>
  );
}

/** Opens a settings page. */
function open(href: Href) {
  return () => router.navigate(href);
}

function SettingsScreen() {
  const { profile, priceItems, settings, noteTemplates, fundingTypes } = usePracticeData();
  const [appearance] = useAppearanceSetting();
  const { theme } = useUniwind();
  const yourProfile = profileSummary(profile);
  return (
    <Screen title="Settings">
      <View className="-mt-3 gap-3">
        <ListCard label="Practice">
          <LinkRow
            first
            icon="building"
            title="Practice profile"
            caption={practiceProfileSummary(settings)}
            onPress={open("/practice-profile")}
          />
          <LinkRow
            icon="user"
            title="Your profile"
            caption={yourProfile.text}
            problem={yourProfile.problem}
            onPress={open("/profile")}
          />
          <LinkRow
            icon="invoice"
            title="Price list and tax"
            caption={priceListSummary(priceItems.length, settings.defaultTaxRateBasisPoints)}
            onPress={open("/price-list")}
          />
          <LinkRow
            icon="note"
            title="Note templates"
            caption={noteTemplatesSummary(noteTemplates)}
            onPress={open("/note-templates")}
          />
          {/* Funding types are made and edited on the desktop app only. */}
          <LinkRow
            icon="wallet"
            title="Funding types"
            caption={`${fundingTypesSummary(fundingTypes)} · edit on the desktop app`}
          />
        </ListCard>
        <ListCard label="This phone">
          <LinkRow
            first
            icon="sliders"
            title="Appearance"
            caption={appearanceSummary(appearance, colorSchemeOf(theme) === "dark")}
            onPress={open("/appearance")}
          />
          {/* Invoice style is desktop only: information, not a page. */}
          <LinkRow icon="image" title="Invoice style" caption="Set it on the desktop app" />
        </ListCard>
        <AccountSection />
        <FeedbackSection />
      </View>
    </Screen>
  );
}

/**
 * Below the settings: who's signed in, a quiet Sign out, and Delete account (Figma
 * "M / Settings · Delete account"). Hidden outside a signed-in session.
 */
function AccountSection() {
  const account = useAccount();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  if (!account) return null;
  const { email, signOut, callAccountRpc } = account;

  async function run(discardUnsynced: boolean) {
    setBusy(true);
    try {
      const result = await signOut({ discardUnsynced });
      if (result === "unsynced-changes") confirm();
    } catch {
      toast.show({
        variant: "danger",
        label: "Couldn't sign out. Check your internet connection and try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  function confirm() {
    // As on desktop: Stay signed in is the preferred choice.
    Alert.alert(
      "Some changes haven't been saved yet",
      "They're only on this phone and haven't reached the server. If you sign out now, they'll be lost. To keep them, stay signed in and connect to the internet until they've saved.",
      [
        { text: "Stay signed in", style: "cancel", isPreferred: true },
        { text: "Sign out anyway", style: "destructive", onPress: () => void run(true) },
      ],
    );
  }

  function confirmDelete() {
    const { title, body } = deleteAccountConfirmation(expectedDeletionDate(new Date()));
    // Keep account is the preferred choice, as Stay signed in is above.
    Alert.alert(title, body, [
      { text: "Keep account", style: "cancel", isPreferred: true },
      { text: "Delete account", style: "destructive", onPress: () => void deleteAccount() },
    ]);
  }

  /** Asks the server to delete the account, then signs out and clears this phone. */
  async function deleteAccount() {
    setDeleting(true);
    let deleteOn: string;
    try {
      deleteOn = await requestAccountDeletion(callAccountRpc);
    } catch (error) {
      setDeleting(false);
      toast.show({
        variant: "danger",
        label: error instanceof AccountDeletionError ? error.message : ACCOUNT_DELETION_FAILED,
      });
      return;
    }
    try {
      // Anything not yet uploaded belongs to a practice that's being deleted.
      await signOut({ discardUnsynced: true });
      toast.show({ label: `Your account will be deleted on ${formatDeletionDate(deleteOn)}.` });
    } catch {
      toast.show({
        variant: "danger",
        label: `Your account will be deleted on ${formatDeletionDate(deleteOn)}, but Kineō couldn't sign you out. Check your internet connection and sign out.`,
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <View accessibilityLabel="Account" className="items-center gap-2 py-2">
      <Text className="text-xs text-muted">{email ? `Signed in as ${email}` : "Signed in"}</Text>
      <PendingButton
        variant="outline"
        className="min-h-11"
        pending={busy}
        pendingLabel="Signing out…"
        isDisabled={deleting}
        label="Sign out"
        onPress={() => void run(false)}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={deleting ? "Deleting account…" : "Delete account"}
        accessibilityState={{ busy: deleting, disabled: deleting || busy }}
        disabled={deleting || busy}
        onPress={confirmDelete}
        className="min-h-11 items-center justify-center px-3 active:opacity-70"
      >
        <Text className="text-sm font-medium text-danger">
          {deleting ? "Deleting account…" : "Delete account"}
        </Text>
      </Pressable>
    </View>
  );
}

/** Quiet things at the very bottom: send feedback, the app's version, and the legal pages. */
function FeedbackSection() {
  const { toast } = useToast();
  const version = Constants.expoConfig?.version;

  async function sendFeedback() {
    try {
      await Linking.openURL(feedbackMailto("Kineō", version ?? ""));
      return;
    } catch {
      // Fall through to the message below.
    }
    toast.show({ label: `Email ${FEEDBACK_EMAIL} with your feedback.` });
  }

  async function requestDataCopy() {
    try {
      await Linking.openURL(accountRequestMailto("Kineō", version ?? ""));
      return;
    } catch {
      // Fall through to the message below.
    }
    toast.show({ label: `Email ${FEEDBACK_EMAIL} for a copy of your data.` });
  }

  return (
    <View className="gap-2 pt-2">
      <ListCard label="Help">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send feedback"
          onPress={() => void sendFeedback()}
          className="min-h-12 flex-row items-center px-4 py-3 active:opacity-70"
        >
          <Text className="flex-1 text-sm text-foreground">Send feedback</Text>
          <Icon name="chevronRight" size={16} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Get a copy of your data"
          onPress={() => void requestDataCopy()}
          className="min-h-12 flex-row items-center border-t border-border px-4 py-3 active:opacity-70"
        >
          <Text className="flex-1 text-sm text-foreground">Get a copy of your data</Text>
          <Icon name="chevronRight" size={16} />
        </Pressable>
      </ListCard>
      {version ? (
        <Text className="text-center text-xs text-muted">{`Kineō ${version}`}</Text>
      ) : null}
      <View className="flex-row items-center justify-center">
        {LEGAL_LINKS.map((link, index) => (
          <View key={link.href} className="flex-row items-center">
            {index > 0 ? (
              <Text accessibilityElementsHidden className="text-sm text-muted">
                ·
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={link.label}
              onPress={() => void Linking.openURL(link.href)}
              className="min-h-11 min-w-11 items-center justify-center px-2 active:opacity-70"
            >
              <Text className="text-sm text-accent">{link.label}</Text>
            </Pressable>
          </View>
        ))}
      </View>
    </View>
  );
}
