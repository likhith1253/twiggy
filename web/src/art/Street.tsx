import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { grade, type Weather } from "./grading";
import { At, Ball, CHILLI, Dots, GREEN, HALDI, INK, Line, oval, RANI, scatter, Shape, SKY, Tube, WHITE } from "./parts";
import { Auto, Cow, Dog, LAMP, LEAFY, Lettering, MINT, ORANGE, Person, Scooter, STEELY, WINDOW, WOOD } from "./street-parts";
import { useAwake } from "./useAwake";

/*
 * The scene is a 1600 x 600 "stage" that covers its box, like object-fit: cover, and stands on the bottom edge.
 * A phone strip sees x 260 to 1340, so the restaurant door and the home door both stay inside that.
 * Each moving thing is its own <svg>, so the browser slides ready-made pictures instead of repainting.
 */
const Layer = ({ className = "", children }: { className?: string; children: ReactNode }) => (
  <svg className={`art-layer ${className}`} viewBox="0 0 1600 600">{children}</svg>
);

/** A small drawing of its own at x, y, so that only it is redrawn when it moves. */
const Spot = ({ x, y, size = 1, children }: { x: number; y: number; size?: number; children: ReactNode }) => (
  <svg className="art-spot" viewBox="-110 -150 220 160" style={{ left: `${(x - 110 * size) / 16}%`, top: `${(y - 150 * size) / 6}%`, width: `${13.75 * size}%` }}>{children}</svg>
);

const RIDE_MS = 1800;
const START = 470;
const END = 1088;

// ---- far away -----------------------------------------------------------

function Sky({ hour, hot, wet }: { hour: number; hot: boolean; wet: boolean }) {
  const day = (hour - 6) / 12.6; // 0 at sunrise, 1 at sunset
  const sunUp = day > -0.04 && day < 1.04;
  const lowSun = day < 0.15 || day > 0.85; // pale disc, so it stands out from an orange sky
  const x = sunUp ? 330 + day * 940 : 1010;
  const y = sunUp ? 178 - Math.sin(Math.max(0, Math.min(1, day)) * Math.PI) * 78 : 104;
  return (
    <>
      <Layer>
        <path d="M-80 0H1680V600H-80Z" fill="var(--art-top)" />
        <path d="M-80 128Q200 96 500 122T1100 112T1680 128V600H-80Z" fill="var(--art-mid)" />
        <path d="M-80 232Q300 196 700 226T1300 214T1680 232V600H-80Z" fill="var(--art-low)" />
        {/* Halftone where the two sky inks meet. */}
        <Dots at={Array.from({ length: 74 }, (_, i): [number, number] => [i * 22 - 10, 106 + Math.sin(i / 6) * 9 + (i % 2) * 11])} r={3.4} fill="var(--art-mid)" />
        <Dots at={Array.from({ length: 74 }, (_, i): [number, number] => [i * 22 - 10, 203 + Math.sin(i / 5) * 9 + (i % 2) * 11])} r={3.4} fill="var(--art-low)" />
        {!sunUp && !wet && <g className="art-stars">{scatter(46, 800, 90, 860, 100).map(([a, b], i) => <path key={i} d={`M${a} ${b! - 5}l1.6 3.4l3.4 1.6l-3.4 1.6l-1.6 3.4l-1.6 -3.4l-3.4 -1.6l3.4 -1.6Z`} fill={i % 4 ? "#fff" : "#ffc21a"} />)}</g>}
      </Layer>
      {!wet && <svg className="art-sun" viewBox="-100 -100 200 200" style={{ left: `${(x - 100) / 16}%`, top: `${(y - 100) / 6}%` }}>
        {sunUp ? (
          <>
            <g className="art-turn">{Array.from({ length: 16 }, (_, i) => <path key={i} transform={`rotate(${i * 22.5})`} d={i % 2 ? "M-6 -56L0 -74L6 -56Z" : `M-8 -56L0 ${hot ? -98 : -86}L8 -56Z`} fill="var(--art-lamp-haldi)" />)}</g>
            <path d={oval(0, 0, 50)} fill={hot || lowSun ? "#fff" : "#ffd84a"} /><path d={oval(0, 0, 41)} fill={lowSun ? "#ffee9e" : hot ? "#ffd84a" : "#ffc21a"} />
          </>
        ) : (
          <><path d="M16 -48A50 50 0 1 0 46 22A42 42 0 0 1 16 -48Z" fill="#fff3c4" /><Dots at={[[-18, 6], [-6, 26], [-22, -14]]} r={4} fill="#f2d98a" /></>
        )}
      </svg>}
    </>
  );
}

