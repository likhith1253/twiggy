import type { ComponentProps, ReactNode } from "react";
import type { Dish } from "../lib/api";
import { blocks } from "../lib/format";
import { navigate } from "../lib/hooks";

export function Link({ to, ...rest }: { to: string } & ComponentProps<"a">) {
  return (
    <a
      {...rest}
      href={to}
      onClick={(e) => {
        rest.onClick?.(e);
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
        e.preventDefault();
        navigate(to);
      }}
    />
  );
}

const PATHS = {
  mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3",
  send: "M12 20V5M5 12l7-7 7 7",
  close: "M6 6l12 12M18 6L6 18",
  menu: "M4 7h16M4 12h16M4 17h16",
  sound: "M5 9v6h3l5 4V5L8 9H5ZM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11",
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

const VEG = { veg: "Veg", egg: "Contains egg", nonveg: "Non-veg" };
/** The square mark printed on Indian food packets. */
export const VegMark = ({ type }: { type: Dish["veg_type"] }) => (
  <svg className={`vegmark ${type}`} viewBox="0 0 16 16" role="img" aria-label={VEG[type]}>
    <title>{VEG[type]}</title>
    <rect x="1" y="1" width="14" height="14" rx="2" />
    {type === "veg" ? <circle cx="8" cy="8" r="3.6" /> : <path d="M8 4l4.2 7.6H3.8Z" />}
  </svg>
);

/** A steel tiffin carrier. Tiers fill from the bottom as an order moves along. */
export function Tiffin({ filled = 0, tiers = 5 }: { filled?: number; tiers?: number }) {
  const h = 21;
  const base = 38 + tiers * h;
  return (
    <svg className="tiffin" viewBox={`0 0 120 ${base + 12}`} aria-hidden="true">
      <rect className="frame" x="8" y="9" width="104" height={base - 1} rx="24" />
      <rect className="grip" x="38" y="3" width="44" height="12" rx="6" />
      <path className="lid" d="M20 36 q0-10 14-10 h52 q14 0 14 10Z" />
      {Array.from({ length: tiers }, (_, i) => (
        <rect
          key={i}
          className={tiers - i <= filled ? "tier full" : "tier"}
          x="18"
          y={38 + i * h}
          width="84"
          height={h - 3}
          rx="4"
        />
      ))}
    </svg>
  );
}

export function RichText({ text }: { text: string }) {
  return blocks(text).map((block, b) => {
    const lines = block.lines.map((line) => line.map((s, i) => (s.bold ? <strong key={i}>{s.text}</strong> : s.text)));
    if (block.type === "p")
      return (
        <p key={b}>
          {lines.map((line, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {line}
            </span>
          ))}
        </p>
      );
    const List = block.type;
    return (
      <List key={b}>
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </List>
    );
  });
}

export const Alert = ({ children }: { children?: ReactNode }) =>
  children ? (
    <p className="alert" role="alert">
      {children}
    </p>
  ) : null;

export function Problem({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="panel">
      <Alert>{message}</Alert>
      <button className="btn" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

export const Loading = ({ what }: { what: string }) => (
  <p className="muted loading" role="status">
    Loading {what}
  </p>
);
