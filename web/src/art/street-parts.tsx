/* The people, animals and vehicles of the street, and its signwriting. Feet and wheels sit on y = 0. */
import { At, CHILLI, Dots, GREEN, HALDI, INK, Line, oval, RANI, Shape, SKY, Tube, WHITE } from "./parts";

export const LEAFY = "var(--art-leaf)";
export const STEELY = "var(--art-steel)";
export const MINT = "var(--art-mint)";
export const ORANGE = "var(--art-orange)";
export const WOOD = "var(--art-wood)";
export const SKIN = "var(--art-skin)";
export const SKIN2 = "var(--art-skin2)";
export const WINDOW = "var(--art-window)";
export const LAMP = "var(--art-lamp-haldi)";

// Brush strokes for each letter, in a box 10 wide and 14 tall: [width, strokes].
const letters: Record<string, [number, string]> = {
  A: [10, "M0 14L5 0L10 14M2 9H8"], B: [9, "M0 0V14H5Q9 14 9 10.5T5 7H0H4Q8 7 8 3.5T4 0Z"], C: [9, "M9 3Q8 0 5 0Q0 0 0 7T5 14Q8 14 9 11"],
  D: [10, "M0 0V14H4Q10 14 10 7T4 0Z"], E: [8, "M8 0H0V14H8M0 7H6"], H: [9, "M0 0V14M9 0V14M0 7H9"], I: [1, "M.5 0V14"], K: [9, "M0 0V14M9 0L0 8M3 6L9 14"],
  L: [7, "M0 0V14H7"], M: [11, "M0 14V0L5.5 9L11 0V14"], N: [9, "M0 14V0L9 14V0"], O: [10, "M5 0Q10 0 10 7T5 14T0 7T5 0Z"], P: [9, "M0 14V0H4Q9 0 9 4T4 8H0"],
  R: [9, "M0 14V0H4Q9 0 9 4T4 8H0M4 8L9 14"], S: [9, "M9 3Q8 0 5 0Q0 0 0 3.5T5 7T9 10.5T5 14Q1 14 0 11"], T: [10, "M0 0H10M5 0V14"],
  "7": [8, "M0 0H8L3 14"], "&": [9, "M9 14L2 4Q2 0 5 0T7 4Q0 8 0 11T4 14Q8 13 9 8"],
  "चाय": [36, "M0 0H36M12 0V14M2 5H12M5 5Q3 11 8 11Q11 11 12 8M19 0V14M33 0V14M24 1Q30 3 27 6Q23 7 24 10Q27 13 33 9"],
};

