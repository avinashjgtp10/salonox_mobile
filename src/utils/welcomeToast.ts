// The "Welcome back" toast, handed from the sign-in screen to the home screen.
//
// Showing it straight after signIn() resolves put it on the login page: the
// toast fires while that screen is still mounted, and the redirect to the
// dashboard only happens afterwards, so the greeting appeared over the login
// form. Parking the message here instead lets whichever home screen the user
// lands on claim it on mount. Read once, then cleared.

let pendingMessage: string | null = null;

export const setWelcomeMessage = (message: string) => {
  pendingMessage = message;
};

export const takeWelcomeMessage = (): string | null => {
  const message = pendingMessage;
  pendingMessage = null;
  return message;
};
