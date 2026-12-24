/* Small drawing tools and the kitchen parts that the dishes share. */
import type { ReactNode } from "react";

export const INK = "var(--art-ink)";
export const HALDI = "var(--art-haldi)";
export const RANI = "var(--art-rani)";
export const GREEN = "var(--art-green)";
export const SKY = "var(--art-sky)";
export const CHILLI = "var(--art-chilli)";
export const WHITE = "var(--art-white)";
// The food needs a few in-between inks that the page itself does not.
export const FRIED = "#f0901c";
export const CRUST = "#b4501a";
export const COCOA = "#5a2018";
export const LEAF = "#62b035";
export const BUTTER = "#fff0b8";
export const STEEL = "#cfdbe4";

type Point = [x: number, y: number];

export const oval = (x: number, y: number, rx: number, ry = rx) =>
  `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`;

/** Points spread evenly over an oval, like seeds on a sunflower. Same input, same picture. */
export function scatter(count: number, x: number, y: number, rx: number, ry: number, turn = 0): Point[] {
  return Array.from({ length: count }, (_, i) => {
    const far = Math.sqrt((i + 0.5) / count);
    const angle = i * 2.4 + turn;
    return [Math.round(x + Math.cos(angle) * far * rx), Math.round(y + Math.sin(angle) * far * ry)];
  });
}

/** Points along the front (lower) edge of an oval, for bands painted on pots. */
export const frontEdge = (count: number, x: number, y: number, rx: number, ry: number): Point[] =>
  Array.from({ length: count }, (_, i) => {
    const angle = (Math.PI * (i + 0.5)) / count;
    return [Math.round(x + Math.cos(angle) * rx), Math.round(y + Math.sin(angle) * ry)];
  });

/** A flat colour with an ink outline. The colour sits a little off the line, as on a cheap label press. */
export function Shape({ d, fill, line = 4 }: { d: string; fill: string; line?: number }) {
  return (
    <>
      <path d={d} fill={fill} transform="translate(3 2)" />
      <path d={d} fill="none" stroke={INK} strokeWidth={line} strokeLinejoin="round" strokeLinecap="round" />
    </>
  );
}

/** A line drawn with a brush. */
export function Line({ d, color = INK, w = 3 }: { d: string; color?: string; w?: number }) {
  return <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;
}

/** A thick line with an ink outline: noodles, bones, handles, crab legs. */
export function Tube({ d, w, fill, line = 3.5 }: { d: string; w: number; fill: string; line?: number }) {
  return (
    <>
      <Line d={d} w={w + line * 2} />
      <Line d={d} w={w} color={fill} />
    </>
  );
}

export function Dots({ at, r = 3, fill }: { at: Point[]; r?: number; fill: string }) {
  return <path d={at.map(([x, y]) => oval(x, y, r)).join("")} fill={fill} />;
}

/** Many short strokes in one path: rice, sev, cumin. */
export function Grains({ at, size = 7, w = 3, color }: { at: Point[]; size?: number; w?: number; color: string }) {
  const d = at.map(([x, y], i) => {
    const angle = i * 1.9;
    return `M${x} ${y}l${(Math.cos(angle) * size).toFixed(1)} ${(Math.sin(angle) * size * 0.7).toFixed(1)}`;
  });
  return <Line d={d.join("")} w={w} color={color} />;
}

/** Moves, turns and scales whatever is drawn around 0,0. */
export function At({ x, y, turn = 0, size = 1, children }: { x: number; y: number; turn?: number; size?: number; children: ReactNode }) {
  return <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}>{children}</g>;
}

// ---- things to serve on -------------------------------------------------

type BowlProps = { x?: number; y?: number; r?: number; deep?: number; fill: string; band?: string; food: string; children?: ReactNode };

