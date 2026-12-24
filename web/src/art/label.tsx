/* The printed matchbox label behind each dish: colour field, backdrop, frame. */
import { Dots, INK, Line, oval } from "./parts";

export type Backdrop = "rays" | "scallop" | "zigzag" | "arch";

const MIDDLE = 120;
const round = (n: number) => Math.round(n * 10) / 10;
const spot = (angle: number, far: number) => `${round(MIDDLE + Math.cos(angle) * far)} ${round(MIDDLE + Math.sin(angle) * far)}`;
const turns = (count: number) => Array.from({ length: count }, (_, i) => (i * Math.PI * 2) / count);

// Every ray stops at the inside of the frame, so nothing needs a clip path (and its unique id).
const toEdge = (angle: number) => 104 / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
const rays = turns(16).map((a) => `M120 120L${spot(a, toEdge(a))}L${spot(a + Math.PI / 16, toEdge(a + Math.PI / 16))}Z`).join("");

const scallop = `M${spot(-Math.PI / 20, 92)}${turns(20).map((a) => `A15 15 0 0 1 ${spot(a + Math.PI / 20, 92)}`).join("")}Z`;
const zigzag = `M${turns(24).map((a) => `${spot(a, 102)}L${spot(a + Math.PI / 24, 86)}`).join("L")}Z`;
const ring = (count: number, far: number) =>
  turns(count).map((a): [number, number] => [round(MIDDLE + Math.cos(a) * far), round(MIDDLE + Math.sin(a) * far)]);
const arch = "M30 224V112Q30 92 46 88Q46 66 68 62Q72 40 96 42Q104 28 120 18Q136 28 144 42Q168 40 172 62Q194 66 194 88Q210 92 210 112V224Z";

function Behind({ kind, mark }: { kind: Backdrop; mark: string }) {
  if (kind === "rays") return <path d={rays} fill={mark} />;
  if (kind === "arch") return <><path d={arch} fill={mark} /><Line d={arch} color={INK} w={2.5} /></>;
  if (kind === "zigzag") return <><path d={zigzag} fill={mark} /><Dots at={ring(36, 79)} r={2} fill="var(--art-white)" /></>;
  return <><path d={scallop} fill={mark} /><Dots at={ring(40, 88)} r={2} fill={INK} /></>;
}

// Frame: a band of colour with a row of painted beads, and a fan in each corner.
const steps = Array.from({ length: 11 }, (_, i) => 20 + i * 20);
const beads = steps.flatMap((n): [number, number][] => [[n, 7], [n, 233], [7, n], [233, n]]);
const corner = (x: number, y: number) => oval(x, y, 19);

export function Printed({ field, mark, frame, backdrop }: { field: string; mark: string; frame: string; backdrop: Backdrop }) {
  return (
    <>
      <path d="M0 0H240V240H0Z" fill={frame} />
      <path d="M14 14H226V226H14Z" fill={field} />
      <Behind kind={backdrop} mark={mark} />
      <path d={corner(14, 14) + corner(226, 14) + corner(14, 226) + corner(226, 226)} fill={frame} stroke={INK} strokeWidth="2.5" />
      <path d="M0 0H240V240H0ZM14 14V226H226V14Z" fill={frame} />
      <path d="M14 14H226V226H14Z" fill="none" stroke={INK} strokeWidth="2.5" />
      <Dots at={beads} r={2.6} fill={field === frame ? INK : field} />
    </>
  );
}
