import { useEffect, useRef } from "react";

/** Pauses the drawing's animations (class `art-paused`) while it is off screen or the tab is hidden. */
export function useAwake<T extends Element>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const art = ref.current!;
    let seen = true;
    const update = () => art.classList.toggle("art-paused", !seen || document.hidden);
    const watcher = new IntersectionObserver(([entry]) => {
      seen = entry!.isIntersecting;
      update();
    });
    watcher.observe(art);
    document.addEventListener("visibilitychange", update);
    return () => {
      watcher.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return ref;
}
