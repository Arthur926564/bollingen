import { useEffect } from "react";
import { focusHeading } from "./nav";

/** Once `there`, puts the focus on the heading if the button that led here took it away: a
 * screen reader then says where you are, and Tab goes on from there. */
export function useFocusHeading(id: string, there: boolean) {
  useEffect(() => {
    if (there && document.activeElement === document.body) focusHeading(id);
  }, [id, there]);
}