export function Bowl({ x = 120, y = 124, r = 84, deep = 72, fill, band = HALDI, food, children }: BowlProps) {
  const flat = r * 0.3;
  const line = r > 45 ? 4.5 : 3.5;
  const bottom = y + deep;
  return (
    <>
      <Shape line={line} fill={fill} d={`M${x - r * 0.4} ${bottom - 6}l-4 12h${r * 0.8 + 8}l-4 -12Z`} />
      <Shape line={line} fill={fill} d={`M${x - r} ${y}C${x - r} ${y + deep * 0.8} ${x - r * 0.55} ${bottom} ${x - r * 0.4} ${bottom}H${x + r * 0.4}C${x + r * 0.55} ${bottom} ${x + r} ${y + deep * 0.8} ${x + r} ${y}Z`} />
      <Dots at={frontEdge(r > 45 ? 11 : 6, x, y + deep * 0.3, r * 0.86, flat)} r={r * 0.05} fill={band} />
      {r > 45 && <Line d={`M${x + r * 0.42} ${bottom - 9}Q${x + r * 0.72} ${bottom - 18} ${x + r * 0.84} ${y + deep * 0.52}M${x + r * 0.3} ${bottom - 8}l6 -2`} w={2.5} />}
      <Shape line={line} fill={fill} d={oval(x, y, r, flat)} />
      <path d={oval(x + 1, y + 1, r * 0.88, flat * 0.82)} fill={food} stroke={INK} strokeWidth={line * 0.6} />
      {children}
    </>
  );
}

export function Plate({ x = 120, y = 172, r = 100, fill = WHITE, rim = SKY }: { x?: number; y?: number; r?: number; fill?: string; rim?: string }) {
  const flat = r * 0.27;
  return (
    <>
      <Shape line={4.5} fill={rim} d={`M${x - r} ${y}C${x - r * 0.9} ${y + flat * 1.55} ${x + r * 0.9} ${y + flat * 1.55} ${x + r} ${y}Z`} />
      <Shape line={4.5} fill={fill} d={oval(x, y, r, flat)} />
      <path d={oval(x, y, r * 0.8, flat * 0.74)} fill="none" stroke={rim} strokeWidth="3" strokeDasharray="1 8" strokeLinecap="round" />
    </>
  );
}

/** Banana leaf, laid across the label. */
export function BananaLeaf({ y = 170 }: { y?: number }) {
  return (
    <At x={0} y={y - 170}>
      <Shape line={4.5} fill={GREEN} d="M14 176C40 128 96 120 150 122C192 124 220 138 228 152C226 176 196 208 132 212C84 214 36 206 14 176Z" />
      <Line color={LEAF} w={4} d="M20 176C80 166 160 160 224 153" />
      <Line color={LEAF} w={2.5} d="M58 170L78 134M96 165L112 128M136 161L150 126M174 157L186 131M58 172L84 206M96 168L126 208M136 164L164 204M174 160L196 188" />
    </At>
  );
}

/** Round clay or metal pot with a narrow neck. Rice and curry sit in its mouth. */
export function Handi({ fill, band, food, children }: { fill: string; band: string; food: string; children?: ReactNode }) {
  return (
    <>
      <Shape line={4.5} fill={fill} d="M58 112C12 138 24 206 84 212H156C216 206 228 138 182 112Z" />
      <Line color={band} w={5} d="M32 158Q120 190 208 158" />
      <Line color={band} w={5} d="M44 160l11 13l11 -7l11 13l11 -9l11 13l11 -10l10 11l10 -11l11 10l11 -13l11 9l11 -13l11 7l11 -13" />
      <Line w={2.5} d="M170 202Q204 192 208 168M158 205l6 -1M186 188l8 -8" />
      <Shape line={4.5} fill={fill} d={oval(120, 110, 74, 21)} />
      <path d={oval(121, 111, 64, 16)} fill={food} stroke={INK} strokeWidth="3" />
      {children}
    </>
  );
}

// ---- food ---------------------------------------------------------------