const Cloud = ({ x, y, size }: { x: number; y: number; size: number }) => (
  <At x={x} y={y} size={size}>
    <path d="M-120 20Q-128 -8 -92 -10Q-84 -44 -48 -34Q-30 -66 8 -46Q44 -62 58 -28Q104 -32 104 2Q128 4 122 20Z" fill="var(--art-cloud)" />
    <Line d="M-92 32H60M-60 42H98M-40 -8q10 -16 28 -8M28 -20q14 -10 26 6" color="var(--art-cloud)" w={5} />
    <Line d="M-70 2q10 -14 26 -8M0 -24q16 -12 28 2M52 -2q10 -10 26 -4" color="var(--art-mid)" w={5} />
  </At>
);

function FarCity() {
  return (
    <Layer className="art-far">
      {/* flats, a gopuram, a domed mosque and a water tower */}
      <path fill="var(--art-far)" d="M-90 600V250H-20V216H60V262H120V600ZM420 600V196H500V170H560V236H640V600ZM1000 600V210H1060V178H1130V240H1190V600ZM1390 600V190H1470V236H1530V206H1690V600Z" />
      <path fill="var(--art-far2)" d="M168 600V310L182 296V262L198 250V216L212 206V172L226 164V132H234L240 116L246 132H254V164L268 172V206L282 216V250L298 262V296L312 310V600Z" />
      <Line color="var(--art-far)" w={5} d="M184 300H296M200 256H280M214 210H266M226 168H254M196 280H284M210 234H270M222 190H258" />
      <path fill="var(--art-far2)" d="M690 600V262H716V150L722 134L728 150V262H750C736 214 776 196 800 170C824 196 864 214 850 262H872V150L878 134L884 150V262H910V600Z" /><Line color="var(--art-far2)" w={4} d="M800 172V150" />
      <path fill="var(--art-far2)" d="M1262 600L1270 226H1250Q1244 160 1300 154Q1356 160 1350 226H1330L1338 600H1322L1316 226H1284L1278 600Z" /><Line color="var(--art-far2)" w={4} d="M1276 300L1324 380M1324 300L1276 380" />
      <g fill="var(--art-window)" opacity="calc(var(--art-glow) * .8)">
        <path d="M-70 270h12v14h-12zM-40 300h12v14h-12zM10 240h12v14h-12zM36 280h12v14h-12zM440 216h12v14h-12zM470 250h12v14h-12zM520 192h12v14h-12zM520 230h12v14h-12zM590 262h12v14h-12zM1076 200h12v14h-12zM1100 240h12v14h-12zM1022 250h12v14h-12zM1410 214h12v14h-12zM1440 250h12v14h-12zM1560 232h12v14h-12zM1610 270h12v14h-12z" />
      </g>
    </Layer>
  );
}

// ---- the row of shops ---------------------------------------------------

/** A window with shutters. It glows after dark. */
const Window = ({ x, y, w = 44, h = 56, shutter }: { x: number; y: number; w?: number; h?: number; shutter: string }) => (
  <>
    <Shape line={4} fill={WINDOW} d={`M${x} ${y}h${w}v${h}h${-w}Z`} />
    <Line d={`M${x + w / 2} ${y}v${h}M${x} ${y + h * 0.38}h${w}`} w={3} />
    <Shape line={4} fill={shutter} d={`M${x} ${y}h-15v${h}h15ZM${x + w} ${y}h15v${h}h-15Z`} />
    <Line d={`M${x - 11} ${y + 12}h7m-7 10h7m-7 10h7m-7 10h7M${x + w + 4} ${y + 12}h7m-7 10h7m-7 10h7m-7 10h7`} w={2} />
  </>
);

/** A striped cloth awning with a scalloped hem. */
function Awning({ x, y, w, a, b }: { x: number; y: number; w: number; a: string; b: string }) {
  const count = Math.round(w / 24);
  const step = w / count;
  const strips = Array.from({ length: count }, (_, i) => ({ left: x + i * step, color: i % 2 ? a : b }));
  return (
    <>
      {strips.map(({ left, color }) => <path key={left} d={`M${left} ${y}h${step}v34a${step / 2} 12 0 0 1 ${-step} 0Z`} fill={color} stroke={INK} strokeWidth="3" />)}
      <Line d={`M${x - 3} ${y}h${w + 6}`} w={5} />
    </>
  );
}

