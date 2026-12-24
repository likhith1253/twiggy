import { useState } from "react";
import { api, ApiError, type Cart, type Order, type User } from "../lib/api";
import { atStake, isGuest } from "../lib/guest";
import { useAction } from "../lib/hooks";
import { Alert, Sheet } from "./bits";

/** The way out: "Exit demo" for guests, "Log out" for everyone else. */
export function Leave({ user, onOut }: { user: User; onOut: () => void }) {
  const guest = isGuest(user);
  const label = guest ? "Exit demo" : "Log out";
  const [ask, setAsk] = useState<string | null>(null); // null: the question is closed
  const leave = useAction(async (sure: boolean) => {
    try {
      if (guest && !sure) {
        const loses = atStake(...(await Promise.all([api<Cart>("/api/cart"), api<Order[]>("/api/orders")])));
        if (loses) return setAsk(loses);
      }
      // Nobody can log in to a demo account again, so it is deleted.
      await (guest ? api("/api/me", { method: "DELETE" }) : api("/api/logout", { method: "POST" }));
    } catch (e) {
      // 401: another tab already left, or an earlier try worked and only its answer got lost.
      if (!(e instanceof ApiError && e.status === 401)) {
        setAsk((now) => now ?? "");
        throw e;
      }
    }
    onOut();
  });
  const stay = () => leave.busy || setAsk(null);
  return (
    <>
      <button className="btn small leave" disabled={leave.busy} onClick={() => leave.run(false)}>
        {label}
      </button>
      {ask !== null && (
        <Sheet title={guest ? "Exit the demo?" : "Log out?"} onClose={stay}>
          {guest && <p>{ask} The demo cart and orders go away when you exit, and you can't get them back.</p>}
          <Alert>{leave.error}</Alert>
          <div className="row">
            <button className="btn main" disabled={leave.busy} onClick={() => leave.run(true)}>
              {label}
            </button>
            <button className="btn" disabled={leave.busy} onClick={stay}>
              {guest ? "Stay in the demo" : "Stay logged in"}
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
