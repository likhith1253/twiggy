import { Link, Loading, Problem, Tiffin } from "../components/bits";
import { isOver, OrderDetails, statusText, Tracker } from "../components/order";
import type { Order } from "../lib/api";
import { useLoad } from "../lib/hooks";

export function Orders() {
  const { data, error, reload } = useLoad<Order[]>("/api/orders");
  return (
    <div className="page">
      <h1>Your orders</h1>
      {error ? (
        <Problem message={error} retry={reload} />
      ) : !data ? (
        <Loading what="your orders" />
      ) : data.length === 0 ? (
        <div className="empty">
          <Tiffin />
          <p>Nothing ordered yet.</p>
          <Link className="btn main" to="/">
            Ask Genie for food
          </Link>
        </div>
      ) : (
        <ul className="orders">
          {data.map((o) => (
            <li key={o.order_id}>
              {isOver(o) ? (
                <article className="ticket">
                  <header>
                    <h2>{o.restaurant.name}</h2>
                    <p className="muted">
                      {statusText(o.status)},{" "}
                      {new Date(o.placed_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                    </p>
                  </header>
                  <p>{o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
                  <OrderDetails order={o} />
                </article>
              ) : (
                <Tracker first={o} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