/** A heap of rice with a lumpy edge. `y` is where it sits. */
export function Rice({ x = 120, y = 122, w = 64, h = 58, fill = WHITE, grain = HALDI, grain2 = STEEL }: { x?: number; y?: number; w?: number; h?: number; fill?: string; grain?: string; grain2?: string }) {
  const heap = `M${x - w} ${y}q${-w * 0.02} ${-h * 0.3} ${w * 0.16} ${-h * 0.38}q${-w * 0.02} ${-h * 0.32} ${w * 0.28} ${-h * 0.34}q${w * 0.1} ${-h * 0.3} ${w * 0.42} ${-h * 0.28}q${w * 0.34} ${-h * 0.06} ${w * 0.46} ${h * 0.2}q${w * 0.32} ${h * 0.02} ${w * 0.36} ${h * 0.36}q${w * 0.32} ${h * 0.1} ${w * 0.32} ${h * 0.44}q${-w} ${w * 0.4} ${-w * 2} 0Z`;
  return (
    <>
      <Shape d={heap} fill={fill} />
      <Grains at={scatter(22, x, y - h * 0.32, w * 0.78, h * 0.5)} color={grain} />
      <Grains at={scatter(20, x, y - h * 0.32, w * 0.74, h * 0.48, 1)} color={grain2} w={2.5} />
    </>
  );
}

export function Herb({ x, y, turn = 0, size = 1 }: { x: number; y: number; turn?: number; size?: number }) {
  return (
    <At x={x} y={y} turn={turn} size={size}>
      <path d="M0 14C-3 6 -14 9 -15 1C-21 -4 -12 -11 -8 -8C-8 -18 6 -19 7 -9C14 -13 21 -4 15 1C14 9 4 6 1 14Z" fill={LEAF} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <Line d="M0 12V-6M0 4L-8 -1M0 4L8 -1" w={2} />
    </At>
  );
}

/** Curry leaf or mint leaf. */
export function SmallLeaf({ x, y, turn = 0, size = 1 }: { x: number; y: number; turn?: number; size?: number }) {
  return (
    <At x={x} y={y} turn={turn} size={size}>
      <path d="M-14 0Q0 -11 15 0Q0 11 -14 0Z" fill={GREEN} stroke={INK} strokeWidth="2.5" />
      <Line d="M-12 0H8" color={LEAF} w={2} />
    </At>
  );
}

export function LemonSlice({ x, y, size = 1, turn = 0 }: { x: number; y: number; size?: number; turn?: number }) {
  return (
    <At x={x} y={y} size={size} turn={turn}>
      <Shape d={oval(0, 0, 18)} fill={HALDI} />
      <path d={oval(1, 1, 12)} fill={BUTTER} />
      <Line d="M1 -10V12M-9 -5L11 7M-9 7L11 -5" color={HALDI} w={2.5} />
    </At>
  );
}

export function LemonWedge({ x, y, size = 1, turn = 0 }: { x: number; y: number; size?: number; turn?: number }) {
  return (
    <At x={x} y={y} size={size} turn={turn}>
      <Shape d="M-22 -6Q0 -14 22 -6Q16 16 0 16Q-16 16 -22 -6Z" fill={HALDI} />
      <path d="M-15 -4Q0 -9 16 -4Q11 9 1 9Q-10 9 -15 -4Z" fill={BUTTER} />
      <Line d="M1 8L-6 -5M1 8L8 -5" color={HALDI} w={2.5} />
    </At>
  );
}

export function RedChilli({ x, y, size = 1, turn = 0, fill = CHILLI }: { x: number; y: number; size?: number; turn?: number; fill?: string }) {
  return (
    <At x={x} y={y} size={size} turn={turn}>
      <Shape line={3.5} d="M-20 -5C-10 -12 14 -8 26 10C8 10 -16 10 -20 -5Z" fill={fill} />
      <Tube d="M-21 -4l-9 -7" w={2} fill={LEAF} line={2.5} />
      <Line d="M-11 -4Q2 -4 9 1" color={WHITE} w={2.5} />
    </At>
  );
}

/** A cube seen from the corner: paneer, butter, brownie. */
export function Cube({ x, y, size = 1, turn = 0, top = WHITE, left = BUTTER, right = HALDI }: { x: number; y: number; size?: number; turn?: number; top?: string; left?: string; right?: string }) {
  return (
    <At x={x} y={y} size={size} turn={turn}>
      <path d="M-20 -8L0 2V24L-20 14Z" fill={left} />
      <path d="M20 -8L0 2V24L20 14Z" fill={right} />
      <path d="M-20 -8L0 -18L20 -8L0 2Z" fill={top} />
      <Line d="M-20 -8L0 -18L20 -8V14L0 24L-20 14ZL0 2L20 -8M0 2V24" w={3.5} />
    </At>
  );
}

