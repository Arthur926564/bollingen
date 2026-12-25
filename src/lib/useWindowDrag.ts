import { useRef } from "react";
import { api } from "./api";

/** Pressing with a shaky hand is still a click. */
const THRESHOLD = 4;

/**
 * Moving the mini window by pressing anywhere on it but a button. Where the system does the
 * dragging, it takes the mouse from the page as soon as the drag starts; on Windows the page
 * tells the app of each move instead, at most one a frame.
 */
export function useWindowDrag() {
  const from = useRef<{ x: number; y: number; held: [number, number] }>(undefined);
  const dragging = useRef(false);
  const frame = useRef(0);

  const end = () => {
    from.current = undefined;
    if (!dragging.current) return;
    dragging.current = false;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    void api.miniDragEnd().catch(() => {});
  };
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      // A last one whose release never came, such as when the window was hidden on the way.
      end();
      // The app follows the mouse pointer, which stays behind when a finger moves.
      if (e.pointerType === "touch") return;
      if (e.button !== 0 || (e.target as Element).closest("button")) return;
      const held: [number, number] = [e.clientX / innerWidth, e.clientY / innerHeight];
      from.current = { x: e.screenX, y: e.screenY, held };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (!from.current) return;
      // Released where the page couldn't hear it.
      if (!(e.buttons & 1)) return end();
      if (!dragging.current) {
        const { x, y, held } = from.current;
        if (Math.hypot(e.screenX - x, e.screenY - y) < THRESHOLD) return;
        dragging.current = true;
        void api.miniDragStart(...held).catch(end);
        return;
      }
      frame.current ||= requestAnimationFrame(() => {
        frame.current = 0;
        void api.miniDragMove().catch(end);
      });
    },
    onPointerUp: () => {
      // The last bit of a quick move, still waiting for its frame.
      if (frame.current) void api.miniDragMove().catch(() => {});
      end();
    },
    onPointerCancel: end,
    onLostPointerCapture: end,
  };
}