const Box = ({ x, y, w, h, fill }: { x: number; y: number; w: number; h: number; fill: string }) => <Shape line={4.5} fill={fill} d={`M${x} ${y}h${w}v${h}h${-w}Z`} />;
const washing = (x: number, y: number) => (
  <>
    <Line d={`M${x} ${y}Q${x + 62} ${y + 14} ${x + 124} ${y}`} w={2.5} />
    <Shape line={3} fill={CHILLI} d={`M${x + 8} ${y + 3}h26v30h-26Z`} /><Shape line={3} fill={WHITE} d={`M${x + 42} ${y + 6}h34v22l-8 0v18h-18v-18h-8Z`} /><Shape line={3} fill={HALDI} d={`M${x + 84} ${y + 5}h30v38h-30Z`} /><Line d={`M${x + 90} ${y + 34}h18`} color={RANI} w={4} />
  </>
);
const marigolds = (d: string) => <><path d={d} fill="none" stroke={INK} strokeWidth="13" strokeDasharray="0 11" strokeLinecap="round" /><path d={d} fill="none" stroke={ORANGE} strokeWidth="9" strokeDasharray="0 11" strokeLinecap="round" /></>;

function Shops() {
  return (
    <Layer>
      {/* flats on the left */}
      <Box x={-90} y={150} w={250} h={326} fill={SKY} /><path d="M-96 150h262v-16h-262Z" fill={WHITE} stroke={INK} strokeWidth="4" />
      <Window x={-40} y={186} shutter={WHITE} /><Window x={70} y={186} shutter={WHITE} /><Window x={-40} y={300} shutter={WHITE} /><Window x={70} y={300} shutter={WHITE} />
      {washing(10, 262)}<Shape line={4.5} fill={WOOD} d="M20 392h62v84h-62Z" /><Dots at={[[72, 436]]} r={4} fill={HALDI} />

      {/* tea stall under a neem tree */}
      <Tube d="M196 476C206 400 190 340 214 250M204 340L250 280" w={20} fill={WOOD} line={4} />
      <Shape line={4.5} fill={LEAFY} d="M118 262C96 230 124 196 152 200C150 160 206 144 226 170C250 140 310 158 306 196C342 202 344 252 312 262C304 296 250 298 236 278C214 302 164 298 158 276C140 284 124 276 118 262Z" />
      <NeemLeaves />
      <Box x={176} y={372} w={150} h={104} fill={WINDOW} />
      <Shape line={4} fill={HALDI} d="M176 428h150v48h-150Z" /><Line d="M186 440l11 24l11 -24l11 24l11 -24l11 24l11 -24l11 24l11 -24l11 24l11 -24l11 24l11 -24l9 24" color={CHILLI} w={5} />
      <Shape line={4} fill={STEELY} d="M204 428l-6 -26q18 -10 36 0l-6 26Z" /><Tube d="M234 408l14 -8" w={4} fill={STEELY} line={3} /><Dots at={[[216, 392]]} r={5} fill={INK} />
      {[262, 280, 298].map((x) => <Shape key={x} line={3} fill={ORANGE} d={`M${x} 412h12l-2 16h-8Z`} />)}
      <Shape line={4.5} fill={STEELY} d="M160 340L342 326V350L160 374Z" /><Line d="M184 342v24M208 340v24M232 338v24M256 336v24M280 334v23M304 332v22M324 330v20" w={2.5} />
      <Box x={196} y={292} w={112} h={42} fill={GREEN} /><Lettering text="चाय" x={252} y={300} size={1.9} />

      {/* the restaurant: every order starts here */}
      <Box x={346} y={196} w={286} h={280} fill={RANI} />
      <Shape line={4.5} fill={HALDI} d="M336 196v-18h24v-14h24v14h24v-14h24v14h24v-14h24v14h24v-14h24v14h24v-14h24v14h24v-14h24v14h22v18Z" />
      <Shape line={4.5} fill={INK} d="M560 160v-40h56v40M552 120h72l-6 -14h-60Z" /><Line d="M572 130h32" color={STEELY} w={4} />
      <Window x={382} y={214} shutter={MINT} /><Window x={468} y={214} shutter={MINT} /><Window x={554} y={214} shutter={MINT} />
      <Box x={358} y={346} w={262} h={130} fill={WINDOW} />
      <Line d="M376 372h84M376 372v-14M460 372v-14" w={4} /><Shape line={3} fill={ORANGE} d="M390 372q-10 22 0 34q10 -12 0 -34ZM414 372q-10 22 0 34q10 -12 0 -34ZM438 372q-10 22 0 34q10 -12 0 -34Z" />
      {/* the cook */}
      <Shape line={4} fill={WHITE} d="M486 436C484 404 496 396 512 396S540 404 538 436Z" /><Shape line={4} fill="var(--art-skin2)" d={oval(512, 380, 14)} /><Shape line={3.5} fill={WHITE} d="M498 372q-6 -18 14 -18t14 18Z" /><Line d="M505 386q7 4 14 0" w={4} /><Tube d="M490 412L470 424" w={8} fill="var(--art-skin2)" line={3} />
      <Shape line={4.5} fill={GREEN} d="M350 434h210v42h-210Z" /><Line d="M362 446h186" color={HALDI} w={4} /><Dots at={Array.from({ length: 9 }, (_, i): [number, number] => [370 + i * 21, 462])} r={5} fill={HALDI} />
      <Shape line={4} fill={STEELY} d="M398 434q-24 -4 -18 -26h54q6 22 -18 26Z" /><path d="M382 408q25 -14 50 0Z" fill={ORANGE} stroke={INK} strokeWidth="3" /><Shape line={4} fill={CHILLI} d="M452 434l-6 -14h40l-6 14Z" />
      <Shape line={4.5} fill={INK} d="M340 290h298v62h-298Z" /><Line d="M349 299h280v44h-280Z" color={LAMP} w={3} /><Lettering text="DHABA" x={489} y={305} size={2.35} shadow={CHILLI} />
      <Dots at={[[366, 321], [612, 321]]} r={9} fill={RANI} /><Dots at={[[366, 321], [612, 321]]} r={4} fill={LAMP} />

      {/* sweet shop */}
      <Box x={646} y={240} w={172} h={236} fill={MINT} /><Shape line={4.5} fill={CHILLI} d="M640 240v-14h52q8 -30 40 -30t40 30h52v14Z" /><Dots at={[[732, 216]]} r={8} fill={HALDI} />
      <Window x={678} y={254} h={42} shutter={CHILLI} /><Window x={748} y={254} h={42} shutter={CHILLI} />
      <Box x={658} y={386} w={148} h={90} fill={WINDOW} />
      {[[684, 440], [706, 440], [728, 440], [695, 424], [717, 424], [706, 408]].map(([x, y]) => <Ball key={`${x}${y}`} x={x!} y={y!} r={11} fill={ORANGE} />)}
      <Shape line={3} fill={WHITE} d="M752 450l10 -14h30l-10 14Z" /><Shape line={3} fill={RANI} d="M756 434l10 -14h26l-10 14Z" /><Shape line={3} fill={ORANGE} d={oval(776, 404, 14, 10)} />
      <Box x={650} y={452} w={164} h={24} fill={HALDI} /><Line d="M660 464h144" color={RANI} w={5} />
      <Box x={650} y={308} w={164} h={40} fill={HALDI} /><Lettering text="MITHAI" x={732} y={316} size={1.7} color="var(--art-lamp-rani)" />
      <Awning x={650} y={350} w={164} a={CHILLI} b={WHITE} />

      {/* old house with carved windows, tailor below */}
      <Box x={824} y={170} w={168} h={306} fill={HALDI} /><path d="M816 170h184v-14h-184Z" fill={GREEN} stroke={INK} strokeWidth="4" />
      {[850, 924].map((x) => (
        <g key={x}><Shape line={4.5} fill={GREEN} d={`M${x - 8} 288V226Q${x + 22} 172 ${x + 52} 226V288Z`} /><path d={`M${x + 2} 276V232q4 -8 9 -4q2 -14 11 -16q9 2 11 16q5 -4 9 4v44Z`} fill={WINDOW} stroke={INK} strokeWidth="3.5" /><Shape line={4} fill={RANI} d={`M${x - 14} 278h72l-8 18h-56Z`} /></g>
      ))}
      <Line d="M836 310h144" color={CHILLI} w={5} />
      <Box x={840} y={320} w={136} h={36} fill={SKY} /><Lettering text="TAILOR" x={908} y={327} size={1.5} color="var(--art-lamp-white)" />
      <Box x={846} y={366} w={76} h={110} fill={WINDOW} /><Tube d="M866 476l8 -30h24l8 30" w={3} fill={WOOD} line={2.5} /><Shape line={3.5} fill={INK} d="M862 444q-2 -30 22 -28h26v10h-26v18Z" /><Shape line={3} fill={RANI} d="M880 380h26l6 34h-38Z" />
      <Shape line={4.5} fill={WOOD} d="M932 366h40v110h-40Z" /><Line d="M940 376h24v34h-24ZM940 424h24v40h-24Z" w={3} />

      {/* a peepal tree behind the neighbour's wall */}
      <Box x={992} y={396} w={100} h={80} fill={CHILLI} /><Line d="M1000 412h84" color={HALDI} w={5} />
      <Tube d="M1040 400C1046 350 1034 320 1044 268" w={18} fill={WOOD} line={4} /><Line d="M1032 372h20M1031 380h20" color={LAMP} w={4} />
      <Shape line={4.5} fill={GREEN} d="M998 286C980 262 992 236 1016 236C1014 206 1056 194 1070 218C1096 212 1108 246 1094 262C1106 290 1078 308 1058 296C1040 312 1006 306 998 286Z" />
      <Line d="M1014 262q8 -10 18 -4M1046 238q8 -10 18 -2M1062 274q8 -10 18 -4M1030 284q8 -8 16 -2" color={LEAFY} w={5} />

      {/* home */}
      <Box x={1096} y={222} w={220} h={254} fill={SKY} /><Shape line={4.5} fill={WHITE} d="M1088 222v-16h236v16Z" />
      {[1112, 1290].map((x) => <g key={x}><Shape line={3.5} fill={CHILLI} d={`M${x - 12} 190h26l-4 16h-18Z`} /><Shape line={3} fill={LEAFY} d={`M${x} 190q-18 -4 -16 -20q10 2 14 8q2 -14 12 -18q6 14 2 22q8 -4 12 0q-4 10 -20 8Z`} /></g>)}
      <Window x={1134} y={240} shutter={HALDI} /><Window x={1234} y={240} shutter={HALDI} />
      <Shape line={4} fill={WHITE} d="M1104 322h204v12h-204Z" />
      <Window x={1114} y={372} w={34} h={48} shutter={HALDI} />
      <Shape line={4.5} fill={HALDI} d="M1180 476V376Q1216 334 1252 376V476Z" /><path d="M1190 476V382Q1216 352 1242 382V476Z" fill={WINDOW} stroke={INK} strokeWidth="4" />
      <Shape line={4} fill={WHITE} d="M1168 476h96v-8h-96Z" /><Box x={1272} y={384} w={28} h={28} fill={WHITE} /><Lettering text="7" x={1286} y={390} size={1.1} color={CHILLI} shadow="none" />
      {marigolds("M1180 374Q1216 334 1252 374M1184 380v26M1249 380v26")}
      <Shape line={3.5} fill={WHITE} d="M1270 476v-26h34v26ZM1266 450h42v-8h-42Z" /><Shape line={3} fill={LEAFY} d="M1286 442q-20 -10 -14 -28q8 4 12 10q0 -16 10 -20q8 14 0 26q8 -6 12 0q-4 12 -20 12Z" />

      {/* paan kiosk and more flats */}
      <Box x={1448} y={164} w={240} h={312} fill={ORANGE} /><path d="M1440 164h260v-16h-260Z" fill={WHITE} stroke={INK} strokeWidth="4" /><Window x={1496} y={196} shutter={GREEN} /><Window x={1596} y={196} shutter={GREEN} /><Window x={1496} y={300} shutter={GREEN} /><Window x={1596} y={300} shutter={GREEN} />
      <Box x={1334} y={366} w={114} h={92} fill={WINDOW} /><Tube d="M1346 458v18M1436 458v18" w={6} fill={WOOD} line={3} />
      {[1352, 1374, 1396, 1418].map((x, i) => <Shape key={x} line={3} fill={[RANI, HALDI, GREEN, CHILLI][i]!} d={`M${x} 418v-18h14v18Z`} />)}<Shape line={4} fill={GREEN} d="M1330 420h122v40h-122Z" /><Line d="M1344 440q8 -12 16 0t16 0t16 0t16 0t16 0" color={HALDI} w={5} />
      <Shape line={4.5} fill={CHILLI} d="M1322 366l12 -46h114l12 46Z" /><Lettering text="PAAN" x={1391} y={331} size={1.6} />

      {/* poles and their tangle of wires */}
      <Tube d="M640 476V96M612 116H668M618 140H662" w={6} fill={STEELY} line={3.5} /><Tube d="M1326 476V104M1298 124H1354" w={6} fill={STEELY} line={3.5} />
      <Line w={2.5} d="M-90 90Q260 170 612 116Q960 210 1298 124Q1500 170 1690 100M-90 116Q280 190 618 140Q980 224 1300 124M668 116Q1000 180 1354 124M612 116q-12 26 6 24q22 -6 8 20M662 140q14 20 -6 26" />
      {[[452, 146], [472, 143], [1010, 170]].map(([x, y]) => <path key={x} d={`M${x} ${y}q-2 -14 10 -14q2 -8 9 -6l5 4l-5 2q0 10 -9 14l-14 8Z`} fill={INK} />)}
      {/* bunting for no reason at all */}
      {Array.from({ length: 13 }, (_, i) => { const x = 838 + i * 20; const y = 160 + Math.sin((i / 12) * Math.PI) * 26 + i * 3.6; return <path key={i} d={`M${x} ${y}h16l-8 18Z`} fill={[RANI, HALDI, GREEN][i % 3]} stroke={INK} strokeWidth="2.5" />; })}

      {/* pavement, kerb, road */}
      <path d="M-90 476H1690V504H-90Z" fill="var(--art-path)" /><Line d="M-90 476H1690" w={4.5} /><Line d="M-60 490h70M140 494h60M330 488h70M640 492h80M900 488h60M1060 494h90M1300 488h60M1500 492h70" w={2.5} />
      <path d="M-90 504H1690V518H-90Z" fill={HALDI} /><path d="M-90 511H1690" stroke={INK} strokeWidth="14" strokeDasharray="36 36" /><Line d="M-90 504H1690M-90 518H1690" w={3.5} />
      <path d="M-90 520H1690V610H-90Z" fill="var(--art-road)" /><path d="M-90 556H1690" stroke="var(--art-mark)" strokeWidth="6" strokeDasharray="70 60" />
      <Grit />
      {/* light spilling out of doors and shops after dark */}
      <g fill="var(--art-lamp-haldi)" opacity="calc(var(--art-glow) * .5)"><path d="M358 478H620L650 502H330ZM658 478H806L824 502H640ZM846 478H922L932 502H836ZM1190 478H1242L1258 502H1174ZM176 478H326L336 502H160Z" /></g>
    </Layer>
  );
}

