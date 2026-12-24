import { useState } from "react";
import { api, ApiError, type Order } from "../lib/api";
import { useAction } from "../lib/hooks";
import { rupees } from "../lib/format";
import { Alert } from "./bits";

type Payment = { payment_id: string; amount: number };
type Outcome = "success" | "failure" | "lost_reply";

/** Pay online for an order that is already placed. The server decides what was paid, so after any
 * doubt this reads the order again instead of guessing. */
export function Pay({ order, onOrder, over }: { order: Order; onOrder: (order: Order) => void; over: boolean }) {
  const [payment, setPayment] = useState<Payment | null>(null);
  const [note, setNote] = useState("");
  const url = `/api/orders/${encodeURIComponent(order.order_id)}`;

  /** Runs a step, and if it fails looks up what really happened. */
  async function sure(step: () => Promise<void>) {
    setNote("");
    try {
      await step();
    } catch (e) {
      const now = await api<Order>(url).catch(() => null);
      if (!now) throw new ApiError(0, "UNSURE", "We couldn't check whether this went through. You can safely try again, you won't be charged twice.");
      onOrder(now);
      if (now.payment !== "paid") throw e;
      if (e instanceof ApiError && e.code !== "ALREADY_PAID") setNote("The bank's reply got lost, so we checked. Your payment went through once.");
    }
  }
  const start = useAction(() => sure(async () => setPayment(await api<Payment>(`${url}/pay`, { method: "POST" }))));
  const choose = useAction((outcome: Outcome) =>
    sure(async () => {
      const now = await api<Order>(`/api/test-bank/${payment!.payment_id}`, { body: { outcome } });
      onOrder(now);
      setPayment(null);
      if (now.payment === "on_delivery") setNote("The bank declined it. Nothing was taken. Try again, or pay on delivery.");
    }),
  );

  const done = order.payment === "paid" || order.payment === "refunded";
  if (over && !done) return null;
  return (
    <div className="pay">
      <p role="status">
        {order.payment === "paid" && <b className="stamp">Paid {rupees(order.total)}</b>}
        {order.payment === "refunded" ? `${rupees(order.total)} went back to you. You owe nothing.` : note}
      </p>
      {done ? null : payment ? (
        <section className="bank" aria-labelledby="bank-title">
          <h3 id="bank-title">Test bank</h3>
          <p>
            Pay {rupees(payment.amount)} to {order.restaurant.name}. This is a pretend bank and no real money moves, so try any ending.
          </p>
          <div className="decide">
            <button className="btn main" disabled={choose.busy} onClick={() => choose.run("success")}>
              Approve
            </button>
            <button className="btn" disabled={choose.busy} onClick={() => choose.run("failure")}>
              Decline
            </button>
            <button className="btn" disabled={choose.busy} onClick={() => choose.run("lost_reply")}>
              Approve, but lose the reply
            </button>
            <button className="btn" disabled={choose.busy} onClick={() => setPayment(null)}>
              Close
            </button>
          </div>
          <Alert>{choose.error}</Alert>
        </section>
      ) : (
        <>
          <button className="btn main" disabled={start.busy} onClick={() => start.run()}>
            Pay {rupees(order.total)} now
          </button>{" "}
          <span className="muted small">or pay on delivery</span>
          <Alert>{start.error}</Alert>
        </>
      )}
    </div>
  );
}
