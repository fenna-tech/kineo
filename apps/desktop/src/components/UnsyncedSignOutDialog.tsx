import { CloudSlash } from "@gravity-ui/icons";
import { AlertDialog, Button } from "@heroui/react";
import { PendingButton } from "./PendingButton";

/**
 * Asked before signing out while some changes are only on this computer: Stay signed
 * in is the preferred choice. Used by Settings and the account deletion screen.
 */
export function UnsyncedSignOutDialog({
  isOpen,
  busy,
  onStay,
  onSignOutAnyway,
}: {
  isOpen: boolean;
  busy: boolean;
  onStay: () => void;
  onSignOutAnyway: () => void;
}) {
  return (
    <AlertDialog.Backdrop
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!busy && !open) onStay();
      }}
    >
      <AlertDialog.Container>
        <AlertDialog.Dialog>
          <AlertDialog.Header className="flex flex-col items-start gap-3">
            <span
              aria-hidden
              className="flex size-9 items-center justify-center rounded-full bg-(--tag-sent-bg) text-(--tag-sent-fg)"
            >
              <CloudSlash width={18} height={18} />
            </span>
            <AlertDialog.Heading>Some changes haven&apos;t been saved yet</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>
            <p>
              They&apos;re only on this computer and haven&apos;t reached the server. If you sign
              out now, they&apos;ll be lost. To keep them, stay signed in and connect to the
              internet until they&apos;ve saved.
            </p>
          </AlertDialog.Body>
          <AlertDialog.Footer>
            <PendingButton
              variant="ghost"
              className="h-11"
              pending={busy}
              pendingLabel="Signing out…"
              onPress={onSignOutAnyway}
            >
              Sign out anyway
            </PendingButton>
            <Button variant="primary" className="h-11" autoFocus isDisabled={busy} onPress={onStay}>
              Stay signed in
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
