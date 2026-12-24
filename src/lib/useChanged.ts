import { useEffect, useRef } from "react";
import { api } from "./api";
import type { Topic } from "../bindings/Topic";

/** Run `handler` whenever the backend reports a change on one of `topics`. A write that names
 * several calls it for each; `useQuery` turns those into one more read. */
export function useChanged(topics: Topic[], handler: () => void) {
  const latest = useRef(handler);
  const key = topics.join(",");
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    const wanted = key.split(",");
    return api.onChanged((topic) => {
      if (wanted.includes(topic)) latest.current();
    });
  }, [key]);
}
