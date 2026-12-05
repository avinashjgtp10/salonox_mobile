import { useEffect } from "react";

import { useAppToast } from "@/hooks/useAppToast";
import { takeWelcomeMessage } from "@/utils/welcomeToast";

/**
 * Shows the "Welcome back" toast left behind by the sign-in screen, on the
 * home screen the user actually lands on.
 *
 * Call it from every home screen: whichever one mounts first takes the
 * message, and takeWelcomeMessage clears it, so the other cannot show it
 * again. Nothing happens when there is no pending message, which is every
 * mount that is not a fresh sign-in.
 */
export const useWelcomeToast = () => {
  const toast = useAppToast();

  useEffect(() => {
    const message = takeWelcomeMessage();

    if (message) {
      toast.showSuccess(message);
    }
  }, [toast]);
};
