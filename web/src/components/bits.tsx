import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Steam } from "../art/ornaments";
import type { Dish } from "../lib/api";
import { blocks, rupees } from "../lib/format";
import { navigate } from "../lib/hooks";
import { MOVE, still } from "../lib/motion";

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

/** An amount that counts to its new value. Screen readers only ever get the final one. */
export function Money({ value }: { value: number }) {
  const box = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  useLayoutEffect(() => {
    const el = box.current!;
    const from = shown.current;
    if (from === value || still()) {
      shown.current = value;
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, now - start) / MOVE);
      shown.current = Math.round(from + (value - from) * (1 - (1 - t) ** 3));
      el.textContent = rupees(shown.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    el.textContent = rupees(from);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <>
      <span ref={box} className="num" aria-hidden="true">
        {rupees(value)}
      </span>
      <span className="sr">{rupees(value)}</span>
    </>
  );
}

/** Text arrives in lumps, so while it streams it is shown at an even pace a moment behind. */
export function Streamed({ text, live }: { text: string; live: boolean }) {
  const [shown, setShown] = useState(live ? 0 : text.length);
  const smooth = live && !still();
  useEffect(() => {
    if (!smooth) return;
    const id = requestAnimationFrame(() => setShown((n) => (n < text.length ? n + Math.ceil((text.length - n) / 9) : n)));
    return () => cancelAnimationFrame(id);
  }, [smooth, shown, text]);
  return <RichText text={smooth ? text.slice(0, shown) : text} />;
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

/** A painted roadside sign for trouble that isn't the person's fault. */
export function Sign({ message, children }: { message: string; children?: ReactNode }) {
  const title = /can't reach|connection/i.test(message)
    ? "No signal"
    : /busy|too many|minute|second|still working/i.test(message)
      ? "Rush hour"
      : "Road closed";
  return (
    <div className="sign" role="alert">
      <b className="sign-title">{title}</b>
      <p>{message}</p>
      {children}
    </div>
  );
}

export const Problem = ({ message, retry }: { message: string; retry: () => void }) => (
  <Sign message={message}>
    <button className="btn" onClick={retry}>
      Try again
    </button>
  </Sign>
);

export const Loading = ({ what }: { what: string }) => (
  <div className="loading" role="status">
    <Steam />
    Loading {what}
  </div>
);

export const Masthead = ({ title, children }: { title: string; children?: ReactNode }) => (
  <header className="masthead">
    <h1>{title}</h1>
    {children}
  </header>
);

type SheetProps = { title: string; onClose: () => void; children: ReactNode; className?: string };

/** A native dialog, so focus stays inside it and Esc closes it. */
export function Sheet({ title, onClose, children, className = "" }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`sheet ${className}`}
      aria-labelledby="sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-body">
        <header>
          <h2 id="sheet-title">{title}</h2>
          <button className="btn small" onClick={onClose}>
            Close
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
