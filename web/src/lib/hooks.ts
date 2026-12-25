import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { api, ApiError, messageOf } from "./api";
import { still } from "./motion";

export function navigate(to: string) {
  const go = () => {
    history.pushState(null, "", to);
    dispatchEvent(new Event("popstate"));
  };
  if (still() || !document.startViewTransition) go();
  else document.startViewTransition(() => flushSync(go));
}

function onLocation(update: () => void) {
  addEventListener("popstate", update);
  return () => removeEventListener("popstate", update);
}
export const usePath = () => useSyncExternalStore(onLocation, () => location.pathname);

export function useMedia(query: string) {
  return useSyncExternalStore(
    (update) => {
      const list = matchMedia(query);
      list.addEventListener("change", update);
      return () => list.removeEventListener("change", update);
    },
    () => matchMedia(query).matches,
  );
}

/** After a quiet spell the database needs some seconds to wake up, so 503 is asked again. */
export async function patient<T>(path: string, member?: string): Promise<T> {
  for (let tries = 0; ; tries++) {
    try {
      return await api<T>(path, { member });
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 503 || tries === 2) throw e;
      await new Promise((done) => setTimeout(done, 2000));
    }
  }
}

/** Loads JSON once per path. `path` may be null to wait. */
export function useLoad<T>(path: string | null, member?: string) {
  const [state, setState] = useState<{ data?: T; error?: string; status?: number }>({});
  const load = useCallback(async () => {
    if (!path) return;
    try {
      setState({ data: await patient<T>(path, member) });
    } catch (e) {
      setState({ error: messageOf(e), status: e instanceof ApiError ? e.status : 0 });
    }
  }, [path, member]);
  useEffect(() => void load(), [load]);
  return { ...state, reload: load, set: (data: T) => setState({ data }) };
}

/** Runs `tick` now and then every `ms`, but not while the tab is hidden. */
export function usePoll(tick: () => void, ms: number, on = true) {
  useEffect(() => {
    if (!on) return;
    tick();
    const id = setInterval(() => document.hidden || tick(), ms);
    return () => clearInterval(id);
  }, [tick, ms, on]);
}

/** A form or button action with its own busy and error state. */
export function useAction<A extends unknown[]>(action: (...args: A) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false); // `busy` changes only after a redraw, too late for a double click
  async function run(...args: A) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await action(...args);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { run, busy, error };
}
