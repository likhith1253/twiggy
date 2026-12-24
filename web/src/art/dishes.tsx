/* One small drawing per dish, on a 240 x 240 label. The table at the bottom ties menu names to them. */
import type { ReactNode } from "react";
import type { Backdrop } from "./label";
import {
  At, Ball, BananaLeaf, Bowl, BUTTER, CHILLI, Chopsticks, COCOA, Cream, CRUST, Cube, Curls, Dots, Drumstick,
  EggHalf, frontEdge, FRIED, Grains, GREEN, HALDI, Handi, Herb, INK, LEAF, LemonSlice, LemonWedge, Line, oval, Plate,
  Prawn, RANI, RedChilli, Rice, scatter, Shape, SKY, SmallLeaf, STEEL, Tube, WHITE,
} from "./parts";

// ---- South Indian -------------------------------------------------------

const MasalaDosa = () => (
  <>
    <BananaLeaf />
    <Bowl x={74} y={104} r={32} deep={30} fill={STEEL} band={INK} food={WHITE}><Dots at={scatter(6, 74, 104, 18, 5)} fill={LEAF} r={2.5} /></Bowl>
    <Bowl x={152} y={96} r={34} deep={32} fill={STEEL} band={INK} food={CHILLI}><Dots at={scatter(6, 152, 96, 20, 5)} fill={HALDI} r={3} /></Bowl>
    <Shape line={4.5} fill={FRIED} d="M20 158C18 136 34 126 50 130L204 116C222 116 228 134 222 150C220 160 214 166 206 166L46 190C30 192 20 178 20 158Z" />
    <path d="M52 134L202 121C214 122 216 130 214 137L62 152C62 144 58 138 52 134Z" fill={HALDI} />
    <Shape fill={CRUST} d="M20 158C18 140 28 130 40 130C56 132 62 146 60 162C58 180 48 190 38 188C26 186 20 172 20 158Z" />
    <path d="M29 158C28 146 34 140 40 141C50 143 52 152 50 162C48 174 43 178 38 176C32 174 29 168 29 158Z" fill={HALDI} />
    <Dots at={scatter(6, 40, 159, 7, 13)} fill={LEAF} r={3} />
    <Line d="M80 164l18 -2M112 170l30 -5M92 176l14 -2M160 156l24 -3M182 162l18 -3M130 152l14 -2M156 168l10 -1" color={CRUST} w={4} />
  </>
);

const MysoreDosa = () => (
  <>
    <Plate y={182} rim={CHILLI} />
    <Shape line={4.5} fill={CHILLI} d="M122 34L196 180Q150 202 104 192Z" />
    <Dots at={scatter(9, 146, 160, 26, 22)} fill={HALDI} r={5} />
    <Dots at={scatter(6, 146, 164, 24, 20, 1)} fill={LEAF} r={4} />
    <Shape line={4.5} fill={FRIED} d="M122 34C106 78 70 140 44 180Q82 206 132 194C142 140 138 80 122 34Z" />
    <path d="M118 62C108 96 88 140 66 174Q80 184 96 186C112 146 122 104 118 62Z" fill={HALDI} />
    <Line d="M110 92q-6 6 -4 12M98 122q-8 8 -5 14M84 150q-6 5 -6 12M124 108l1 14M120 142l-3 16M108 168l-6 8M104 142l5 8" color={CRUST} w={4} />
    <Bowl x={194} y={164} r={27} deep={26} fill={STEEL} band={INK} food={GREEN} />
  </>
);

const Idli = () => (
  <>
    <Bowl x={150} y={86} r={52} deep={48} fill={GREEN} food={CHILLI}>
      <Dots at={scatter(9, 150, 86, 34, 9)} fill={HALDI} r={4} />
      <Tube d="M128 90L152 62" w={8} fill={LEAF} /><Herb x={172} y={78} size={0.8} />
    </Bowl>
    <Plate y={180} fill={STEEL} rim={RANI} />
    {[[74, 168], [160, 172], [112, 140]].map(([x, y]) => (
      <g key={x}>
        <Shape line={4.5} fill={WHITE} d={`M${x - 46} ${y}C${x - 46} ${y - 32} ${x + 46} ${y - 32} ${x + 46} ${y}C${x + 40} ${y + 24} ${x - 40} ${y + 24} ${x - 46} ${y}Z`} />
        <Line d={`M${x - 36} ${y + 4}Q${x} ${y + 18} ${x + 36} ${y + 4}`} color={STEEL} w={4} />
        <Dots at={scatter(7, x, y - 8, 28, 8)} fill={STEEL} r={2} />
      </g>
    ))}
  </>
);

const Vada = () => {
  const ring = (x: number, y: number) => (
    <>
      <Shape line={4.5} fill={FRIED} d={`M${x - 50} ${y}q-4 -16 8 -24q4 -16 22 -14q14 -12 28 -4q20 -4 26 10q18 6 14 24q8 18 -8 26q-8 14 -26 10q-14 12 -28 3q-18 4 -24 -10q-14 -6 -12 -21Z`} />
      <Line d={`M${x - 38} ${y - 6}q2 -18 20 -22M${x - 6} ${y - 34}h10`} color={HALDI} w={6} />
      <Shape fill={INK} d={oval(x + 1, y - 2, 14, 12)} />
      <Line d={`M${x - 26} ${y + 16}l8 6M${x + 26} ${y + 14}l8 -8M${x + 6} ${y + 26}h9M${x + 24} ${y - 20}l7 5`} color={CRUST} w={5} />
    </>
  );
  return (
    <>
      <BananaLeaf y={176} />
      <Bowl x={176} y={104} r={42} deep={40} fill={SKY} food={WHITE}><SmallLeaf x={170} y={100} size={0.8} /><SmallLeaf x={188} y={107} turn={50} size={0.7} /></Bowl>
      {ring(150, 168)}{ring(80, 156)}{ring(104, 92)}
    </>
  );
};

const Upma = () => (
  <>
    <Plate y={176} rim={GREEN} />
    <Shape line={4.5} fill={BUTTER} d="M56 172C50 120 66 74 120 72C174 74 190 120 184 172Q120 200 56 172Z" />
    <Dots at={scatter(60, 120, 130, 54, 48)} fill={HALDI} r={2.6} />
    <Dots at={scatter(14, 120, 134, 52, 44, 1)} fill={INK} r={2.4} />
    <Dots at={scatter(9, 120, 134, 46, 42, 2)} fill={CHILLI} r={4} />
    <Dots at={scatter(8, 120, 134, 50, 42, 4)} fill={LEAF} r={4} />
    {[[96, 90, 20], [128, 80, -30], [152, 104, 60]].map(([x, y, turn]) => (
      <At key={x} x={x!} y={y!} turn={turn}><Shape line={3.5} fill={FRIED} d="M-15 5C-17 -10 14 -14 17 3C17 12 7 12 5 5C2 0 -4 4 -5 9C-9 13 -14 11 -15 5Z" /></At>
    ))}
    <SmallLeaf x={112} y={68} turn={-30} size={1.3} /><SmallLeaf x={140} y={62} turn={30} size={1.2} />
  </>
);

const LemonRice = () => (
  <>
    <BananaLeaf y={184} />
    <Rice y={176} w={86} h={104} fill={HALDI} grain={WHITE} grain2={FRIED} />
    <Dots at={scatter(12, 120, 140, 62, 34, 2)} fill={CRUST} r={5} />
    <Dots at={scatter(12, 118, 138, 62, 34, 2)} fill={BUTTER} r={1.8} />
    <SmallLeaf x={78} y={136} turn={-50} size={1.2} /><SmallLeaf x={140} y={112} turn={20} size={1.2} />
    <RedChilli x={122} y={150} turn={-12} size={1.1} />
    <LemonSlice x={178} y={172} size={1.35} /><LemonSlice x={120} y={76} size={1.35} turn={20} />
  </>
);

