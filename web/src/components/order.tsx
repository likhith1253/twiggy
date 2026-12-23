import { useEffect, useState } from "react";
import { api, ApiError, serverNow, type Order, type Preview, type Receipt, type Snapshot, type Status } from "../lib/api";
import { countdown, rupees } from "../lib/format";
import { useAction } from "../lib/hooks";
import { Alert, Tiffin } from "./bits";
import { slipText } from "./fields";

export function Bill({ order }: { order: Pick<Snapshot, "items" | "total"> }) {
  return (
    <table className="bill">
      <caption className="sr">Items and total</caption>
      <tbody>
        {order.items.map((i) => (
          <tr key={i.dish_id + i.for}>
            <td className="num">{i.quantity} ×</td>
            <th scope="row">
              {i.name}
              {i.for && <small>for {i.for}</small>}
            </th>
            <td className="num">{rupees(i.line_total)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td />
          <th scope="row">Total</th>
          <td className="num">{rupees(order.total)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

export type PreviewState = "open" | "again" | "stale" | "ordered" | "declined";

export function PreviewCard(props: {
  preview: Preview;
  state: PreviewState;
  busy: boolean;
  onConfirm: () => void;
  onDecline: () => void;
  onRefresh: () => void;
}) {
  const { preview, state, busy } = props;
  const [now, setNow] = useState(serverNow);
  const live = state === "open" || state === "again";
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setNow(serverNow()), 1000);
    return () => clearInterval(id);
  }, [live]);
  const left = Date.parse(preview.expires_at) - now;

  if (state === "ordered") return <p className="muted settled">You confirmed {rupees(preview.total)}.</p>;
  if (state === "declined") return <p className="muted settled">Not ordered. Your cart is still here.</p>;

  const old = state === "stale" || left <= 0;
  return (
    <section className="ticket" aria-label="Order preview">
      <header>
        <h2>{preview.restaurant?.name}</h2>
        <p className="muted">Arrives in about {preview.eta_minutes} min</p>
      </header>
      <Bill order={preview} />
      <p>
        <span className="muted">To</span> {preview.address}
      </p>
      {preview.notes.length > 0 && (
        <ul className="notes">
          {preview.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {old ? (
        <>
          <p role="status">
            {left <= 0 ? "This price check has expired." : "Your cart changed after this price check."} Nothing was ordered.
          </p>
          <button className="btn main" disabled={busy} onClick={props.onRefresh}>
            Check prices again
          </button>
        </>
      ) : (
        <>
          {state === "again" && (
            <p className="again" role="alert">
              This is a big order. Confirm {rupees(preview.total)} once more to place it.
            </p>
          )}
          <div className="row">
            <button className="btn main" disabled={busy} onClick={props.onConfirm}>
              {state === "again" ? `Yes, order for ${rupees(preview.total)}` : "Confirm order"}
            </button>
            <button className="btn" disabled={busy} onClick={props.onDecline}>
              Not yet
            </button>
          </div>
          <p className="muted small">
            Price held for <span className="num">{countdown(left)}</span>. No payment is taken in this demo.
          </p>
        </>
      )}
    </section>
  );
}

const STAGES: [Status, string][] = [
  ["PLACED", "Order placed"],
  ["ACCEPTED", "Restaurant accepted"],
  ["PREPARING", "Being cooked"],
  ["OUT_FOR_DELIVERY", "On the way"],
  ["DELIVERED", "Delivered"],
];
export const statusText = (s: Status) => STAGES.find(([name]) => name === s)?.[1] ?? "Cancelled";
export const isOver = (o: Order) => o.status === "DELIVERED" || o.status === "CANCELLED";

function useLiveOrder(first: Order) {
  const [order, setOrder] = useState(first);
  const [lost, setLost] = useState(false);
  const over = isOver(order);
  useEffect(() => {
    if (over) return;
    const url = `/api/orders/${encodeURIComponent(first.order_id)}`;
    let source: EventSource;
    let timer = 0;
    function connect() {
      source = new EventSource(`${url}/live`);
      source.onopen = () => setLost(false);
      source.onmessage = (e) => setOrder(JSON.parse(e.data));
      source.onerror = () => {
        setLost(true);
        // The browser retries by itself unless the server refused, which it reports as CLOSED.
        if (source.readyState === EventSource.CLOSED) timer = window.setTimeout(retry, 3000);
      };
    }
    async function retry() {
      try {
        setOrder(await api<Order>(url));
        connect();
      } catch (e) {
        const gone = e instanceof ApiError && (e.status === 401 || e.status === 404);
        if (!gone) timer = window.setTimeout(retry, 5000);
      }
    }
    connect();
    return () => {
      source.close();
      clearTimeout(timer);
    };
  }, [first.order_id, over]);
  return { order, setOrder, lost: lost && !over };
}

export function Tracker({ first }: { first: Order }) {
  const { order, setOrder, lost } = useLiveOrder(first);
  const cancel = useAction(async () => {
    setOrder(await api<Order>(`/api/orders/${encodeURIComponent(order.order_id)}/cancel`, { method: "POST" }));
  });
  const step = STAGES.findIndex(([name]) => name === order.status) + 1;
  return (
    <section className="ticket tracker" aria-label={`Order from ${order.restaurant.name}`}>
      <div className="track">
        <Tiffin filled={step} />
        <div>
          <p className="muted">{order.restaurant.name}</p>
          <h2 role="status">{statusText(order.status)}</h2>
          {!isOver(order) && (
            <p>
              About <b className="num">{order.minutes_left} min</b> left
            </p>
          )}
          {order.status === "CANCELLED" ? (
            <p>Nothing will be delivered.</p>
          ) : (
            <ol className="stages">
              {STAGES.map(([name, label], i) => (
                <li key={name} className={i < step ? "done" : ""} aria-current={i === step - 1 ? "step" : undefined}>
                  {label}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
      {lost && (
        <p className="again" role="status">
          Reconnecting. The status may be a little old.
        </p>
      )}
      <Alert>{cancel.error}</Alert>
      {order.can_cancel && (
        <button className="btn" disabled={cancel.busy} onClick={() => cancel.run()}>
          Cancel order
        </button>
      )}
      <OrderDetails order={order} />
      {!isOver(order) && <p className="muted small">Demo orders run faster than real time.</p>}
    </section>
  );
}

function evidenceText({ evidence, assistant }: Receipt) {
  if (evidence === "human_tapped") return "You approved this exact order on Twiggy.";
  if (evidence === "client_prompted") return `${assistant} asked you in its own app and told us you said yes. We didn't see it ourselves.`;
  return `Only ${assistant}'s word. It used a valid order code, but nobody approved this on Twiggy.`;
}

export function OrderDetails({ order }: { order: Order }) {
  const { receipt } = order;
  const self = receipt.kind === "session";
  return (
    <details className="receipt">
      <summary>Receipt, {rupees(order.total)}</summary>
      <Bill order={order} />
      <dl>
        <dt>Ordered by</dt>
        <dd>{self ? "You, on Twiggy" : receipt.assistant}</dd>
        {!self && (
          <>
            <dt>It was allowed to</dt>
            <dd>{slipText(receipt.permission, receipt.auto_limit)}</dd>
          </>
        )}
        <dt>Proof of your yes</dt>
        <dd>{evidenceText(receipt)}</dd>
        <dt>Checked before ordering</dt>
        <dd>{receipt.checks.join(", ")}</dd>
        <dt>Address</dt>
        <dd>{order.address}</dd>
        <dt>Order number</dt>
        <dd className="code">{order.order_id}</dd>
      </dl>
    </details>
  );
}
