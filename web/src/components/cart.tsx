import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Border, DishArt, Tiffin } from "../art";
import { api, ApiError, messageOf, type Cart } from "../lib/api";
import { forgetGroup, GROUP, type CartControl } from "../lib/cart";
import { rupees } from "../lib/format";
import { useAction, usePoll } from "../lib/hooks";
import { Alert, Money } from "./bits";

export function CartPanel({ control, busy, onReview }: { control: CartControl; busy: boolean; onReview: () => void }) {
  const { cart, error, step } = control;
  if (!cart) return error ? <Alert>{error}</Alert> : <p className="muted">Loading your cart</p>;
  if (!cart.items.length)
    return (
      <div className="empty">
        <p>Your tiffin is empty. Ask Genie for something, or add a dish from the suggestions.</p>
        <Alert>{error}</Alert>
      </div>
    );
  return (
    <>
      <p className="muted from">From {cart.restaurant?.name}</p>
      <ul className="lines">
        {cart.items.map((i) => (
          <li key={i.dish_id + i.for}>
            <DishArt name={i.name} />
            <div className="line-name">
              <b>{i.name}</b>
              <span className="num">{rupees(i.line_total)}</span>
            </div>
            {i.for ? (
              <div className="qty">
                <span className="muted small">
                  {i.quantity} × for {i.for}
                </span>
                <button className="link" aria-label={`Remove ${i.name} for ${i.for}`} onClick={() => control.removeFor(i)}>
                  Remove
                </button>
              </div>
            ) : (
              <div className="qty">
                <button aria-label={`One less ${i.name}`} onClick={() => step(i, -1)}>
                  −
                </button>
                <span className="num" aria-label={`${i.quantity} in cart`}>
                  {i.quantity}
                </span>
                <button aria-label={`One more ${i.name}`} onClick={() => step(i, 1)}>
                  +
                </button>
                <button className="link" aria-label={`Remove ${i.name}`} onClick={() => step(i, -i.quantity)}>
                  Remove
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="total" role="status">
        <span>Total</span>
        <b>
          <Money value={cart.total} />
        </b>
      </p>
      <Alert>{error}</Alert>
      <button className="btn main full" disabled={busy} onClick={onReview}>
        Review order
      </button>
      <GroupPanel control={control} />
    </>
  );
}

/** One tier per dish, up to four. */
export const tiers = (cart: Cart | null) => Math.min(4, cart?.items.length ?? 0);

export const CartHead = ({ cart }: { cart: Cart | null }) => (
  <div className="cart-head">
    <Border />
    <div data-tiffin>
      <Tiffin filled={tiers(cart)} />
    </div>
  </div>
);

type Share = { name: string; items: { name: string; quantity: number }[]; amount: number };
type GroupInfo = { members: { name: string }[]; open: boolean };

function GroupPanel({ control }: { control: CartControl }) {
  const { refresh } = control;
  const friendsDishes = control.cart!.items.some((i) => i.for);
  // Only the invite code is kept, so the host still sees the group after a reload.
  const [code, setCode] = useState(() => localStorage.getItem(GROUP));
  const [info, setInfo] = useState<GroupInfo>({ members: [], open: true });
  const [split, setSplit] = useState<Share[]>([]);
  const [lost, setLost] = useState("");
  const [warn, setWarn] = useState(false);

  const start = useAction(async () => {
    setWarn(false);
    const { code } = await api<{ code: string }>("/api/groups", { method: "POST" });
    localStorage.setItem(GROUP, code);
    setInfo({ members: [], open: true });
    setSplit([]);
    setCode(code);
    await refresh();
  });
  const tick = useCallback(async () => {
    try {
      const [group, shares] = await Promise.all([
        api<GroupInfo>(`/api/groups/${code}`),
        api<Share[]>(`/api/groups/${code}/split`),
      ]);
      setInfo(group);
      setSplit(shares);
      setLost("");
      await refresh();
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        forgetGroup();
        setCode(null);
      } else setLost(messageOf(e));
    }
  }, [code, refresh]);
  usePoll(tick, 5000, code !== null);
  const close = useAction(async () => {
    await api(`/api/groups/${code}/close`, { method: "POST" });
    await tick();
  });

  const running = code !== null && info.open;
  return (
    <section className="group" aria-labelledby="group-title">
      <h3 id="group-title">Order with friends</h3>
      {running && (
        <>
          <CopyRow label="Invite link" value={`${location.origin}/group/${code}`} />
          <p className="muted small" role="status">
            {info.members.length ? `Joined: ${info.members.map((m) => m.name).join(", ")}` : "Nobody has joined yet."}
          </p>
        </>
      )}
      {code !== null && friendsDishes && (
        <table className="bill">
          <caption>Who pays what</caption>
          <tbody>
            {split.map((s) => (
              <tr key={s.name}>
                <th scope="row">
                  {s.name}
                  <small>{s.items.map((d) => `${d.quantity} × ${d.name}`).join(", ")}</small>
                </th>
                <td className="num">{rupees(s.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Alert>{lost || start.error || close.error}</Alert>
      {running ? (
        <button className="btn full" disabled={close.busy} onClick={() => close.run()}>
          Stop taking dishes
        </button>
      ) : (
        <>
          <p className="muted small">Share a link. Each friend picks dishes that fit their own diet.</p>
          <button className="btn full" disabled={start.busy} onClick={() => (friendsDishes ? setWarn(true) : start.run())}>
            Get an invite link
          </button>
        </>
      )}
      {warn && (
        <Sheet title="Start a new group?" onClose={() => setWarn(false)}>
          <p>If your last group has ended, the dishes those friends added will leave your cart.</p>
          <div className="row">
            <button className="btn main" onClick={() => start.run()}>
              Start new group
            </button>
            <button className="btn" onClick={() => setWarn(false)}>
              Keep the cart
            </button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

export function CopyRow({ label, value }: { label: string; value: string }) {
  const [note, setNote] = useState("");
  const box = useRef<HTMLElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setNote("Copied");
    } catch {
      getSelection()?.selectAllChildren(box.current!);
      setNote("Selected, now press copy");
    }
    setTimeout(() => setNote(""), 2500);
  }
  return (
    <div className="copy">
      <div className="copy-head">
        <span>{label}</span>
        <button className="btn small" onClick={copy} aria-label={`Copy ${label}`}>
          {note || "Copy"}
        </button>
        <span className="sr" role="status">
          {note}
        </span>
      </div>
      <pre>
        <code ref={box}>{value}</code>
      </pre>
    </div>
  );
}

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
