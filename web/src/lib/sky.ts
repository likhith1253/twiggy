import { useSyncExternalStore, type CSSProperties } from "react";
import { grade, type Weather } from "../art/grading";
import type { Suggestions } from "./api";

let weather: Weather = "clear";
const listeners = new Set<() => void>();

/** Every street on the page shows the last weather we were told. */
export function setSky(now: Suggestions["now"]["weather"]) {
  weather = !now ? "clear" : now.raining ? "rain" : now.temperature_c >= 32 ? "hot" : "clear";
  listeners.forEach((tell) => tell());
}

export const indiaHour = (at = Date.now()) => new Date(at + 5.5 * 3_600_000).getUTCHours() + new Date(at + 5.5 * 3_600_000).getUTCMinutes() / 60;

/** The page takes the colour of the sky, with whichever text colour reads better on it. */
export function skyPaint(hour: number, now: Weather) {
  const sky = grade(hour, now).scene["--art-top"];
  const [r, g, b] = sky.match(/\d+/g)!.map((v) => {
    const c = Number(v) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const ink = 0.0116; // luminance of #24112e
  const white = 1.05 / (light + 0.05) > (light + 0.05) / (ink + 0.05);
  return { "--field": sky, "--on-field": white ? "#fff" : "#24112e" } as CSSProperties;
}

export function useSky() {
  const now = useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    () => weather,
  );
  // Whole tenths, so the drawing isn't rebuilt on every render.
  const hour = Math.floor(indiaHour() * 10) / 10;
  return { hour, weather: now };
}