const Chettinad = () => (
  <>
    <Handi fill={COCOA} band={HALDI} food={CRUST}>
      <Drumstick x={86} y={84} turn={-34} fill={CHILLI} size={1.05} />
      <Drumstick x={150} y={86} turn={30} fill={CHILLI} size={1.05} />
      <Dots at={[[62, 114], [80, 122], [120, 124], [156, 121], [178, 113]]} fill={INK} r={4} />
      <SmallLeaf x={118} y={104} turn={-20} size={1.2} /><SmallLeaf x={112} y={118} turn={24} />
    </Handi>
    <RedChilli x={50} y={218} turn={-8} size={1.1} /><RedChilli x={196} y={216} turn={188} size={1.1} />
  </>
);

/** Fire under a pot. */
const Flames = ({ y }: { y: number }) => (
  <At x={120} y={y}>
    <Shape line={4} fill={CHILLI} d="M-62 0C-78 -22 -56 -30 -60 -50C-44 -42 -40 -32 -38 -24C-30 -36 -32 -50 -20 -60C-16 -44 -6 -40 -4 -26C4 -36 2 -48 14 -58C16 -44 28 -40 28 -24C36 -32 36 -42 48 -50C50 -32 72 -22 58 0Z" />
    <path d="M-48 -1C-56 -14 -48 -20 -46 -28C-38 -20 -34 -16 -32 -10C-24 -18 -24 -28 -16 -36C-10 -24 -4 -18 -2 -10C6 -18 6 -28 14 -34C18 -24 22 -20 24 -10C32 -14 36 -20 40 -28C46 -18 52 -12 46 -1Z" fill={HALDI} />
  </At>
);

// ---- Indian Chinese -----------------------------------------------------

const Manchurian = () => (
  <>
    <Bowl fill={WHITE} band={CHILLI} food={COCOA} y={130}>
      <Ball x={72} y={112} r={25} fill={CRUST} shine={HALDI} /><Ball x={168} y={112} r={25} fill={CRUST} shine={HALDI} />
      <Ball x={98} y={76} r={25} fill={CRUST} shine={HALDI} /><Ball x={146} y={78} r={25} fill={CRUST} shine={HALDI} />
      <Ball x={120} y={116} r={28} fill={CRUST} shine={HALDI} />
    </Bowl>
    {[[74, 92], [120, 88], [152, 100], [98, 104], [136, 56], [170, 92]].map(([x, y]) => <Shape key={x} line={2.5} fill={LEAF} d={oval(x!, y!, 6, 5)} />)}
  </>
);

const KungPao = () => (
  <>
    <Plate y={164} r={102} fill={INK} rim={CHILLI} />
    {[[72, 146], [168, 146], [120, 154], [92, 116], [146, 116], [118, 84]].map(([x, y], i) => (
      <Cube key={x} x={x!} y={y!} turn={i * 7 - 16} size={1.15} top={FRIED} left={CRUST} right={CRUST} />
    ))}
    <RedChilli x={96} y={142} turn={30} /><RedChilli x={150} y={92} turn={-40} /><RedChilli x={148} y={172} turn={-6} />
    {[[72, 114], [118, 118], [174, 118], [60, 170], [106, 178]].map(([x, y]) => (
      <Shape key={x} line={3} fill={BUTTER} d={`M${x! - 11} ${y}q1 -9 9 -6q3 2 6 0q9 -2 9 6q-2 8 -9 6q-3 -2 -6 0q-8 2 -9 -6Z`} />
    ))}
    <Chopsticks d="M226 30L128 76" /><Chopsticks d="M232 52L132 88" />
  </>
);

const ChilliPaneer = () => (
  <>
    <Shape line={4.5} fill={COCOA} d="M10 164Q120 196 230 164L206 196Q120 224 34 196Z" />
    <Shape line={4.5} fill={INK} d={oval(120, 158, 88, 24)} />
    <Curls y={52} />
    {[[70, 140], [166, 140], [118, 146], [94, 108], [144, 104]].map(([x, y], i) => (
      <Cube key={x} x={x!} y={y!} turn={i % 2 ? 9 : -9} size={1.25} top={WHITE} left={CHILLI} right={FRIED} />
    ))}
    {[[92, 144, -20], [142, 134, 30], [120, 92, 0], [186, 158, 10], [52, 164, -10]].map(([x, y, turn]) => (
      <At key={x} x={x!} y={y!} turn={turn}><Shape line={3.5} fill={LEAF} d="M-15 -10Q0 -18 15 -9L12 10Q0 2 -13 10Z" /></At>
    ))}
    <RedChilli x={150} y={170} turn={-5} size={0.9} fill={LEAF} />
  </>
);

const SchezwanRice = () => (
  <>
    <Shape line={4.5} fill={INK} d="M26 128H200C196 182 156 200 114 200C70 200 30 182 26 128Z" />
    <Tube d="M196 136L232 116" w={10} fill={CRUST} />
    <Line d="M44 150Q56 182 92 190" color={SKY} w={4} />
    <Rice x={113} y={128} w={82} h={56} fill={CHILLI} grain={HALDI} grain2={WHITE} />
    <Grains at={[[70, 58], [94, 40], [118, 52], [142, 36], [164, 54], [184, 72], [52, 76], [132, 68], [100, 66], [158, 78]]} color={WHITE} size={10} w={5} />
    {[[80, 96], [124, 82], [150, 108], [102, 116]].map(([x, y]) => <Shape key={x} line={2.5} fill={LEAF} d={oval(x!, y!, 7, 5)} />)}
    <RedChilli x={118} y={104} turn={20} />
    <Flames y={225} />
  </>
);

const EggRice = () => (
  <>
    <Bowl fill={RANI} food={FRIED} y={132}>
      <Rice y={130} w={72} h={56} grain={FRIED} grain2={LEAF} />
      <Shape fill={WHITE} d="M64 86C58 66 84 60 96 62C108 46 138 50 146 62C166 58 184 74 174 90C180 106 154 108 144 104C130 116 106 112 98 104C82 112 62 102 64 86Z" />
      <Shape fill={HALDI} d={oval(118, 80, 21, 17)} />
      <Line d="M106 76Q109 68 118 68" color={WHITE} w={4} />
    </Bowl>
    <Chopsticks d="M168 122L226 46" /><Chopsticks d="M182 126L236 62" />
  </>
);

const Noodles = () => (
  <>
    <Tube d="M92 118C88 90 96 70 92 40M106 120C104 92 110 70 106 38M120 120C122 92 116 66 120 36M134 118C138 92 130 66 134 34" w={7} fill={HALDI} line={2.5} />
    <Bowl fill={CHILLI} food={HALDI} y={134}>
      <Tube d="M48 132C50 104 92 100 104 122S150 142 158 118S186 112 190 132M58 138C74 112 106 112 122 134S176 146 180 126M76 144C90 128 128 124 146 146M74 118C96 100 130 104 150 112" w={7} fill={HALDI} line={2.5} />
      <Tube d="M70 126L92 140" w={6} fill={FRIED} line={2.5} /><Tube d="M150 134L168 122" w={6} fill={LEAF} line={2.5} /><Tube d="M108 142L128 134" w={6} fill={CHILLI} line={2.5} />
    </Bowl>
    <Chopsticks d="M76 46L228 24" /><Chopsticks d="M76 58L230 46" />
  </>
);

// ---- biryani and rice ---------------------------------------------------

const ChickenBiryani = () => (
  <Handi fill={CHILLI} band={HALDI} food={HALDI}>
    <Rice y={112} w={62} h={62} grain={FRIED} grain2={HALDI} />
    <Drumstick x={124} y={66} turn={24} size={1.1} fill={CRUST} />
    <Herb x={82} y={84} turn={-20} /><Herb x={168} y={92} turn={20} size={0.9} />
    <LemonWedge x={92} y={112} size={0.9} turn={-8} />
  </Handi>
);

