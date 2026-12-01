import { useCallback, useEffect, useRef, useState } from "react";
import { Dimensions, Keyboard, Platform, View, type KeyboardEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { chatKeyboardInset } from "./chatKeyboard";

export function useChatKeyboard() {
  const viewport = useRef<View>(null);
  const { bottom } = useSafeAreaInsets();
  const keyboardTop = useRef<number | null>(Keyboard.metrics()?.screenY ?? null);
  const [inset, setInset] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const frame = useRef<number | null>(null);
  const generation = useRef(0);

  const cancelMeasurement = useCallback(() => {
    ++generation.current;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  const measure = useCallback(() => {
    const current = ++generation.current;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const updateInset = (y: number, height: number) => {
        if (current !== generation.current || height <= 0) return;
        setInset(chatKeyboardInset(y + height, keyboardTop.current));
      };
      if (Platform.OS === "android") {
        // With our edge-to-edge root, measureInWindow subtracts the status bar
        // (even returning a negative y), but keyboard.screenY does not. Native
        // page coordinates share the keyboard's origin and avoid that clipping.
        viewport.current?.measure((_x, _y, _width, height, _pageX, pageY) => updateInset(pageY, height));
      } else {
        viewport.current?.measureInWindow((_x, y, _width, height) => updateInset(y, height));
      }
    });
  }, []);

  useEffect(() => {
    const show = (event: KeyboardEvent) => {
      keyboardTop.current = event.endCoordinates.screenY;
      setKeyboardOpen(true);
      if (Platform.OS === "ios") Keyboard.scheduleLayoutAnimation(event);
      measure();
    };
    const hide = (event: KeyboardEvent) => {
      keyboardTop.current = null;
      cancelMeasurement();
      if (Platform.OS === "ios") Keyboard.scheduleLayoutAnimation(event);
      setInset(0);
      setKeyboardOpen(false);
    };
    const subscriptions = [
      Keyboard.addListener("keyboardDidShow", show),
      Keyboard.addListener("keyboardDidHide", hide),
      Dimensions.addEventListener("change", measure),
    ];
    if (Platform.OS === "ios") {
      subscriptions.push(Keyboard.addListener("keyboardWillChangeFrame", show));
      subscriptions.push(Keyboard.addListener("keyboardWillHide", hide));
    }
    measure();
    return () => {
      cancelMeasurement();
      subscriptions.forEach(subscription => subscription.remove());
    };
  }, [bottom, cancelMeasurement, measure]);

  const onFocus = () => {
    const metrics = Keyboard.metrics();
    if (metrics) keyboardTop.current = metrics.screenY;
    measure();
  };
  // composerInset keeps the composer clear of the gesture bar while the
  // keyboard is down; with the keyboard up, the keyboard covers that strip.
  return { viewport, inset, composerInset: keyboardOpen ? 0 : bottom, keyboardOpen, onLayout: measure, onFocus };
}
