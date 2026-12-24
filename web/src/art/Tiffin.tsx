import type { CSSProperties } from "react";
import { At, CHILLI, Dots, GREEN, HALDI, INK, Line, oval, RANI, Shape, SKY, STEEL, Tube, WHITE } from "./parts";

const TIER = 40; // height of one tier
const FLOOR = 262; // where the lowest tier stands

/** What the sign painter put on each tier, bottom to top. Drawn from the tier's top left corner. */
const paint = [
  { color: RANI, art: <>{[18, 60, 102].map((x) => <At key={x} x={x} y={20}>{[0, 72, 144, 216, 288].map((turn) => <path key={turn} transform={`rotate(${turn})`} d="M0 -2C-6 -5 -5 -12 0 -13C5 -12 6 -5 0 -2Z" fill={WHITE} />)}<Dots at={[[0, 0]]} r={3.2} fill={HALDI} /></At>)}<Dots at={[[39, 20], [81, 20]]} r={3} fill={HALDI} /></> },
  { color: HALDI, art: <path d="M4 30l10 -18l10 18ZM26 30l10 -18l10 18ZM48 30l10 -18l10 18ZM70 30l10 -18l10 18ZM92 30l10 -18l10 18Z" fill={CHILLI} /> },
  { color: SKY, art: <><Line d="M4 20q9 -13 18 0t19 0t19 0t19 0t19 0t19 0" color={WHITE} w={4.5} /><Dots at={[[13, 25], [51, 25], [89, 25], [32, 14], [70, 14], [108, 14]]} r={3} fill={HALDI} /></> },
  { color: GREEN, art: <><path d="M60 8L78 20L60 32L42 20Z" fill={HALDI} /><Dots at={[[60, 20]]} r={5} fill={RANI} /><path d="M36 20Q22 6 8 20Q22 34 36 20ZM84 20Q98 6 112 20Q98 34 84 20Z" fill={WHITE} /><Dots at={[[22, 20], [98, 20]]} r={3.5} fill={CHILLI} /></> },
];

/** A painted steel tiffin carrier. When `filled` (0 to 4) goes up, the next tier drops in and its clips snap shut. */
export function Tiffin({ filled, className = "" }: { filled: number; className?: string }) {
  const count = Math.min(4, Math.max(0, Math.round(filled) || 0));
  return (
    <svg className={`art-tiffin ${className}`} viewBox="0 0 200 300" aria-hidden="true">
      <path d={oval(103, 282, 82, 9)} fill={INK} opacity=".25" />
      {/* the carrying frame stands behind the tiers */}
      <Tube d="M30 268V74Q30 30 100 30T170 74V268" w={7} fill={STEEL} line={4} />
      <Tube d="M76 31H124" w={14} fill={CHILLI} line={4} /><Line d="M84 28h32" color={HALDI} w={3} />
      {paint.map((_, i) => <path key={i} d={`M44 ${FLOOR - i * TIER - 36}h112v32h-112Z`} fill="none" stroke="#978da8" strokeWidth="3" strokeDasharray="1 8" strokeLinecap="round" opacity={i >= count ? 1 : 0} />)}
      {paint.map(({ color, art }, i) => (
        <g key={i} transform={`translate(40 ${FLOOR - (i + 1) * TIER})`}>
          <g className="art-tier" data-in={i < count ? "" : undefined} style={{ "--art-i": i } as CSSProperties}>
            <Shape line={4.5} fill={STEEL} d="M0 2H120V34Q112 42 60 42T0 34Z" />
            <path d="M2 7H121V33H2Z" fill={color} /><g transform="translate(1 0)">{art}</g>
            <Line d="M0 6H120M0 34Q60 40 120 34" w={2.5} />
            <Shape line={4.5} fill={STEEL} d="M-4 -4H124V5H-4Z" />
            {[-6, 126].map((x) => <g key={x} transform={`translate(${x} 4) scale(${x < 0 ? 1 : -1} 1)`}><g className="art-clip"><Shape line={3.5} fill={HALDI} d="M-6 -6H4V24Q-1 30 -6 24Z" /><Dots at={[[-1, 0]]} r={2.5} fill={INK} /></g></g>)}
          </g>
        </g>
      ))}
      {/* the lid rides on whatever is stacked */}
      <g className="art-lid" style={{ transform: `translateY(${(4 - count) * TIER}px)` }}>
        <Shape line={4.5} fill={STEEL} d="M38 100Q40 76 100 74T162 100Z" /><Line d="M54 90Q66 82 92 81" color={WHITE} w={5} />
        <Line d="M112 84l8 1M128 87l8 3M142 92l7 3" color={RANI} w={5} /><Shape line={4.5} fill={STEEL} d="M34 96H166V104H34Z" /><Shape line={4} fill={HALDI} d={oval(100, 68, 10, 8)} />
      </g>
      {count > 0 && <g key={count} className="art-click"><Line w={4} color={CHILLI} d={`M16 ${FLOOR - count * TIER + 8}l-10 -7M14 ${FLOOR - count * TIER + 20}h-12M184 ${FLOOR - count * TIER + 8}l10 -7M186 ${FLOOR - count * TIER + 20}h12`} /></g>}
      <Shape line={4.5} fill={STEEL} d="M24 262H176V274Q176 280 168 280H32Q24 280 24 274Z" /><Dots at={[[44, 271], [72, 271], [100, 271], [128, 271], [156, 271]]} r={3.5} fill={CHILLI} />
    </svg>
  );
}