const MuttonBiryani = () => (
  <>
    <Shape line={4.5} fill={FRIED} d="M34 98C28 160 56 188 92 188H148C184 188 212 160 206 98Z" />
    <Line d="M46 128Q120 158 194 128" color={COCOA} w={5} /><Dots at={frontEdge(9, 120, 142, 70, 20)} fill={COCOA} r={4} />
    <Shape line={4.5} fill={FRIED} d={oval(120, 98, 92, 24)} />
    <path d={oval(121, 99, 80, 18)} fill={HALDI} stroke={INK} strokeWidth="3" />
    <Rice y={100} w={74} h={44} grain={FRIED} grain2={CRUST} />
    {[[84, 74, -24], [146, 66, 20]].map(([x, y, turn]) => (
      <At key={x} x={x!} y={y!} turn={turn}>
        <Tube d="M0 0V-34M0 -34l-7 -5M0 -34l7 -5" w={9} fill={WHITE} />
        <Shape fill={COCOA} d="M-26 2C-30 -14 -8 -20 6 -14C28 -18 34 4 24 16C10 28 -22 24 -26 2Z" />
        <Line d="M-16 0Q-12 -8 -2 -8" color={FRIED} w={4} />
      </At>
    ))}
    <Dots at={scatter(9, 118, 94, 50, 12)} fill={RANI} r={4} />
    <Herb x={116} y={92} size={0.9} />
    <Flames y={218} /><Tube d="M52 224L188 212M52 212L188 224" w={8} fill={CRUST} />
  </>
);

const EggBiryani = () => (
  <Bowl fill={GREEN} food={HALDI} y={134} r={90}>
    <Rice y={132} w={80} h={76} fill={HALDI} grain={WHITE} grain2={CHILLI} />
    <EggHalf x={78} y={110} turn={-16} size={1.15} /><EggHalf x={162} y={110} turn={14} size={1.15} /><EggHalf x={120} y={78} size={1.2} />
    <Herb x={120} y={118} turn={10} /><Herb x={78} y={78} turn={-30} size={0.8} />
  </Bowl>
);

const PaneerBiryani = () => (
  <>
    <Plate y={174} r={106} fill={HALDI} rim={GREEN} />
    <Rice y={172} w={84} h={96} grain={HALDI} grain2={FRIED} />
    {[[78, 142], [160, 144], [118, 152], [98, 108], [140, 104]].map(([x, y], i) => (
      <Cube key={x} x={x!} y={y!} turn={i % 2 ? 8 : -8} top={FRIED} left={WHITE} right={BUTTER} />
    ))}
    <Line d="M108 86q12 -14 24 0M116 78q8 -14 22 -6M60 160q8 -8 16 0" color={CRUST} w={4} />
    <Herb x={120} y={70} size={1.2} /><Herb x={186} y={166} size={0.9} turn={30} />
  </>
);

const DumBiryani = () => (
  <>
    <Handi fill={SKY} band={WHITE} food={HALDI}><Rice y={114} w={62} h={38} grain={HALDI} grain2={FRIED} />
      <Tube d="M72 104l14 8" w={8} fill={FRIED} line={3} /><Tube d="M144 106l14 -6" w={8} fill={FRIED} line={3} />
      <Dots at={[[98, 98], [112, 110], [130, 96], [122, 88]]} fill={LEAF} r={5} />
    </Handi>
    {/* The dough seal is broken and the lid tips back. */}
    <At x={132} y={66} turn={-17}>
      <Shape line={4.5} fill={BUTTER} d="M-76 4q8 -9 18 -2q10 -8 20 0q10 -7 20 0q10 -7 20 0q10 -7 20 0q10 -7 20 0q10 -7 20 0q12 -4 14 6q-6 12 -20 7q-60 9 -110 3q-20 2 -22 -14Z" />
      <Shape line={4.5} fill={SKY} d="M-66 0C-56 -34 56 -34 66 0Q0 14 -66 0Z" />
      <Line d="M-48 -8Q0 4 48 -8" color={WHITE} w={4} />
      <Shape fill={HALDI} d={oval(0, -31, 11, 9)} />
    </At>
    <Line d="M34 92c-10 -8 8 -14 0 -26M52 84c-8 -8 8 -12 2 -22" color={WHITE} w={5} />
  </>
);

const JeeraRice = () => (
  <>
    <Bowl fill={STEEL} band={GREEN} food={WHITE} y={138} deep={64} r={92}>
      <Rice y={136} w={82} h={92} grain={STEEL} grain2={STEEL} />
      <Grains at={scatter(26, 120, 106, 58, 38, 1)} color={CRUST} size={8} w={4} />
      <Herb x={120} y={48} size={1.1} /><Herb x={80} y={96} size={0.7} turn={-30} /><Herb x={158} y={104} size={0.7} turn={30} />
    </Bowl>
  </>
);

const Khichdi = () => (
  <>
    <At x={186} y={78} turn={18}>
      <Shape fill={FRIED} d={oval(0, 0, 42, 46)} />
      <Dots at={scatter(14, 0, 0, 32, 36)} fill={BUTTER} r={4} /><Dots at={scatter(9, 0, 0, 34, 38, 1)} fill={CRUST} r={2.5} />
    </At>
    <Bowl fill={HALDI} band={CHILLI} food={HALDI} y={130}>
      <Shape fill={BUTTER} d="M46 128C52 104 74 108 84 94C104 82 138 80 154 96C168 104 190 108 194 128Q120 164 46 128Z" />
      <Dots at={scatter(30, 120, 122, 60, 20)} fill={HALDI} r={3.5} /><Dots at={scatter(12, 120, 122, 56, 18, 1)} fill={LEAF} r={4} />
      <Shape line={3} fill={FRIED} d="M90 114C92 102 142 100 148 112C148 124 94 126 90 114Z" />
      <Line d="M104 110Q114 106 126 108" color={WHITE} w={4} />
      <RedChilli x={122} y={100} size={0.9} turn={-14} />
    </Bowl>
  </>
);

// ---- street food --------------------------------------------------------

const pavTop = "M-44 4C-50 -36 -30 -40 0 -40C30 -40 50 -36 44 4Z";

const PavBhaji = () => (
  <>
    <Plate y={164} r={108} fill={STEEL} rim={GREEN} />
    {[[164, 92], [186, 124]].map(([x, y]) => (
      <At key={x} x={x!} y={y!} size={0.95}><Shape line={4.5} fill={BUTTER} d="M-44 0V18Q0 26 44 18V0Z" /><Shape line={4.5} fill={FRIED} d={pavTop} /><Line d="M-30 -20Q-26 -30 -12 -31" color={HALDI} w={6} /></At>
    ))}
    <Shape line={4.5} fill={CHILLI} d="M24 158C20 132 44 130 54 118C76 104 108 108 120 124C140 130 150 146 142 164C130 186 38 186 24 158Z" />
    <Dots at={scatter(12, 84, 148, 48, 22)} fill={FRIED} r={4.5} /><Dots at={scatter(9, 84, 148, 46, 20, 1)} fill={LEAF} r={4} />
    <Cube x={84} y={124} size={1.15} top={WHITE} left={BUTTER} right={HALDI} />
    <LemonWedge x={172} y={174} size={0.95} />
    <Line d={oval(124, 184, 15, 8)} w={8} /><Line d={oval(124, 184, 15, 8)} color={RANI} w={4} />
  </>
);

const VadaPav = () => (
  <>
    <Plate y={190} r={100} fill={HALDI} rim={CHILLI} />
    <Shape line={4.5} fill={BUTTER} d="M40 164H200V178C200 196 182 200 120 200S40 196 40 178Z" />
    <Shape line={4} fill={GREEN} d="M32 162q8 -12 20 -4h136q14 -8 20 4q-4 14 -16 7q-8 14 -18 1q-10 10 -20 0q-10 16 -20 0q-10 10 -20 0q-10 14 -20 0q-10 10 -20 -1q-14 8 -22 -7Z" />
    <Shape line={4.5} fill={HALDI} d="M44 126q-2 -18 12 -24q4 -14 20 -12q12 -14 28 -8q16 -10 30 0q18 -8 28 8q18 -2 20 14q14 6 12 22q2 18 -14 24q-10 16 -28 12q-14 12 -32 6q-18 8 -30 -4q-20 2 -26 -12q-20 -6 -20 -26Z" />
    <Line d="M60 122l8 6M78 146l10 2M92 118l10 -4M118 150l10 -2M134 122l8 6M158 142l8 -6M172 116l6 6M110 134l8 2" color={FRIED} w={6} />
    <Dots at={[[74, 130], [104, 146], [122, 122], [148, 134], [180, 130], [148, 150]]} fill={CRUST} r={3.5} />
    <Shape line={4.5} fill={FRIED} d="M34 100C30 44 74 30 120 30S210 44 206 100Q120 82 34 100Z" />
    <Line d="M54 76Q60 52 90 46" color={HALDI} w={8} /><Line d="M174 82Q194 78 192 62M160 82l6 -1" w={3} />
    <RedChilli x={184} y={192} size={1.2} turn={-160} fill={LEAF} /><RedChilli x={54} y={196} size={1.1} turn={-14} fill={LEAF} />
  </>
);

