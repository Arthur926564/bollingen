import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "./errors";

/**
 * Load data from the backend with `load(...args)`, and again when an argument changes.
 * `reload` refetches while keeping the previous value on screen. Asked for while a read is
 * running, it reads once more after it, however many times it was asked: a write that touches
 * several topics never queues a read for each.
 */
export function useQuery<T, A extends readonly (string | number | boolean | undefined)[]>(
  load: (...args: A) => Promise<T>,
  ...args: A
) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const latest = useRef({ load, args });
  useEffect(() => {
    latest.current = { load, args };
  });
  // The read in progress, if any; `again` when it must be followed by another.
  const reading = useRef<{ again: boolean }>(undefined);

  const reload = useCallback(() => {
    const read = () => {
      const mine = { again: false };
      reading.current = mine;
      const settle = (show: () => void) => {
        if (reading.current !== mine) return;
        reading.current = undefined;
        show();
        if (mine.again) read();
      };
      latest.current.load(...latest.current.args).then(
        (value) =>
          settle(() => {
            setData(value);
            setError(undefined);
          }),
        (e: unknown) => settle(() => setError(errorMessage(e))),
      );
    };
    if (reading.current) reading.current.again = true;
    else read();
  }, []);

  // One read at first; for other arguments, a new one that doesn't wait for the old.
  const key = JSON.stringify(args);
  useEffect(() => {
    reading.current = undefined;
    reload();
    return () => {
      reading.current = undefined;
    };
  }, [key, reload]);

  return { data, error, reload };
}