/** Leaves on the neem tree. */
const NeemLeaves = () => <Line d="M146 232q8 -12 20 -6M180 196q8 -12 22 -4M236 190q10 -12 24 -2M276 222q10 -12 22 -4M200 246q10 -12 24 -4M252 256q10 -10 22 -2M150 260q10 -8 20 0" color={GREEN} w={5} />;
const Grit = () => <Dots at={scatter(60, 800, 566, 860, 40)} r={1.8} fill={INK} />;

/** Wet road: each lamp and wall runs down the tar in broken strokes of its own colour. */
function Reflections() {
  const pools: [number, number, string][] = [[40, 60, SKY], [250, 60, LAMP], [420, 80, RANI], [520, 80, LAMP], [732, 74, "var(--art-lamp-haldi)"], [790, 34, MINT], [908, 60, HALDI], [1040, 30, GREEN], [1130, 40, SKY], [1216, 34, LAMP], [1390, 52, CHILLI], [1560, 80, ORANGE]];
  return (
    <Layer className="art-shine">
      <path d="M-90 520H1690V610H-90Z" fill="var(--art-mid)" opacity=".5" />
      <g>{pools.map(([x, w, color]) => <Line key={x} color={color} w={7} d={`M${x - w * 0.5} 530h${w}M${x - w * 0.32} 543h${w * 0.8}M${x - w * 0.42} 556h${w * 0.66}M${x - w * 0.16} 569h${w * 0.5}M${x - w * 0.24} 582h${w * 0.3}`} />)}</g>
      {[[330, 572], [690, 586], [980, 566], [1290, 584]].map(([x, y]) => <path key={x} d={oval(x!, y!, 44, 7)} fill="none" stroke={WHITE} strokeWidth="2.5" />)}
    </Layer>
  );
}