const PaniPuri = () => {
  const puri = (x: number, y: number) => (
    <>
      <Shape line={4.5} fill={FRIED} d={oval(x, y, 38, 36)} />
      <Line d={`M${x - 26} ${y + 4}Q${x - 24} ${y + 20} ${x - 10} ${y + 26}`} color={HALDI} w={6} />
      <Dots at={[[x + 18, y + 14], [x + 6, y + 24], [x + 26, y]]} fill={CRUST} r={3} />
      <Shape fill={GREEN} d={`M${x - 26} ${y - 14}l9 -8l8 5l9 -9l9 8l10 -3l8 9l-6 11l-10 4l-12 1l-14 -2l-10 -6Z`} />
      <Dots at={[[x - 8, y - 10], [x + 6, y - 7]]} fill={BUTTER} r={5} /><Dots at={[[x + 15, y - 13], [x - 2, y - 15]]} fill={CHILLI} r={3.5} />
    </>
  );
  return (
    <>
      <Bowl x={120} y={78} r={54} deep={52} fill={CHILLI} food={GREEN}><SmallLeaf x={106} y={76} turn={-20} /><SmallLeaf x={136} y={80} turn={30} /><Dots at={[[90, 80], [120, 84], [152, 74]]} fill={HALDI} r={3} /></Bowl>
      <Plate y={182} r={106} rim={RANI} />
      {puri(58, 158)}{puri(182, 158)}{puri(120, 166)}
    </>
  );
};

const Dabeli = () => (
  <>
    <Plate y={186} r={104} rim={GREEN} />
    <At x={120} y={114}>
      <Shape line={4.5} fill={BUTTER} d="M-70 40L-66 72Q0 86 66 72L70 40Z" />
      <Shape line={4.5} fill={CRUST} d="M-80 26Q-88 0 -66 0H66Q88 0 80 26Q78 46 60 42Q0 54 -60 42Q-80 46 -80 26Z" />
      <Line d="M-76 20l22 -10l-6 18l24 -14l-4 20l24 -20l0 20l22 -18l2 18l20 -20l4 16l20 -16l6 12" color={HALDI} w={4} />
      <Dots at={[[-64, 34], [-40, 12], [-22, 36], [4, 14], [18, 38], [42, 14], [58, 34]]} fill={INK} r={9} />
      <Dots at={[[-64, 34], [-40, 12], [-22, 36], [4, 14], [18, 38], [42, 14], [58, 34]]} fill={RANI} r={6.5} />
      <Shape line={4.5} fill={FRIED} d="M-70 2L-66 -46Q-62 -64 -40 -64H40Q62 -64 66 -46L70 2Q0 -12 -70 2Z" />
      <Line d="M-52 -18Q-54 -46 -34 -50" color={HALDI} w={8} /><Line d="M40 -12Q54 -14 54 -34M26 -12l5 -1" w={3} />
      <Herb x={10} y={-58} size={0.9} />
    </At>
    <Dots at={[[42, 192], [196, 196], [178, 204]]} fill={INK} r={7.5} /><Dots at={[[42, 192], [196, 196], [178, 204]]} fill={RANI} r={5} />
  </>
);

const Bhel = () => (
  <>
    <Shape line={4.5} fill={WHITE} d="M44 96L112 218Q120 226 128 218L196 96Z" />
    <Line d="M66 118H150M76 130H176M84 142H140M90 154H160M98 166H138M104 178H142M110 190H132M160 142h10" color={STEEL} w={4} />
    <Line d="M152 100L118 216" w={3} />
    <Shape line={4.5} fill={BUTTER} d="M36 98q-10 -20 10 -26q0 -20 22 -20q8 -18 28 -12q16 -16 34 -2q22 -8 30 12q22 0 22 20q22 6 14 26q-80 24 -160 2Z" />
    <Grains at={scatter(24, 120, 76, 72, 30)} color={WHITE} size={8} w={7} /><Grains at={scatter(20, 120, 74, 72, 28, 1)} color={HALDI} size={12} w={3} />
    <Dots at={scatter(10, 120, 74, 66, 26, 2)} fill={CHILLI} r={5} /><Dots at={scatter(9, 120, 76, 66, 26, 4)} fill={RANI} r={4} />
    <Herb x={92} y={50} /><Herb x={150} y={58} turn={20} />
    <Shape fill={FRIED} d="M168 66L206 34L212 74Z" /><Dots at={[[196, 54], [202, 66], [188, 66]]} fill={CRUST} r={2.5} />
  </>
);

const KathiRoll = () => {
  const roll = (
    <>
      <Shape line={4.5} fill={HALDI} d="M-34 -76C-36 -92 36 -92 34 -76L30 70H-30Z" />
      <Line d="M-20 -50l4 10M12 -56l8 4M-6 -36l10 3" color={CRUST} w={5} />
      <Shape line={4.5} fill={FRIED} d={oval(0, -76, 34, 17)} />
      <Dots at={[[-16, -78], [2, -70], [18, -78]]} fill={CRUST} r={7} /><Dots at={[[-4, -83], [12, -70], [-14, -68]]} fill={LEAF} r={4.5} />
      <Line d="M-26 -74q6 -8 12 0M6 -84q6 -4 12 2" color={RANI} w={4} />
      <Shape line={4.5} fill={WHITE} d="M-37 -24L37 -8L31 80Q0 90 -31 80Z" />
      <Line d="M-34 8L34 24M-33 24L33 40M-32 40L32 56" color={RANI} w={6} /><Line d="M22 74L24 -6" w={3} />
    </>
  );
  return (
    <>
      <At x={82} y={126} turn={-20}>{roll}</At><At x={154} y={130} turn={16}>{roll}</At>
      <LemonWedge x={118} y={208} />
    </>
  );
};

const Sprouts = () => (
  <>
    {/* A dona: the stitched leaf bowl of chaat stalls. */}
    <Shape line={4.5} fill={LEAF} d="M20 116L46 196Q120 222 194 196L220 116Z" />
    <Line d="M72 128L82 200M120 130V208M168 128L158 200" color={GREEN} w={4} /><Line d="M48 178l10 -3M66 184l10 -2M108 188h10M126 188h10M166 184l10 1M186 178l8 2" color={INK} w={3} />
    <Shape line={4.5} fill={GREEN} d={oval(120, 118, 100, 27)} />
    <Shape fill={HALDI} d="M42 118C46 84 82 60 120 60S196 84 198 118Q120 150 42 118Z" />
    {scatter(16, 120, 100, 62, 28).map(([x, y], i) => (
      <At key={i} x={x} y={y} turn={i * 70} size={0.95}><Tube d="M4 0q14 -2 15 -14" w={4} fill={WHITE} line={2} /><path d={oval(0, 0, 9, 8)} fill={i % 3 ? LEAF : CRUST} stroke={INK} strokeWidth="2.5" /></At>
    ))}
    {[[84, 88], [130, 72], [160, 104], [108, 118]].map(([x, y]) => <Shape key={x} line={2.5} fill={CHILLI} d={`M${x} ${y}l12 -4l5 10l-12 5Z`} />)}
    <LemonWedge x={186} y={112} turn={-20} size={0.9} />
  </>
);

// ---- salads and bowls ---------------------------------------------------

