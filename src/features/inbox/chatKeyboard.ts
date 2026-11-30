// Measure overlap with the current viewport, which may already have been
// resized by Android. A full keyboard-height inset would count that twice.
// With no keyboard there is no overlap at all: the safe-area gap below the
// composer is the composer's own padding, so that its surface reaches the
// bottom of the screen instead of leaving a strip of background under it.
export function chatKeyboardInset(viewportBottom: number, keyboardTop: number | null) {
  return keyboardTop === null ? 0 : Math.max(0, viewportBottom - keyboardTop);
}
