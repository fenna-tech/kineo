import { useState } from "react";

/**
 * Runs `reset` as a sheet opens. HeroUI's sheet only slides up when isOpen changes
 * to true, so sheets stay mounted closed; this starts each opening fresh.
 */
export function useResetOnOpen(isOpen: boolean, reset: () => void): void {
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) reset();
  }
}