const TikkaSalad = () => (
  <>
    <Bowl fill={INK} band={LEAF} food={GREEN} y={140} deep={60} r={92}>
      <Shape fill={LEAF} d="M34 138q-12 -20 8 -28q-2 -22 22 -20q10 -18 28 -6q18 -16 32 0q20 -14 34 4q24 -4 24 18q24 6 22 32Q120 170 34 138Z" />
      <Line d="M58 134Q66 112 62 98M96 142Q98 116 92 96M148 142Q148 116 158 100M184 134Q182 118 192 110" color={GREEN} w={4} />
      {[[70, 124], [172, 128]].map(([x, y]) => <g key={x}><Shape line={3} fill={CHILLI} d={oval(x!, y!, 14, 11)} /><Dots at={scatter(4, x!, y!, 7, 5)} fill={HALDI} r={2} /></g>)}
    </Bowl>
    <Tube d="M16 128L228 46" w={4} fill={STEEL} line={3} />
    <At x={120} y={88} turn={-21}>
      {[-70, -8, 54].map((x) => <g key={x}><Shape fill={FRIED} d={`M${x - 18} -20h36v40h-36Z`} /><Line d={`M${x - 10} -12l20 12M${x - 12} 2l16 10`} color={COCOA} w={5} /></g>)}
      <Shape line={3.5} fill={LEAF} d="M-46 -22q10 22 0 44h11q10 -22 0 -44Z" /><Shape line={3.5} fill={RANI} d="M16 -22q10 22 0 44h11q10 -22 0 -44Z" />
    </At>
  </>
);

const QuinoaSalad = () => (
  <>
    <Bowl fill={SKY} band={WHITE} food={BUTTER} y={130}>
      <Shape fill={BUTTER} d="M44 128C52 90 84 72 120 72S190 90 196 128Q120 164 44 128Z" />
      <Dots at={scatter(46, 120, 112, 66, 32)} fill={FRIED} r={2.6} /><Dots at={scatter(30, 120, 112, 66, 32, 1)} fill={CHILLI} r={2.4} />
      {[[74, 116], [100, 88]].map(([x, y]) => <g key={x}><Shape line={3.5} fill={LEAF} d={oval(x!, y!, 17, 14)} /><path d={oval(x! + 1, y! + 1, 12, 9)} fill={BUTTER} /><Dots at={scatter(5, x!, y!, 6, 5)} fill={LEAF} r={1.8} /></g>)}
      <Ball x={146} y={88} r={15} fill={CHILLI} /><Ball x={176} y={112} r={14} fill={CHILLI} />
      <At x={128} y={122} turn={-12}><Shape line={3.5} fill={LEAF} d="M-32 0C-26 -24 26 -24 32 0C20 14 -20 14 -32 0Z" /><path d="M-24 0C-18 -16 18 -16 24 0C14 8 -14 8 -24 0Z" fill={HALDI} /><Shape line={3} fill={CRUST} d={oval(0, -3, 8, 6)} /></At>
    </Bowl>
    <Tube d="M196 118L230 44" w={6} fill={STEEL} />
  </>
);

/** Seen from above, sorted into wedges. */
const ChickenBowl = () => (
  <>
    <Shape line={5} fill={WHITE} d={oval(120, 122, 96)} />
    <path d={oval(120, 122, 82)} fill={BUTTER} stroke={INK} strokeWidth="3" />
    <path d="M120 122L79 51A82 82 0 0 0 38 122Z" fill={LEAF} /><path d="M120 122H202A82 82 0 0 0 161 51Z" fill={CHILLI} /><path d="M120 122L79 193A82 82 0 0 0 161 193Z" fill={HALDI} />
    <Line d="M120 122L79 51M120 122H38M120 122H202M120 122L161 51M120 122L79 193M120 122L161 193" w={3} />
    <Line d="M50 112q8 -20 18 -8q0 -22 14 -14M66 114q10 -14 22 -4M70 82q10 -10 16 4" color={GREEN} w={5} />
    <Dots at={scatter(18, 120, 172, 24, 18)} fill={FRIED} r={4} />
    <Dots at={[[164, 82], [182, 102], [156, 104]]} fill={WHITE} r={7} /><Dots at={[[164, 82], [182, 102], [156, 104]]} fill={CHILLI} r={4} />
    <Grains at={scatter(14, 70, 152, 18, 16)} color={WHITE} w={5} /><Grains at={scatter(14, 170, 152, 18, 16)} color={RANI} w={4} size={12} />
    {[[-26, -12], [4, -4], [34, 6]].map(([x, y]) => (
      <At key={x} x={116 + x!} y={110 + y!} turn={18}><Shape line={4.5} fill={FRIED} d="M-15 -42Q0 -56 15 -42L14 44Q0 56 -14 44Z" /><Line d="M-10 -28L10 -36M-10 -8L10 -16M-10 12L10 4M-9 32L9 24" color={COCOA} w={6} /></At>
    ))}
    <LemonSlice x={190} y={186} size={1.2} />
  </>
);

// ---- sweets -------------------------------------------------------------

const Rasmalai = () => (
  <>
    <Bowl fill={SKY} band={WHITE} food={HALDI} y={132} r={98} deep={62}>
      {[[74, 122], [168, 122], [120, 136]].map(([x, y]) => (
        <g key={x}>
          <Shape line={4} fill={WHITE} d={`M${x! - 36} ${y}C${x! - 36} ${y! - 30} ${x! + 36} ${y! - 30} ${x! + 36} ${y}C${x! + 32} ${y! + 15} ${x! - 32} ${y! + 15} ${x! - 36} ${y}Z`} />
          <Grains at={scatter(6, x!, y! - 11, 18, 6)} color={GREEN} size={6} w={5} />
          <Line d={`M${x! - 12} ${y! - 14}q8 -6 14 2M${x! + 6} ${y! - 6}q8 -4 12 2`} color={CHILLI} w={3} />
        </g>
      ))}
    </Bowl>
    {/* A saffron flower says what coloured the milk. */}
    <At x={120} y={70}>{[-50, 50, 0].map((turn) => <At key={turn} x={0} y={0} turn={turn}><Shape line={3.5} fill={RANI} d="M0 14C-20 -4 -14 -28 0 -38C14 -28 20 -4 0 14Z" /></At>)}<Line d="M0 0L-12 -18M0 0V-24M0 0L12 -18" color={CHILLI} w={5} /></At>
  </>
);

const Custard = () => (
  <>
    <Tube d="M170 74L204 24" w={7} fill={STEEL} />
    <Shape line={4.5} fill={STEEL} d="M112 178H128V200Q160 202 164 214H76Q80 202 112 200Z" />
    <Shape line={4.5} fill={WHITE} d="M50 74C54 136 82 180 120 180S186 136 190 74Z" />
    <path d="M60 82C66 136 90 172 121 172S176 136 182 82Z" fill={HALDI} />
    <Dots at={[[84, 112], [148, 104], [118, 148]]} fill={RANI} r={9} /><Dots at={[[116, 106], [146, 138], [92, 138]]} fill={LEAF} r={8} /><Dots at={[[100, 124], [130, 124], [160, 120], [120, 164]]} fill={CHILLI} r={6} />
    <Shape line={4.5} fill={BUTTER} d="M46 78q-6 -20 16 -24q8 -20 30 -14q16 -14 34 -2q22 -10 32 8q28 -2 32 18q8 8 2 16q-74 18 -146 -2Z" />
    <Shape line={3.5} fill={CHILLI} d="M72 66Q74 38 96 34Q104 56 90 70Z" /><Shape line={3.5} fill={LEAF} d={oval(148, 58, 16, 13)} /><Dots at={scatter(6, 148, 58, 8, 6)} fill={INK} r={1.8} />
    <Line d="M118 34Q120 18 134 14" w={4} /><Ball x={117} y={46} r={14} fill={CHILLI} />
  </>
);

const Chikki = () => {
  const slab = (x: number, y: number, turn: number) => (
    <At x={x} y={y} turn={turn}>
      <Shape line={4.5} fill={COCOA} d="M-58 -22V6L0 34L58 6V-22L0 6Z" />
      <Shape line={4.5} fill={FRIED} d="M-58 -22L0 -50L58 -22L0 6Z" />
      {[[-32, -22], [-10, -34], [-8, -12], [14, -24], [34, -22], [2, -42], [10, -6]].map(([a, b], i) => (
        <At key={i} x={a!} y={b!} turn={i * 50}><path d="M-8 0Q-7 -6 0 -5Q8 -6 8 0Q7 6 0 5Q-8 6 -8 0Z" fill={BUTTER} stroke={INK} strokeWidth="2.5" /></At>
      ))}
    </At>
  );
  return (
    <>
      {slab(120, 180, 0)}{slab(120, 142, 3)}{slab(118, 92, -9)}
      {[[42, 122, -30], [200, 104, 20]].map(([x, y, turn]) => (
        <At key={x} x={x!} y={y!} turn={turn}><Shape line={4} fill={HALDI} d="M-10 -26C6 -34 16 -16 10 -2C18 14 8 32 -6 28C-20 24 -18 8 -12 0C-20 -10 -20 -22 -10 -26Z" /><Line d="M-6 -16v8M2 -18v8M-6 10v8M3 8v8M-2 -2v5" color={CRUST} w={3} /></At>
      ))}
    </>
  );
};

