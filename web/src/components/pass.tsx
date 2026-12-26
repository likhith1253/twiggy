import { useState, type ReactNode } from "react";
import type { Permission } from "../lib/api";

export const SLIPS: Record<Permission, [string, string]> = {
  cart: ["Fill my cart only", "It can search and add dishes. It can't place an order."],
  tap: ["Order after I tap approve", "Every order waits for you to press Approve here on Twiggy."],
  auto: ["Order alone, within my budget", "You set the amount for a day. It orders without asking until that is used up, then it needs your approval."],
};
export function slipText(permission: Permission, limit: number | null) {
  if (permission !== "auto") return SLIPS[permission][0];
  return limit === null ? "Order alone, no limit" : `Order alone, up to ₹${limit.toLocaleString("en-IN")} a day`;
}

/** The picture on each pass: a locked bag, your own hand, a rider who has already left. */
export function PassArt({ kind }: { kind: Permission }) {
  return (
    <svg className="pass-art" viewBox="0 0 160 120" aria-hidden="true">
      {kind === "cart" && (
        <>
          <path className="a" d="M38 42h84l10 72H28Z" />
          <path className="line" d="M58 50V32a22 22 0 0 1 44 0v18" />
          <path className="b" d="M36 56h88l2 12H34Z" />
          <path className="line" d="M70 84v-6a10 10 0 0 1 20 0v6" />
          <rect className="c" x="62" y="82" width="36" height="26" rx="5" />
          <circle className="hole" cx="80" cy="93" r="4" />
          <path className="hole" d="M78 94h4l2 9h-8Z" />
        </>
      )}
      {kind === "tap" && (
        <>
          <path className="ray" d="M80 8v14M44 16l8 13M116 16l-8 13M22 42l14 7M138 42l-14 7" />
          <path
            className="a"
            d="M70 120c-14-12-30-24-36-34-5-9 6-16 14-9l14 12V42c0-12 17-12 17 0v24c0-9 15-9 15 1v4c1-8 14-7 14 2v5c2-6 13-5 13 4v20c0 8-3 13-6 18Z"
          />
          <path className="line thin" d="M79 66v16M94 71v12M108 78v8" />
          <circle className="b" cx="90" cy="101" r="9" />
          <path className="line thin" d="M90 86v4M90 112v4M75 101h4M101 101h4M80 91l3 3M97 108l3 3M100 91l-3 3M83 108l-3 3" />
          <rect className="c" x="65" y="38" width="11" height="12" rx="5" />
        </>
      )}
      {kind === "auto" && (
        <>
          <path className="ray" d="M4 50h26M0 68h20M8 86h18" />
          <rect className="b" x="32" y="30" width="42" height="38" rx="4" />
          <path className="line thin" d="M53 30v38M32 49h42" />
          <path className="a" d="M34 72h50c6 0 8 8 14 8h10l-10-46h-12v-9h22l14 58c12 0 18 8 18 18h-24c0-6-4-10-10-10H88c0 6-4 10-10 10H30c-6-12-4-25 4-29Z" />
          <circle className="wheel" cx="50" cy="101" r="14" />
          <circle className="wheel" cx="128" cy="101" r="14" />
          <circle className="c" cx="50" cy="101" r="5" />
          <circle className="c" cx="128" cy="101" r="5" />
        </>
      )}
    </svg>
  );
}

const VERB: Record<Permission, string> = { cart: "Fills", tap: "Asks", auto: "Orders" };

export const PassFace = ({ kind, children }: { kind: Permission; children?: ReactNode }) => (
  <>
    <span className="pass-verb" aria-hidden="true">
      {VERB[kind]}
    </span>
    <PassArt kind={kind} />
    <span className="pass-text">
      <b>{SLIPS[kind][0]}</b>
      <small>{SLIPS[kind][1]}</small>
      {children}
    </span>
  </>
);

const KINDS: Permission[] = ["cart", "tap", "auto"];

export function PermissionFields() {
  const [permission, setPermission] = useState<Permission>("tap");
  return (
    <fieldset className="passes">
      <legend>What may it do?</legend>
      {KINDS.map((kind) => (
        <div className={`pass ${kind}`} key={kind}>
          <label>
            <input type="radio" name="permission" value={kind} checked={kind === permission} onChange={() => setPermission(kind)} />
            <PassFace kind={kind} />
            <span className="punch" aria-hidden="true" />
          </label>
          {kind === "auto" && permission === "auto" && (
            <label className="field limit">
              Budget for a day (₹)
              <input name="auto_limit" type="number" inputMode="numeric" min={1} max={100000} required defaultValue={300} />
            </label>
          )}
        </div>
      ))}
    </fieldset>
  );
}

export const PassShow = () => (
  <ul className="passes">
    {KINDS.map((kind) => (
      <li className={`pass ${kind}`} key={kind}>
        <PassFace kind={kind} />
      </li>
    ))}
  </ul>
);

export function readPermission(data: FormData) {
  const limit = data.get("auto_limit");
  return { permission: data.get("permission") as Permission, auto_limit: limit ? Number(limit) : null };
}
