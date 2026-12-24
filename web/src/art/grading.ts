/* Colour grading for the street. Every ink is relit for the hour and the weather, not only the sky. */
export type Weather = "clear" | "rain" | "hot" | "cloudy";
type Rgb = [number, number, number];

// The same inks as art.css, plus the street's own materials.
const inks = {
  ink: "#24112e", haldi: "#ffc21a", rani: "#e0247a", green: "#0b6b4a", sky: "#2b9fe0", chilli: "#d8351f", white: "#ffffff",
  leaf: "#3f9f45", steel: "#cfdbe4", mint: "#86d3bd", orange: "#f0901c", wood: "#7c3420", skin: "#9a5530", skin2: "#6b3820",
  path: "#c3aecb", road: "#6d5a7d", mark: "#f3e6c0", far: "#8bb9dd", far2: "#6f9dcb", glass: "#3b2a5c",
};

// light multiplies each ink; haze is then mixed in; glow is how strongly lamps and windows burn.
type Mood = { hour: number; top: string; mid: string; low: string; light: Rgb; haze: string; amount: number; glow: number };
const night = { top: "#150e3a", mid: "#23195a", low: "#46297c", light: [0.64, 0.5, 0.9] as Rgb, haze: "#43289a", amount: 0.42, glow: 1 };
const moods: Mood[] = [
  { hour: 0, ...night },
  { hour: 4.5, ...night },
  { hour: 6, top: "#6a58b4", mid: "#ee7fa6", low: "#ffc48a", light: [0.92, 0.76, 0.9], haze: "#e883b4", amount: 0.24, glow: 0.55 },
  { hour: 8, top: "#4fb3ea", mid: "#8fd3f0", low: "#ffe6a0", light: [1, 0.96, 0.92], haze: "#ffdf9a", amount: 0.08, glow: 0 },
  { hour: 11, top: "#2b9fe0", mid: "#55b8ec", low: "#a4def5", light: [1, 1, 1], haze: "#ffffff", amount: 0, glow: 0 },
  { hour: 15, top: "#2b9fe0", mid: "#5fbbea", low: "#bfe5ea", light: [1, 1, 0.97], haze: "#ffe9b0", amount: 0.03, glow: 0 },
  { hour: 17.4, top: "#f0803c", mid: "#ffa630", low: "#ffd84f", light: [1.04, 0.84, 0.62], haze: "#ff8f1f", amount: 0.22, glow: 0.12 },
  { hour: 18.2, top: "#7a3796", mid: "#ee5470", low: "#ffb03a", light: [1, 0.74, 0.72], haze: "#f0506a", amount: 0.24, glow: 0.6 },
  { hour: 19, top: "#3c2175", mid: "#b52c83", low: "#ff7043", light: [0.84, 0.58, 0.86], haze: "#8a2a86", amount: 0.32, glow: 0.95 },
  { hour: 20.5, ...night },
  { hour: 24, ...night },
];

const parse = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v + (b[i]! - v) * t) as Rgb;
const lit = (a: Rgb, light: Rgb) => a.map((v, i) => Math.min(255, v * light[i]!)) as Rgb;
const css = (c: Rgb) => `rgb(${c.map(Math.round).join(" ")})`;

type Vars = Record<string, string>;

/**
 * CSS variables for the scene. They replace the page inks inside the street only.
 * `rider` is the same grade with some daylight kept after dark, so the scooter stays the thing you look at.
 */
export function grade(hour: number, weather: Weather): { scene: Vars; rider: Vars } {
  const h = ((hour % 24) + 24) % 24;
  const next = moods.findIndex((m) => m.hour > h);
  const a = moods[next - 1]!;
  const b = moods[next]!;
  const t = (h - a.hour) / (b.hour - a.hour);
  const sky = (key: "top" | "mid" | "low") => mix(parse(a[key]), parse(b[key]), t);
  let [top, mid, low] = [sky("top"), sky("mid"), sky("low")];
  let light = mix(a.light, b.light, t);
  let haze = mix(parse(a.haze), parse(b.haze), t);
  let amount = a.amount + (b.amount - a.amount) * t;
  let glow = a.glow + (b.glow - a.glow) * t;

  if (weather === "rain" || weather === "cloudy") {
    const wet = weather === "rain" ? 0.8 : 0.5;
    // Rain cloud takes its brightness from the hour, so a wet night stays dark.
    const bright = (light[0] + light[1] + light[2]) / 3;
    const slate = lit([104, 134, 178], [bright, bright, bright]);
    light = mix(light, [bright, bright, bright * 1.04], 0.6); // cloud takes the sun's colour away
    [top, mid, low] = [mix(top, mix(slate, [30, 24, 60], 0.3), wet), mix(mid, slate, wet), mix(low, mix(slate, [255, 255, 255], 0.2), wet)];
    light = lit(light, weather === "rain" ? [0.8, 0.86, 0.96] : [0.92, 0.94, 0.98]);
    haze = mix(haze, slate, 0.85);
    amount += weather === "rain" ? 0.08 : 0.04;
    glow = Math.min(1, glow + (weather === "rain" ? 0.5 : 0.1));
  }
  if (weather === "hot") {
    const day = 1 - Math.min(1, glow); // nights stay night. Near-full mixes: blue half mixed with yellow turns green.
    [top, mid, low] = [mix(top, [255, 255, 255], 0.3 * day), mix(mid, [255, 206, 92], 0.94 * day), mix(low, [255, 238, 176], 0.96 * day)];
    light = lit(light, [1.05, 1, 0.88]);
    haze = mix(haze, [255, 190, 80], day);
    amount += 0.08 * day;
  }

  const vars: Vars = { "--art-glow": glow.toFixed(2), "--art-top": css(top), "--art-mid": css(mid), "--art-low": css(low) };
  const rider: Vars = {};
  for (const [name, hex] of Object.entries(inks)) {
    const distant = name.startsWith("far");
    const own = parse(hex);
    let out = mix(lit(own, light), haze, name === "ink" ? amount * 0.25 : amount);
    if (distant) out = mix(out, mid, 0.45);
    vars[`--art-${name}`] = css(out);
    rider[`--art-${name}`] = css(mix(out, own, name === "ink" ? 0 : glow * 0.45));
  }
  // Things that make their own light keep their daylight colour as the lamps come on.
  // Windows come on early and quickly: halfway between dark glass and lamplight is only mud.
  const on = Math.min(1, Math.max(0, (glow - 0.12) / 0.3));
  vars["--art-window"] = css(mix(mix(lit(parse(inks.glass), light), haze, amount), [255, 200, 64], on));
  for (const name of ["haldi", "rani", "white"] as const) {
    const unlit = vars[`--art-${name}`]!.match(/\d+/g)!.map(Number) as Rgb;
    vars[`--art-lamp-${name}`] = css(mix(unlit, parse(inks[name]), glow));
  }
  vars["--art-cloud"] = css(mix(mix(low, [255, 255, 255], 0.55 * (1 - glow * 0.7)), mid, weather === "clear" || weather === "hot" ? 0 : 0.35));
  return { scene: vars, rider };
}