const GulabJamun = () => (
  <>
    <Bowl fill={SKY} band={WHITE} food={FRIED} y={138} r={96} deep={62}>
      <Ball x={74} y={114} r={33} fill={CRUST} /><Ball x={166} y={114} r={33} fill={CRUST} /><Ball x={120} y={78} r={34} fill={CRUST} /><Ball x={120} y={128} r={30} fill={CRUST} />
      <Grains at={[[116, 52], [128, 56], [108, 58], [70, 90], [80, 92], [162, 90], [174, 92], [116, 106], [128, 108]]} color={LEAF} size={6} w={5} />
    </Bowl>
  </>
);

const Brownie = () => (
  <>
    <Plate y={178} r={104} rim={RANI} />
    <Shape line={4.5} fill={INK} d="M36 122V160L110 196V156Z" /><Shape line={4.5} fill={COCOA} d="M204 122V160L110 196V156Z" />
    <Shape line={4.5} fill={CRUST} d="M36 122L128 88L204 122L110 156Z" />
    <Line d="M48 142l8 4M70 158l10 5M92 168l6 3M58 156l4 2" color={CRUST} w={5} /><Line d="M128 164l12 -5M160 152l12 -5M184 148l8 -4M136 178l8 -4" color={INK} w={4} />
    {[[62, 122], [174, 122], [110, 142]].map(([x, y]) => <Shape key={x} line={3} fill={FRIED} d={`M${x! - 12} ${y}q2 -12 11 -6q10 -6 12 5q-2 10 -11 6q-10 5 -12 -5Z`} />)}
    <Shape line={4.5} fill={WHITE} d="M78 104C72 60 96 44 122 44S174 60 166 102C172 116 160 120 154 110C150 126 136 122 134 112C130 124 116 122 114 112C108 122 98 122 96 112C88 120 76 116 78 104Z" />
    <Shape line={4} fill={COCOA} d="M84 72C90 48 106 42 122 42S156 50 160 72C160 86 150 86 148 74C146 66 138 68 138 78C138 94 126 94 126 78C124 68 116 70 114 76C110 88 102 86 102 76C98 70 94 72 92 78C86 84 82 80 84 72Z" />
    <Line d="M100 58Q106 52 116 51" color={WHITE} w={4} />
  </>
);

// ---- North Indian -------------------------------------------------------

const Chole = () => (
  <>
    <Plate y={174} r={108} fill={STEEL} rim={RANI} />
    <Shape line={4.5} fill={HALDI} d="M20 126C10 72 50 32 104 38C156 34 188 70 180 116C178 152 140 170 98 168C54 170 26 156 20 126Z" />
    <Line d="M38 104Q40 66 78 54" color={WHITE} w={8} />
    <Dots at={[[74, 86], [112, 66], [140, 90], [102, 112], [62, 124], [150, 62]]} fill={FRIED} r={9} /><Line d="M60 146Q82 158 110 156M48 134l8 7M122 152l10 -3" w={3} />
    <Bowl x={162} y={144} r={56} deep={52} fill={CHILLI} food={CRUST}>
      {[[128, 142], [150, 134], [174, 136], [196, 144], [140, 150], [163, 149], [184, 152]].map(([x, y]) => <Shape key={x} line={3} fill={FRIED} d={oval(x!, y!, 11, 10)} />)}
      <Herb x={164} y={124} size={0.9} />
    </Bowl>
    <Line d={oval(52, 184, 14, 7)} w={8} /><Line d={oval(52, 184, 14, 7)} color={RANI} w={4} /><RedChilli x={92} y={188} fill={LEAF} size={0.9} turn={-10} />
  </>
);

const DalMakhani = () => (
  <>
    <Tube d="M44 108C40 10 200 10 196 108" w={7} fill={HALDI} />
    <Shape line={4.5} fill={FRIED} d="M36 108L56 204Q120 220 184 204L204 108Z" />
    <Line d="M48 164Q120 190 192 164" color={CHILLI} w={5} /><Dots at={frontEdge(9, 120, 134, 72, 22)} fill={WHITE} r={5} /><Line d="M170 198L180 158M160 201l3 -10" w={3} />
    <Shape line={4.5} fill={FRIED} d={oval(120, 108, 84, 26)} /><path d={oval(121, 109, 73, 20)} fill={COCOA} stroke={INK} strokeWidth="3" />
    <Dots at={scatter(16, 120, 110, 62, 14)} fill={CRUST} r={4} /><Cream y={110} size={1.05} />
    <Shape line={4} fill={CHILLI} d={oval(44, 108, 8)} /><Shape line={4} fill={CHILLI} d={oval(196, 108, 8)} />
    <Herb x={130} y={90} />
  </>
);

/** Seen from above: one big flatbread, a wedge pulled away, butter on top. */
const Paratha = () => (
  <>
    <Shape line={5} fill={GREEN} d={oval(120, 122, 100)} /><path d={oval(120, 122, 92)} fill="none" stroke={HALDI} strokeWidth="4" strokeDasharray="1 11" strokeLinecap="round" />
    <Shape line={4.5} fill={HALDI} d="M104 128L74 192C40 176 24 140 34 104C44 66 86 42 126 50C166 58 186 92 178 134Z" />
    <Dots at={[[62, 100], [92, 72], [134, 80], [64, 144], [150, 112], [96, 106]]} fill={FRIED} r={11} /><Dots at={[[64, 102], [94, 74], [136, 82], [66, 146]]} fill={CRUST} r={5} />
    <Shape line={4.5} fill={HALDI} d="M118 142L174 148C170 176 142 200 100 200Z" /><Line d="M122 147L166 152" color={BUTTER} w={7} /><Dots at={[[128, 148], [144, 151], [158, 152]]} fill={LEAF} r={3} /><Dots at={[[130, 176]]} fill={FRIED} r={9} />
    <Cube x={104} y={92} size={1.1} left={BUTTER} />
    <Shape line={4} fill={WHITE} d={oval(196, 184, 28)} /><path d={oval(197, 185, 19)} fill={CHILLI} stroke={INK} strokeWidth="3" /><Dots at={scatter(6, 197, 185, 12, 12)} fill={HALDI} r={3} />
  </>
);

const RoganJosh = () => (
  <>
    <Tube d="M144 100L186 36M186 36l-12 -7M186 36l10 8" w={13} fill={WHITE} />
    <Bowl fill={FRIED} band={COCOA} food={CHILLI} y={132} r={92}>
      <Shape line={4.5} fill={COCOA} d="M74 118C64 86 104 72 132 84C162 74 176 100 164 122C150 142 86 146 74 118Z" />
      <Line d="M86 106Q92 92 110 90" color={CHILLI} w={7} /><Line d="M120 128Q148 128 152 108M108 116l12 4M132 104l10 3" color={CRUST} w={4} />
      <Dots at={[[56, 132], [66, 142], [178, 128], [168, 142], [184, 136], [112, 148]]} fill={HALDI} r={4.5} />
      <Shape line={3} fill={LEAF} d={oval(60, 122, 9, 6)} /><At x={174} y={116}><Line d="M0 -8V8M-8 0H8M-6 -6L6 6M-6 6L6 -6" w={4} /></At>
    </Bowl>
  </>
);

