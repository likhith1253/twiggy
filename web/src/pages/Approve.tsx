import { useState } from "react";
import { Alert, Link, Loading } from "../components/bits";
import { Bill } from "../components/order";
import { api, type Approval } from "../lib/api";
import { rupees } from "../lib/format";
import { useAction, useLoad } from "../lib/hooks";

export function Approve({ id }: { id: string }) {
  const path = `/api/approvals/${encodeURIComponent(id)}`;
  const { data: order, error, status, reload } = useLoad<Approval>(path);
  const [done, setDone] = useState(false);
  const [declined, setDeclined] = useState(false);
  const approve = useAction(async () => {
    try {
      await api(path, { method: "POST" });
      setDone(true);
    } catch (e) {
      await reload(); // it may have expired while this page was open
      throw e;
    }
  });

  if (error)
    return (
      <div className="page narrow">
        <h1>{status === 404 ? "Can't find that order" : "Couldn't load the order"}</h1>
        <p>
          {status === 404
            ? "The link may be incomplete, or it belongs to a different account. Check which account you're logged in to."
            : error}
        </p>
        <button className="btn" onClick={reload}>
          Try again
        </button>
      </div>
    );
  if (!order) return <Loading what="the order" />;

  const placed = order.ordered;
  const closed = order.expired && !placed;
  const approved = (done || order.approved) && !closed && !placed;
  return (
    <div className="page narrow">
      <h1 role="status">
        {placed ? "Already ordered" : approved ? "Approved" : closed ? "This approval has expired" : declined ? "Not approved" : "Approve this order?"}
      </h1>
      <p className="lead">
        {placed
          ? "This order has been placed. You can follow it in your orders."
          : approved
          ? "Go back to your assistant and tell it you approved. It places the order from there, so nothing is ordered until it does."
          : closed
            ? "Nothing was ordered. Ask your assistant to check the price again and send a new link."
            : declined
              ? "Nothing was ordered. You can tell your assistant what to change."
              : `${order.asked_by ?? "Your AI assistant"} put this together. It can only be ordered if you approve.`}
      </p>
      <section className="paper" aria-label="The order">
        <header>
          <h2>{order.restaurant?.name}</h2>
          <p>About {order.eta_minutes} min after ordering</p>
        </header>
        <Bill order={order} />
        <p>
          <span className="muted">To</span> {order.address}
        </p>
        {(order.over_budget_by > 0 || order.untracked_allergens.length > 0) && (
          <ul className="notes">
            {order.over_budget_by > 0 && <li>This is {rupees(order.over_budget_by)} over your usual budget.</li>}
            {order.untracked_allergens.length > 0 && (
              <li>
                Restaurants don't label {order.untracked_allergens.join(", ")}, so we only matched dish names.
              </li>
            )}
          </ul>
        )}
        <Alert>{approve.error}</Alert>
        {!placed && !approved && !closed && !declined && (
          <div className="decide">
            <button className="btn main big" disabled={approve.busy} onClick={() => approve.run()}>
              Approve {rupees(order.total)}
            </button>
            <button className="btn" disabled={approve.busy} onClick={() => setDeclined(true)}>
              Don't approve
            </button>
          </div>
        )}
      </section>
      {(placed || approved || closed || declined) && (
        <Link className="btn" to="/orders">
          See your orders
        </Link>
      )}
    </div>
  );
}