export function EggHalf({ x, y, size = 1, turn = 0 }: { x: number; y: number; size?: number; turn?: number }) {
  return (
    <At x={x} y={y} size={size} turn={turn}>
      <Shape d="M-25 2C-24 -14 -6 -20 8 -17C22 -14 28 -4 25 6C20 20 -22 20 -25 2Z" fill={WHITE} />
      <path d={oval(4, 1, 12, 10)} fill={HALDI} stroke={INK} strokeWidth="2.5" />
      <Line d="M-2 -2Q0 -5 4 -5" color={WHITE} w={2.5} />
    </At>
  );
}

export function Drumstick({ x, y, size = 1, turn = 0, fill = CRUST }: { x: number; y: number; size?: number; turn?: number; fill?: string }) {
  return (
    <At x={x} y={y} size={size} turn={turn}>
      <Tube d="M0 -6L4 -40M4 -40l-6 -5M4 -40l7 -4" w={7} fill={WHITE} />
      <Shape d="M-5 -14C-30 -4 -40 30 -16 44C10 56 38 38 30 14C26 0 14 -12 8 -15Z" fill={fill} />
      <Line d="M-22 18Q-22 4 -10 -2" color={HALDI} w={4} />
      <Line d="M10 38Q22 32 23 18M-4 26l7 4M6 12l6 4M-8 38l6 1" w={2.5} />
    </At>
  );
}

export function Prawn({ x, y, size = 1, turn = 0 }: { x: number; y: number; size?: number; turn?: number }) {
  return (
    <At x={x} y={y} size={size} turn={turn}>
      <Shape fill={CHILLI} d="M14 26L4 44L20 40L30 48L30 30Z" />
      <Shape fill={FRIED} d="M-34 10C-40 -22 -12 -42 14 -34C44 -26 46 12 26 34C20 36 14 32 12 26C22 10 18 -6 4 -8C-8 -8 -12 2 -14 12C-20 20 -32 18 -34 10Z" />
      <Line d="M-12 -34L-8 -12M8 -35L4 -10M28 -26L13 -4M39 -6L18 7M37 14L18 20" w={3} />
      <Line d="M-31 14C-46 20 -52 6 -48 -6M-28 16C-36 32 -50 28 -54 20" w={2.5} />
      <Dots at={[[-25, 4]]} r={3.5} fill={INK} />
    </At>
  );
}

/** A round fried or syrupy ball with a painted highlight. */
export function Ball({ x, y, r, fill, shine = WHITE }: { x: number; y: number; r: number; fill: string; shine?: string }) {
  return (
    <>
      <Shape d={oval(x, y, r)} fill={fill} />
      <Line d={`M${x - r * 0.6} ${y - r * 0.1}Q${x - r * 0.5} ${y - r * 0.6} ${x - r * 0.05} ${y - r * 0.64}`} color={shine} w={r * 0.17} />
      <Line d={`M${x + r * 0.2} ${y + r * 0.72}Q${x + r * 0.66} ${y + r * 0.5} ${x + r * 0.7} ${y + r * 0.05}M${x + r * 0.2} ${y + r * 0.46}Q${x + r * 0.42} ${y + r * 0.34} ${x + r * 0.46} ${y + r * 0.1}`} w={2.2} />
    </>
  );
}

export function Cream({ x = 120, y = 126, size = 1 }: { x?: number; y?: number; size?: number }) {
  return (
    <At x={x} y={y} size={size}>
      <Line color={WHITE} w={6} d="M-46 2C-30 -14 34 -14 38 0C40 12 -20 14 -20 3C-20 -5 14 -5 14 1" />
    </At>
  );
}

/** Three brush curls above hot food. */
export function Curls({ x = 120, y = 50, color = WHITE }: { x?: number; y?: number; color?: string }) {
  const curl = (dx: number, dy: number) => `M${x + dx} ${y + dy}c-9 -8 9 -14 0 -24c-5 -6 -2 -11 3 -12`;
  return <Line d={curl(-26, 4) + curl(0, -2) + curl(26, 4)} color={color} w={5} />;
}

export function Chopsticks({ d }: { d: string }) {
  return <Tube d={d} w={5} fill={CHILLI} line={3} />;
}
