import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, ask } from "../lib/api";
import { systemNow } from "../lib/time";

/** How often an open page asks again. */
const EVERY_MS = 15_000;

export interface Live<T> {
  data: T | null;
  error: ApiError | null;
  /** When `data` was read. */
  readAt: number | null;
  refresh: () => Promise<void>;
}

/**
 * An answer of the admin API, read again every 15 seconds while the page is
 * in view, and when it comes back into view. A failed read keeps the last
 * answer and says so.
 */
export function useLive<T>(path: string): Live<T> {
  const [state, setState] = useState<Omit<Live<T>, "refresh"> & { path: string }>({
    path,
    data: null,
    error: null,
    readAt: null,
  });
  /** The newest request: an older one that answers late is dropped. */
  const turn = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const data = await ask<T>(path);
      if (mine === turn.current) setState({ path, data, error: null, readAt: systemNow() });
    } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError(0, String(e));
      if (mine === turn.current)
        setState((s) => ({ ...(s.path === path ? s : { data: null, readAt: null }), path, error }));
    }
  }, [path]);

  useEffect(() => {
    const read = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    read();
    const timer = setInterval(read, EVERY_MS);
    document.addEventListener("visibilitychange", read);
    return () => {
      // Drops an answer still on its way.
      turn.current++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [refresh]);

  return state.path === path ? { ...state, refresh } : { data: null, error: null, readAt: null, refresh };
}

/** The time, every second, for "5 s ago". */
export function useNow(): number {
  const [now, setNow] = useState(systemNow);
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(systemNow());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return now;
}