// ---- the whole scene ----------------------------------------------------

type StreetProps = { hour: number; weather: Weather; progress?: number; className?: string };

/** An Indian street that follows the clock and the weather. With `progress` it shows a delivery on its way. */
export const Street = memo(function Street({ hour, weather, progress, className = "" }: StreetProps) {
  const root = useAwake<HTMLDivElement>();
  const delivery = progress !== undefined;
  const done = Math.min(1, Math.max(0, progress || 0));
  const riding = useRiding(done);
  const wet = weather === "rain";
  const { scene, rider } = grade(hour, weather);
  const x = START + (END - START) * done;

  return (
    <div ref={root} className={`art-street ${className}`} style={scene as CSSProperties} aria-hidden="true">
      <div className="art-stage" style={{ "--art-along": delivery ? done - 0.5 : 0 } as CSSProperties} data-ambient={delivery ? undefined : ""}>
        <Sky hour={((hour % 24) + 24) % 24} hot={weather === "hot"} wet={wet} />
        <Layer className="art-clouds">
          <Cloud x={430} y={120} size={0.8} /><Cloud x={1180} y={92} size={1} />
          {(wet || weather === "cloudy") && <><Cloud x={150} y={60} size={1.5} /><Cloud x={760} y={74} size={1.7} /><Cloud x={1420} y={64} size={1.6} /><Cloud x={1010} y={142} size={1.1} /></>}
        </Layer>
        <FarCity />
        <Shops />
        {wet && <Reflections />}
        <Layer>
          {delivery && <Door open={done === 1} />}
          <At x={300} y={498}><Person x={0} y={0} wears={SKY} trim={HALDI} umbrella={wet} /></At>
          <Person x={770} y={499} wears={RANI} trim={GREEN} sari umbrella={wet} flip />
          {!wet && <Person x={686} y={497} wears={CHILLI} trim={HALDI} sari />}
        </Layer>
        <Spot x={930} y={503}><Cow /></Spot>
        <Spot x={610} y={501} size={0.8}><Dog asleep={weather === "hot"} /></Spot>
        <div className="art-auto" data-away={done === 1 ? "" : undefined}><svg viewBox="-220 -170 340 190"><Auto /></svg></div>
        <div className="art-ride" data-riding={riding ? "" : undefined} style={{ ...rider, transform: delivery ? `translateX(${(x / 16).toFixed(2)}%)` : undefined } as CSSProperties}>
          <svg viewBox="-110 -200 310 215"><Scooter wet={wet} /></svg>
        </div>
        {weather === "hot" && <Layer className="art-heat"><Line color={WHITE} w={5} d="M300 470q20 -14 40 0t40 0t40 0M700 440q20 -14 40 0t40 0t40 0M1020 480q20 -14 40 0t40 0t40 0M520 506q20 -14 40 0t40 0M1240 446q20 -14 40 0t40 0" /></Layer>}
        {wet && <><div className="art-rain" /><div className="art-rain art-rain-near" /></>}
      </div>
    </div>
  );
});

/** True for as long as the scooter takes to reach a new spot, so its wheels turn only then. */
function useRiding(done: number) {
  const [riding, setRiding] = useState(false);
  const last = useRef(done);
  useEffect(() => {
    if (last.current === done) return;
    last.current = done;
    setRiding(true);
    const stop = setTimeout(() => setRiding(false), RIDE_MS);
    return () => clearTimeout(stop);
  }, [done]);
  return riding;
}

/** The home door. It opens, with someone waiting, when the food arrives. */
const Door = ({ open }: { open: boolean }) => (
  <>
    <g className="art-fade" opacity={open ? 1 : 0}><Person x={1222} y={474} wears={ORANGE} trim={RANI} sari flip /></g>
    <g className="art-fade" opacity={open ? 0 : 1}><Shape line={4} fill={CHILLI} d="M1192 474V384Q1216 354 1240 384V474Z" /><Line d="M1216 368V474M1200 394h8v28h-8ZM1224 394h8v28h-8ZM1200 434h8v28h-8ZM1224 434h8v28h-8Z" w={3} /><Dots at={[[1211, 428], [1221, 428]]} r={3} fill={HALDI} /></g>
  </>
);
