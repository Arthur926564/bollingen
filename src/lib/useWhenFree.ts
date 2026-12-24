import { useCallback, useEffect, useRef } from "react";
import { isTyping, leaveField } from "./nav";

/** Untouched for this long, nothing is held back: you left the page open. */
const IDLE_MS = 5 * 60_000;

/**
 * Keeps a new day from replacing the page in the middle of something. The function returned gives
 * nothing when the page may change now, and while you are typing or holding the mouse down, a
 * promise for when you have finished. A field left focused is left first, so that what it holds is
 * saved or refused, never dropped.
 */
export function useWhenFree(): () => Promise<void> | undefined {
  const pressed = useRef(false);
  const touched = useRef(0);
  const waiting = useRef<(() => void)[]>([]);

  const free = useCallback(() => {
    const busy = pressed.current || isTyping(document.activeElement);
    if (busy && Date.now() - touched.current < IDLE_MS) return false;
    leaveField();
    return true;
  }, []);

  useEffect(() => {
    const finish = () => {
      if (waiting.current.length > 0 && free())
        for (const resolve of waiting.current.splice(0)) resolve();
    };
    // A moment later: the page first does its own part (saves the field, drops the block).
    const soon = () => setTimeout(finish);
    const touch = () => (touched.current = Date.now());
    const press = () => {
      touch();
      pressed.current = true;
    };
    const release = () => {
      pressed.current = false;
      soon();
    };
    // A release can go unseen, under a native menu: the next move shows it.
    const move = (e: Event) => {
      touch();
      if (pressed.current && (e as PointerEvent).buttons === 0) release();
    };
    const on: [string, (e: Event) => void][] = [
      ["focusin", touch],
      ["input", touch],
      ["keydown", touch],
      ["pointerdown", press],
      ["pointermove", move],
      ["pointerup", release],
      ["pointercancel", release],
      ["focusout", soon],
    ];
    // Captured, so nothing on the page can hide them.
    for (const [type, f] of on) window.addEventListener(type, f, true);
    const idle = setInterval(finish, 60_000);
    return () => {
      for (const [type, f] of on) window.removeEventListener(type, f, true);
      clearInterval(idle);
    };
  }, [free]);

  return useCallback(
    () => (free() ? undefined : new Promise<void>((resolve) => waiting.current.push(resolve))),
    [free],
  );
}