/** Signwriter's lettering: ink shadow first, then the colour. Centred on x. */
export function Lettering({ text, x, y, size, color = LAMP, shadow = INK }: { text: string; x: number; y: number; size: number; color?: string; shadow?: string }) {
  const marks = letters[text] ? [text] : [...text];
  const gap = 4.5;
  const width = marks.reduce((sum, m) => sum + letters[m]![0] + gap, -gap);
  let left = -width / 2;
  const drawn = marks.map((m, i) => {
    const [wide, d] = letters[m]!;
    const place = `translate(${left} ${i % 2 ? 0.4 : -0.3})`;
    left += wide + gap;
    return <path key={i} d={d} transform={place} />;
  });
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`} fill="none" strokeLinecap="square" strokeLinejoin="round">
      <g transform="translate(1.1 1.1)" stroke={shadow} strokeWidth="3.6">{drawn}</g>
      <g stroke={color} strokeWidth="2.7">{drawn}</g>
    </g>
  );
}

export function Umbrella({ x, y, fill, rib }: { x: number; y: number; fill: string; rib: string }) {
  return (
    <At x={x} y={y}>
      <Line d="M0 0V62q0 8 -8 6" w={4} />
      <Shape line={4} fill={fill} d="M-50 8C-46 -26 -20 -36 0 -36S46 -26 50 8Q38 -2 25 8Q12 -2 0 8Q-12 -2 -25 8Q-38 -2 -50 8Z" />
      <Line d="M-25 8Q-22 -22 0 -36Q22 -22 25 8M0 -36V-43" color={rib} w={4} />
    </At>
  );
}

/** Someone out on the street. In the rain they carry an umbrella. */
export function Person({ x, y, wears, trim, sari, umbrella, flip }: { x: number; y: number; wears: string; trim: string; sari?: boolean; umbrella?: boolean; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
      {umbrella && <Umbrella x={18} y={-106} fill={trim} rib={WHITE} />}
      {sari ? (
        <>
          <Line d="M-8 0h8M6 0h8" color={SKIN} w={6} />
          <Shape line={4} fill={wears} d="M-14 -74L-24 -4Q0 4 24 -4L13 -74Z" />
          <Line d="M-22 -14Q0 -6 22 -14" color={trim} w={6} /><Line d="M-4 -12L2 -48M8 -12L8 -40" w={2.5} />
          <Shape line={4} fill={trim} d="M-16 -80Q0 -88 15 -80L18 -46L-20 -26Q-22 -56 -16 -80Z" />
        </>
      ) : (
        <>
          <Tube d="M-7 -36V-4h5M7 -36V-4h5" w={9} fill={WHITE} line={3} />
          <Shape line={4} fill={wears} d="M-14 -80Q0 -88 14 -80L19 -30H-19Z" />
          <Line d="M0 -82V-56" color={trim} w={4} />
        </>
      )}
      <Tube d={umbrella ? "M10 -74L22 -60L18 -70" : "M10 -72L20 -54L30 -62"} w={6} fill={SKIN} line={3} />
      {!umbrella && !sari && <Shape line={3} fill={ORANGE} d="M27 -74h10l-2 14h-6Z" />}
      <Shape line={4} fill={SKIN} d={oval(1, -97, 13, 14)} />
      <path d={sari ? "M13 -104C8 -116 -14 -114 -13 -96C-13 -90 -10 -88 -8 -92Q-8 -102 13 -104Z" : "M14 -101C12 -116 -12 -116 -13 -98L-9 -94Q-8 -102 14 -101Z"} fill={INK} />
      {sari && <><path d={oval(-16, -94, 7)} fill={INK} /><Dots at={[[-20, -100], [-23, -94], [-20, -88]]} r={3} fill={WHITE} /></>}
      <Dots at={[[8, -97]]} r={2} fill={INK} />
    </g>
  );
}

const Wheel = ({ x }: { x: number }) => (
  <At x={x} y={-22}>
    <g className="art-wheel">
      <path d={oval(0, 0, 21)} fill={INK} /><path d={oval(0, 0, 12)} fill={STEELY} />
      <Line d="M0 -11V11M-11 0H11" w={3} /><Dots at={[[0, 0]]} r={4} fill={CHILLI} />
    </g>
  </At>
);

/** The delivery scooter, facing right, about 190 wide and 200 tall. */
export function Scooter({ wet }: { wet: boolean }) {
  return (
    <>
      <path d="M-96 2Q0 -8 100 2Q0 14 -96 2Z" fill={INK} opacity="0.45" />
      <Wheel x={-58} /><Wheel x={66} />
      <g className="art-bob">
        {/* Tiffin on the rack: four steel tiers, each with a painted band. */}
        <Tube d="M-100 -66H-40" w={5} fill={STEELY} line={3} />
        <Tube d="M-92 -70V-142Q-70 -162 -48 -142V-70" w={4} fill={STEELY} line={3} />
        {[RANI, HALDI, SKY, GREEN].map((band, i) => (
          <g key={band}><Shape line={3.5} fill={STEELY} d={`M-90 ${-88 - i * 18}h40v17q-20 5 -40 0Z`} /><Line d={`M-86 ${-79 - i * 18}q16 4 32 0`} color={band} w={6} /></g>
        ))}
        {/* Body: round tail, flat step, tall front shield. */}
        <Shape line={4.5} fill={RANI} d="M-94 -36C-92 -62 -66 -70 -38 -66L-12 -62L-4 -30H32L44 -92Q58 -96 62 -86L66 -46Q88 -46 92 -26Q78 -34 62 -30L50 -14H-24Q-34 -48 -62 -46Q-84 -44 -84 -26Z" />
        <Line d="M-82 -48Q-62 -62 -36 -56" color={HALDI} w={5} /><Dots at={[[-28, -46], [-18, -38], [-26, -30]]} r={4} fill={HALDI} />
        <Line d="M50 -84L56 -40" color={HALDI} w={5} /><Line d="M-20 -22H46" w={4} />
        <Shape line={4} fill={INK} d="M-46 -72Q-20 -82 6 -72L2 -62H-42Z" />
        <Tube d="M46 -92L38 -118L24 -116" w={5} fill={STEELY} line={3} />
        <Shape line={3.5} fill={LAMP} d="M46 -112Q62 -114 62 -102T46 -92Z" />
        <path d="M60 -106L226 -14Q236 0 206 4H132Z" fill={LAMP} opacity="calc(var(--art-glow) * .32)" />
        {/* Rider */}
        <Tube d="M-18 -76L18 -72L22 -28" w={15} fill={INK} line={0} /><Tube d="M-16 -78L18 -74L20 -30" w={12} fill={SKY} line={3.5} />
        <Shape line={4} fill={WHITE} d="M10 -30H34Q36 -22 30 -20H10Z" />
        <Shape line={4.5} fill={GREEN} d="M-36 -74C-40 -108 -30 -140 -8 -144C10 -142 12 -118 6 -74Z" />
        <Line d="M-30 -96Q-12 -90 6 -96" color={HALDI} w={6} />
        <Tube d="M-6 -130L10 -108L32 -116" w={10} fill={GREEN} line={3.5} /><Tube d="M22 -113L33 -117" w={8} fill={SKIN} line={3} />
        <Shape line={4} fill={SKIN} d="M-14 -152C-14 -170 18 -170 18 -154C18 -140 6 -138 -2 -140Q-14 -142 -14 -152Z" />
        <Shape line={4.5} fill={HALDI} d="M-24 -156C-26 -188 20 -192 22 -164L30 -160L22 -157L4 -160Q-4 -150 -16 -146Q-24 -148 -24 -156Z" />
        <Line d="M-12 -178Q0 -188 12 -178" color={CHILLI} w={6} /><Dots at={[[11, -152]]} r={2.2} fill={INK} /><Line d="M8 -145q5 2 8 -1" w={2.5} />
        {wet && <Shape line={4} fill={CHILLI} d="M-38 -76C-56 -86 -52 -132 -14 -146C-20 -118 -18 -90 -8 -70Z" />}
      </g>
    </>
  );
}

/** Autorickshaw, facing left, about 220 wide. */
export function Auto() {
  return (
    <>
      <path d="M-116 2Q0 -8 112 2Q0 12 -116 2Z" fill={INK} opacity="0.45" />
      <Wheel x={-76} /><Wheel x={64} />
      <g className="art-bob">
        <path d="M-72 -128H70V-56H-84Z" fill={WINDOW} /><Tube d="M-62 -58L-46 -84" w={5} fill={STEELY} line={3} />
        <Shape line={4} fill={SKIN2} d={oval(-22, -98, 13, 14)} /><path d="M-36 -100C-38 -120 -6 -120 -8 -98L-12 -106H-30Z" fill={INK} /><Shape line={4} fill={ORANGE} d="M-42 -56Q-42 -84 -22 -84T0 -56Z" /><Tube d="M-26 -74L-48 -72" w={7} fill={SKIN2} line={3} />
        <Shape line={4.5} fill={GREEN} d="M-108 -34C-108 -58 -92 -62 -84 -64H94Q106 -62 104 -26H88C86 -56 42 -56 40 -22H-52C-54 -52 -94 -54 -100 -26Z" />
        <Line d="M-46 -46H34" color={HALDI} w={6} /><Line d="M-44 -34q8 -8 16 0t16 0t16 0t16 0t16 0" color={WHITE} w={3.5} />
        <Shape line={4.5} fill={HALDI} d="M-96 -122C-80 -150 60 -154 94 -132Q106 -120 104 -62H78V-116H-76L-90 -62H-98Z" />
        <Tube d="M12 -118V-62" w={4} fill={HALDI} line={3} /><Line d="M-70 -132Q0 -146 80 -128" color={CHILLI} w={5} />
        <Shape line={3.5} fill={LAMP} d={oval(-102, -48, 8)} /><path d="M-106 -52L-216 -8Q-224 4 -196 6H-140Z" fill={LAMP} opacity="calc(var(--art-glow) * .32)" />
        <Dots at={[[-14, -140], [6, -141], [26, -140], [46, -137]]} r={3.5} fill={WHITE} />
      </g>
    </>
  );
}

/** A white cow with painted horns, facing left. */
export function Cow() {
  return (
    <>
      <path d="M-70 2Q0 -6 72 2Q0 10 -70 2Z" fill={INK} opacity="0.4" />
      <g className="art-tail"><Tube d="M64 -76Q80 -60 72 -30" w={5} fill={WHITE} line={3} /><Shape line={3} fill={INK} d="M68 -34h9l2 16l-8 4l-6 -6Z" /></g>
      <Tube d="M34 -44V-4M56 -50V-4M-22 -44V-4M-40 -44V-4" w={11} fill={WHITE} line={3.5} /><Line d="M31 -2h7M53 -2h7M-25 -2h7M-43 -2h7" w={8} />
      <Shape line={4.5} fill={WHITE} d="M-52 -76C-44 -104 -28 -104 -14 -92C16 -96 46 -98 62 -88C74 -76 68 -40 56 -36C30 -26 -10 -28 -40 -34C-54 -42 -58 -60 -52 -76Z" />
      <path d="M6 -92C28 -96 42 -84 34 -70C22 -58 0 -70 6 -92Z" fill={WOOD} /><path d="M44 -46Q62 -58 66 -64Q66 -44 56 -38Z" fill={WOOD} />
      <g className="art-nod">
        <Tube d="M-70 -108Q-80 -124 -70 -134" w={6} fill={CHILLI} line={3} /><Tube d="M-54 -108Q-46 -124 -54 -134" w={6} fill={SKY} line={3} />
        <Shape line={4.5} fill={WHITE} d="M-52 -106L-38 -72L-50 -58L-64 -70C-74 -58 -90 -58 -92 -68C-92 -80 -80 -90 -76 -102Q-64 -114 -52 -106Z" />
        <Shape line={3.5} fill={WHITE} d="M-50 -100Q-34 -106 -30 -96Q-38 -88 -52 -92Z" /><path d="M-92 -68C-92 -76 -84 -80 -78 -74C-72 -66 -78 -60 -84 -60Q-92 -60 -92 -68Z" fill={RANI} />
        <Dots at={[[-70, -92]]} r={3.2} fill={INK} /><Dots at={[[-86, -70]]} r={2} fill={INK} /><Dots at={[[-66, -104]]} r={4} fill={CHILLI} />
      </g>
      <Line d="M-54 -62Q-42 -48 -34 -66" color={HALDI} w={7} /><Shape line={3} fill={HALDI} d="M-52 -54h12l3 12h-18Z" />
    </>
  );
}

/** A street dog, sitting, facing right. On hot days it lies down. */
export function Dog({ asleep }: { asleep: boolean }) {
  if (asleep)
    return (
      <><Shape line={4} fill={ORANGE} d="M-40 0C-44 -26 -10 -32 8 -22C14 -34 34 -34 38 -20Q48 -16 46 -8Q34 0 20 -2Z" /><path d="M14 -24Q10 -8 20 -8L24 -26Z" fill={WOOD} /><Line d="M28 -16h7M-38 -4Q-54 -4 -52 -16" w={3.5} /></>
    );
  return (
    <>
      <g className="art-wag"><Tube d="M-22 -8Q-42 -14 -38 -32" w={5} fill={ORANGE} line={3} /></g>
      <Shape line={4} fill={ORANGE} d="M-26 0C-32 -26 -8 -36 -2 -52L22 -48C24 -30 20 -16 22 0H10L6 -14L0 0Z" />
      <Shape line={4} fill={ORANGE} d="M-8 -54C-8 -74 14 -78 22 -68L38 -60Q40 -50 28 -48C14 -40 -6 -42 -8 -54Z" /><path d="M-6 -70Q-18 -58 -10 -46Q0 -50 2 -66Z" fill={WOOD} stroke={INK} strokeWidth="3" />
      <Dots at={[[16, -62]]} r={2.6} fill={INK} /><Dots at={[[37, -58]]} r={4} fill={INK} /><Line d="M0 -40Q10 -36 20 -40" color={CHILLI} w={5} />
    </>
  );
}