const ButterChicken = () => (
  <>
    <At x={186} y={84} turn={24}><Shape line={4.5} fill={BUTTER} d="M0 -62C30 -40 42 20 26 54C10 68 -18 66 -28 50C-40 10 -24 -40 0 -62Z" /><Dots at={[[0, -34], [10, -6], [-10, 14], [12, 30], [-12, -12]]} fill={FRIED} r={7} /><Dots at={[[1, -33], [11, -5], [-9, 15]]} fill={CRUST} r={3} /></At>
    <Bowl x={108} fill={GREEN} food={FRIED} y={134} r={88}>
      {[[66, 116, -14], [146, 116, 12], [106, 102, -4]].map(([x, y, turn]) => (
        <At key={x} x={x!} y={y!} turn={turn}><Shape line={4.5} fill={CHILLI} d="M-30 12C-34 -10 -18 -24 2 -22C24 -24 36 -6 28 12C14 22 -14 22 -30 12Z" /><Line d="M-20 -2Q-16 -12 -4 -13" color={HALDI} w={5} /><Line d="M4 -4l12 3M0 6l14 1M14 -12l6 3" color={COCOA} w={4} /></At>
      ))}
      <path d="M28 134C50 122 66 136 84 128T130 130T188 132Q170 154 108 154T28 134Z" fill={FRIED} />
      <Line color={WHITE} w={5} d="M54 138q26 -10 50 2q24 12 40 0q6 -8 -8 -8q-14 2 -6 10" /><Herb x={106} y={76} size={1.05} />
    </Bowl>
  </>
);

const PaneerMakhani = () => (
  <Bowl fill={WHITE} band={CHILLI} food={CHILLI} y={124} r={94} deep={76}>
    {[[84, 108], [152, 104], [118, 116]].map(([x, y], i) => <Cube key={x} x={x!} y={y!} turn={i * 9 - 12} size={1.3} />)}
    <path d="M44 128C70 118 84 134 100 134S132 140 142 130S180 116 197 128Q176 147 120 147T44 128Z" fill={CHILLI} />
    <Line d="M62 134q18 -8 30 4q26 10 50 0q14 -10 32 -4" color={WHITE} w={5} />
    <Herb x={122} y={76} size={1.1} />
  </Bowl>
);

const KadaiPaneer = () => (
  <>
    <Tube d="M34 116C4 104 8 150 34 144M206 116C236 104 232 150 206 144" w={8} fill={INK} line={2} />
    <Tube d="M34 116C4 104 8 150 34 144M206 116C236 104 232 150 206 144" w={6} fill={STEEL} line={3.5} />
    <Shape line={4.5} fill={INK} d="M26 118C30 186 74 206 120 206S210 186 214 118Z" /><Line d="M46 144Q58 180 92 192M44 134l1 3" color={SKY} w={4} />
    <Shape line={4.5} fill={STEEL} d={oval(120, 118, 96, 28)} /><path d={oval(121, 119, 84, 21)} fill={CHILLI} stroke={INK} strokeWidth="3" />
    {[[76, 100], [164, 102], [120, 108], [142, 78], [98, 76]].map(([x, y], i) => <Cube key={x} x={x!} y={y!} turn={i % 2 ? 9 : -9} size={1.1} left={FRIED} right={FRIED} />)}
    {[[100, 110, -20, LEAF], [144, 104, 24, HALDI], [120, 72, 4, LEAF], [182, 122, 20, LEAF], [58, 122, -10, HALDI]].map(([x, y, turn, fill]) => (
      <At key={x} x={Number(x)} y={Number(y)} turn={Number(turn)}><Shape line={3.5} fill={String(fill)} d="M-16 -8Q0 -18 16 -8L12 9Q0 0 -13 9Z" /></At>
    ))}
  </>
);

/** Seen from above, the way a thali is served. */
const Thali = () => {
  const katori = (x: number, y: number, food: string, on: ReactNode) => <><Shape line={4} fill={WHITE} d={oval(x, y, 25)} /><path d={oval(x + 1, y + 1, 18)} fill={food} stroke={INK} strokeWidth="3" />{on}</>;
  return (
    <>
      <Shape line={5} fill={STEEL} d={oval(120, 120, 106)} /><path d={oval(120, 120, 95)} fill="none" stroke={INK} strokeWidth="2.5" strokeDasharray="2 7" />
      {katori(62, 84, CHILLI, <Dots at={scatter(6, 62, 84, 11, 11)} fill={FRIED} r={3.5} />)}
      {katori(106, 54, HALDI, <Dots at={scatter(5, 106, 54, 10, 10)} fill={GREEN} r={2.5} />)}
      {katori(160, 58, GREEN, <><Dots at={[[153, 54], [166, 52], [160, 66]]} fill={WHITE} r={5} /></>)}
      {katori(192, 102, WHITE, <Dots at={scatter(5, 192, 102, 10, 10)} fill={RANI} r={2.5} />)}
      <Shape line={4.5} fill={WHITE} d="M78 128q-4 -22 18 -24q14 -18 32 -4q24 0 22 20q12 18 -10 26q-20 14 -38 2q-24 2 -24 -20Z" /><Grains at={scatter(16, 114, 124, 26, 18)} color={STEEL} w={3.5} /><Shape line={3} fill={HALDI} d={oval(114, 120, 12, 9)} />
      <Shape line={4.5} fill={HALDI} d="M32 144C30 122 74 126 88 150C100 172 92 200 80 206C52 198 34 170 32 144Z" /><Dots at={[[52, 146], [70, 162], [66, 184]]} fill={CRUST} r={5} />
      <Shape line={4.5} fill={FRIED} d={oval(156, 176, 32, 30)} /><Dots at={scatter(9, 156, 176, 22, 20)} fill={BUTTER} r={3.5} />
      <Ball x={200} y={150} r={14} fill={CRUST} /><LemonWedge x={112} y={196} size={0.8} turn={8} />
    </>
  );
};

// ---- seafood ------------------------------------------------------------

const FishFry = () => (
  <>
    <Plate y={158} r={110} fill={HALDI} rim={GREEN} />
    {[[66, 176], [172, 178]].map(([x, y]) => <g key={x}><Line d={oval(x!, y!, 19, 11)} w={9} /><Line d={oval(x!, y!, 19, 11)} color={RANI} w={4.5} /></g>)}
    <Shape line={4.5} fill={CHILLI} d="M88 88C100 58 134 54 156 70L146 92Z" />
    <Shape line={4.5} fill={FRIED} d="M12 128C36 78 120 60 184 116L226 78C220 108 220 134 232 164L184 140C128 184 40 176 12 128Z" />
    <Line d="M52 100Q92 78 134 92" color={HALDI} w={7} /><Line d="M66 92Q86 124 66 158" w={4} />
    <Line d="M94 94L84 126M118 94L106 138M142 104L130 142M164 116L156 140" color={COCOA} w={7} /><Line d="M196 114l20 -18M198 126h22M198 134l20 14" w={3} />
    <Shape line={3.5} fill={WHITE} d={oval(42, 118, 9)} /><Dots at={[[43, 119]]} fill={INK} r={4} /><Line d="M18 136Q30 140 38 136" w={3.5} />
    <Dots at={[[92, 142], [120, 156], [146, 156], [80, 110], [128, 116], [104, 110]]} fill={CHILLI} r={3.5} />
    <LemonWedge x={118} y={184} size={1.05} /><SmallLeaf x={112} y={82} turn={20} /><SmallLeaf x={150} y={94} turn={-20} />
  </>
);

