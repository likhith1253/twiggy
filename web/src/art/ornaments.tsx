import { useId, type CSSProperties } from "react";
import { CHILLI, Dots, GREEN, HALDI, INK, Line, oval, RANI, scatter, SKY, Tube, WHITE } from "./parts";
import { useAwake } from "./useAwake";

type Props = { className?: string };

/** Three curls of steam. Outlined, so it reads on white and on dark. */
export function Steam({ className = "" }: Props) {
  const ref = useAwake<SVGSVGElement>();
  return (
    <svg ref={ref} className={`art-steam ${className}`} viewBox="0 0 80 80" aria-hidden="true">
      {[18, 40, 62].map((x, i) => (
        <g key={x} className="art-puff" style={{ animationDelay: `${i * -0.9}s` }}>
          <Tube d={`M${x} ${i === 1 ? 66 : 72}c-14 -12 13 -20 0 -34c-8 -9 -3 -16 5 -18`} w={5} fill={WHITE} line={2.5} />
        </g>
      ))}
    </svg>
  );
}

/** Truck-art edging, 36px tall. It repeats across any width, so it needs no scaling. */
export function Border({ className = "" }: Props) {
  const id = useId();
  return (
    <svg className={`art-border ${className}`} height="36" width="100%" aria-hidden="true">
      <defs>
        <pattern id={id} width="72" height="36" patternUnits="userSpaceOnUse">
          <path d="M0 0H72V36H0Z" fill={GREEN} />
          <path d="M0 0H72V8H0Z" fill={HALDI} /><path d="M0 0L6 8L12 0L18 8L24 0L30 8L36 0L42 8L48 0L54 8L60 0L66 8L72 0Z" fill={CHILLI} />
          {/* lotus on the join, diamond in the middle */}
          <path d="M18 32C6 30 2 22 2 17Q9 17 12 21Q12 14 18 10Q24 14 24 21Q27 17 34 17C34 22 30 30 18 32Z" fill={RANI} stroke={INK} strokeWidth="2" strokeLinejoin="round" /><path d="M18 30Q12 24 18 15Q24 24 18 30Z" fill={WHITE} />
          <path d="M54 10L68 21L54 32L40 21Z" fill={HALDI} stroke={INK} strokeWidth="2" strokeLinejoin="round" /><path d="M54 15L61 21L54 27L47 21Z" fill={SKY} />
          <Dots at={[[54, 21]]} r={2.4} fill={WHITE} /><Dots at={[[36, 12], [36, 30], [72, 12], [72, 30], [0, 12], [0, 30]]} r={2.2} fill={WHITE} />
          <Line d="M0 8.5H72M0 35H72M0 1H72" w={2} />
        </pattern>
      </defs>
      <rect width="100%" height="36" fill={`url(#${id})`} />
    </svg>
  );
}

/** A handful of marigold petals thrown for a placed order. Plays once, then leaves nothing behind. */
export function Burst({ className = "" }: Props) {
  const ref = useAwake<SVGSVGElement>();
  return (
    <svg ref={ref} className={`art-burst ${className}`} viewBox="0 0 400 400" aria-hidden="true">
      {scatter(44, 0, 0, 180, 165, 1).map(([x, y], i) => (
        <g key={i} className="art-petal" style={{ "--art-x": `${x}px`, "--art-y": `${y}px`, "--art-r": `${(i * 97) % 360}deg`, animationDelay: `${(i % 6) * 35}ms` } as CSSProperties}>
          {i % 7 === 3 ? (
            <><path d={[0, 1, 2, 3, 4, 5, 6, 7].map((n) => oval(Math.cos(n * 0.785) * 12, Math.sin(n * 0.785) * 12, 7.5)).join("")} fill="#f0901c" stroke={INK} strokeWidth="3" /><path d={oval(0, 0, 12)} fill={HALDI} /><Line d="M-6 -2q6 -6 12 0M-4 5q4 -4 8 0" color="#f0901c" w={3} /></>
          ) : (
            <><path d="M0 15C-15 7 -14 -11 -7 -16L-2 -11L3 -17L7 -11C15 -8 13 8 0 15Z" fill={[HALDI, "#f0901c", HALDI, RANI, "#f0901c"][i % 5]} stroke={INK} strokeWidth="3" strokeLinejoin="round" /><Line d="M0 10Q-3 2 -1 -5" w={2} /></>
          )}
        </g>
      ))}
    </svg>
  );
}
