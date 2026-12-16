import { Toast, toast } from "@heroui/react";

/**
 * Shows toasts at the bottom left of the content area, just right of the 240px sidebar.
 * Render once, at the root.
 */
export function ToastHost() {
  return <Toast.Provider placement="bottom start" className="start-[17rem]" />;
}

/**
 * Confirmation toasts ("Note saved", "Invoice sent"). With `undo`, the toast has an
 * Undo button and stays until it's used or closed (design brief), since it may be the
 * only way back. Toasts are inverse (dark on a light page), set in @kineo/tokens.
 */
export function notify(message: string, undo?: () => void): string {
  if (!undo) return toast.success(message);
  const id: string = toast.success(message, {
    timeout: 0,
    actionProps: {
      children: "Undo",
      onPress: () => {
        undo();
        toast.close(id);
      },
    },
  });
  return id;
}

/**
 * An action failed; `message` says what to do. With `retry`, the toast has a Retry
 * button and stays until it's used or closed.
 */
export function notifyError(message: string, retry?: () => void): string {
  if (!retry) return toast.danger(message);
  const id: string = toast.danger(message, {
    timeout: 0,
    actionProps: {
      children: "Retry",
      onPress: () => {
        retry();
        toast.close(id);
      },
    },
  });
  return id;
}

/** Closes every toast, e.g. when a later answer makes an earlier one wrong. */
export function clearToasts(): void {
  toast.clear();
}