const Crab = () => {
  const side = (
    <>
      <Tube d="M56 -2L84 -10L92 12M56 12L86 14L88 36M50 26L78 38L72 58" w={9} fill={CHILLI} />
      <Tube d="M46 -20L74 -36L66 -62" w={12} fill={CHILLI} />
      <Shape line={4.5} fill={CHILLI} d="M50 -54C36 -84 58 -104 72 -96C62 -90 62 -82 68 -78C74 -84 82 -92 86 -98C98 -80 92 -52 74 -48C64 -44 54 -46 50 -54Z" />
      <Line d="M56 -64Q54 -78 60 -84" color={HALDI} w={5} />
    </>
  );
  return (
    <>
      <Plate y={176} r={106} fill={HALDI} rim={SKY} />
      <path d="M40 176Q60 152 120 156T202 178Q160 200 118 194T40 176Z" fill={CRUST} />
      <At x={120} y={138}>
        {side}<g transform="scale(-1 1)">{side}</g>
        <Line d="M-14 -38V-54M14 -38V-54" w={6} /><Shape line={3.5} fill={WHITE} d={oval(-14, -58, 9) + oval(14, -58, 9)} /><Dots at={[[-13, -57], [13, -57]]} fill={INK} r={4.5} />
        <Shape line={4.5} fill={CHILLI} d="M-62 -4C-64 -34 -34 -44 0 -44S64 -34 62 -4C58 28 30 40 0 40S-58 28 -62 -4Z" />
        <Line d="M-44 -14Q-38 -30 -14 -32" color={HALDI} w={6} /><Dots at={[[-28, -4], [28, -4], [0, -16], [-14, 10], [14, 10], [38, -18]]} fill={HALDI} r={5} /><Line d="M-20 24Q0 34 20 24" w={4} />
      </At>
      <Herb x={60} y={188} size={0.9} /><Herb x={184} y={188} size={0.9} turn={20} />
    </>
  );
};

const PrawnCurry = () => (
  <>
    {/* Served in half a coconut. */}
    <Shape line={4.5} fill={COCOA} d="M22 122C26 186 74 212 120 212S214 186 218 122Z" />
    <Line d="M42 150l10 18M62 160l12 22M88 172l10 20M118 178l4 22M148 174l-6 22M172 164l-8 18M194 148l-8 18M54 186l8 8" color={CRUST} w={4.5} />
    <Shape line={4.5} fill={WHITE} d={oval(120, 122, 98, 30)} /><path d={oval(121, 123, 82, 22)} fill={HALDI} stroke={INK} strokeWidth="3" />
    <At x={172} y={88}><g transform="scale(-1 1)"><Prawn x={0} y={0} size={1.2} turn={-6} /></g></At><Prawn x={76} y={90} size={1.2} turn={-6} />
    <path d="M42 124Q62 112 84 126T124 126T160 124T200 124Q180 146 120 146T42 124Z" fill={HALDI} /><Line d="M62 134q12 6 24 2M140 138q14 2 24 -4" color={FRIED} w={4} />
    <SmallLeaf x={124} y={112} turn={14} size={1.2} /><SmallLeaf x={122} y={132} turn={-20} />
  </>
);

/** For any dish the menu adds later: a painted dish with its lid on. */
export const CoveredDish = () => (
  <>
    <Plate y={176} r={106} fill={HALDI} rim={CHILLI} />
    <Shape line={4.5} fill={RANI} d="M38 170C36 106 72 68 120 68S204 106 202 170Q120 200 38 170Z" />
    <Line d="M42 152Q120 180 198 152" color={HALDI} w={6} /><Dots at={frontEdge(11, 120, 146, 74, 18)} fill={WHITE} r={4.5} />
    <At x={120} y={114}>{[0, 60, 120, 180, 240, 300].map((turn) => <At key={turn} x={0} y={0} turn={turn}><path d="M0 -4C-12 -14 -9 -26 0 -31C9 -26 12 -14 0 -4Z" fill={turn % 120 ? WHITE : HALDI} stroke={INK} strokeWidth="2.5" /></At>)}<Dots at={[[0, 0]]} fill={INK} r={5} /></At>
    <Line d="M58 134Q60 102 80 88" color={WHITE} w={6} /><Shape line={4.5} fill={HALDI} d={oval(120, 58, 14, 12)} />
  </>
);

// field: label colour. mark: the second ink behind the food. frame: the border ink.
export type Label = { field: string; mark: string; frame: string; backdrop: Backdrop; Drawing: () => ReactNode };
const label = (field: string, mark: string, frame: string, backdrop: Backdrop, Drawing: () => ReactNode): Label => ({ field, mark, frame, backdrop, Drawing });

export const labels: Record<string, Label> = {
  "Mysore Masala Dosa": label(SKY, HALDI, INK, "rays", MysoreDosa),
  "Masala Dosa": label(RANI, HALDI, GREEN, "scallop", MasalaDosa),
  "Rava Upma": label(CHILLI, SKY, INK, "zigzag", Upma),
  "Idli Sambar": label(HALDI, SKY, CHILLI, "rays", Idli),
  "Medu Vada": label(HALDI, RANI, INK, "scallop", Vada),
  "Lemon Rice": label(SKY, RANI, HALDI, "arch", LemonRice),
  "Chettinad Chicken": label(HALDI, GREEN, CHILLI, "zigzag", Chettinad),
  "Veg Manchurian": label(GREEN, HALDI, CHILLI, "zigzag", Manchurian),
  "Kung Pao Chicken": label(HALDI, WHITE, CHILLI, "scallop", KungPao),
  "Chilli Paneer": label(SKY, INK, CHILLI, "rays", ChilliPaneer),
  "Schezwan Fried Rice": label(INK, RANI, HALDI, "rays", SchezwanRice),
  "Egg Fried Rice": label(SKY, HALDI, INK, "scallop", EggRice),
  "Veg Hakka Noodles": label(GREEN, SKY, HALDI, "scallop", Noodles),
  "Hyderabadi Chicken Biryani": label(GREEN, HALDI, RANI, "arch", ChickenBiryani),
  "Mutton Biryani": label(RANI, INK, HALDI, "arch", MuttonBiryani),
  "Egg Biryani": label(CHILLI, INK, HALDI, "scallop", EggBiryani),
  "Paneer Biryani": label(SKY, CHILLI, INK, "zigzag", PaneerBiryani),
  "Veg Dum Biryani": label(HALDI, RANI, GREEN, "arch", DumBiryani),
  "Jeera Rice": label(RANI, HALDI, SKY, "rays", JeeraRice),
  "Millet Khichdi": label(GREEN, RANI, SKY, "rays", Khichdi),
  "Pav Bhaji": label(HALDI, SKY, INK, "zigzag", PavBhaji),
  "Vada Pav": label(SKY, RANI, HALDI, "rays", VadaPav),
  "Pani Puri": label(HALDI, SKY, RANI, "arch", PaniPuri),
  "Dabeli": label(SKY, HALDI, CHILLI, "zigzag", Dabeli),
  "Bhel Puri": label(RANI, SKY, HALDI, "rays", Bhel),
  "Chicken Kathi Roll": label(GREEN, CHILLI, HALDI, "rays", KathiRoll),
  "Sprouts Chaat": label(CHILLI, HALDI, SKY, "arch", Sprouts),
  "Paneer Tikka Salad": label(HALDI, CHILLI, GREEN, "rays", TikkaSalad),
  "Quinoa Salad": label(RANI, INK, HALDI, "zigzag", QuinoaSalad),
  "Grilled Chicken Bowl": label(SKY, GREEN, CHILLI, "zigzag", ChickenBowl),
  "Rasmalai": label(GREEN, HALDI, RANI, "scallop", Rasmalai),
  "Fruit Custard": label(SKY, GREEN, RANI, "arch", Custard),
  "Peanut Chikki": label(RANI, SKY, GREEN, "scallop", Chikki),
  "Gulab Jamun": label(HALDI, RANI, CHILLI, "arch", GulabJamun),
  "Chocolate Brownie": label(HALDI, SKY, RANI, "rays", Brownie),
  "Chole Bhature": label(GREEN, SKY, HALDI, "zigzag", Chole),
  "Dal Makhani": label(SKY, RANI, INK, "zigzag", DalMakhani),
  "Aloo Paratha": label(CHILLI, INK, HALDI, "rays", Paratha),
  "Rogan Josh": label(SKY, RANI, HALDI, "arch", RoganJosh),
  "Butter Chicken": label(RANI, INK, HALDI, "scallop", ButterChicken),
  "Paneer Butter Masala": label(GREEN, INK, HALDI, "arch", PaneerMakhani),
  "Kadai Paneer": label(HALDI, CHILLI, INK, "scallop", KadaiPaneer),
  "Veg Thali": label(RANI, HALDI, GREEN, "zigzag", Thali),
  "Fish Fry": label(SKY, CHILLI, INK, "scallop", FishFry),
  "Crab Masala": label(GREEN, SKY, HALDI, "arch", Crab),
  "Prawn Curry": label(SKY, GREEN, HALDI, "scallop", PrawnCurry),
};
