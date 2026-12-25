import { useState } from "react";
import { DishArt, Tiffin } from "../art";
import { Alert, Link, Loading, Masthead, Problem } from "../components/bits";
import { isOver, OrderDetails, statusText, Tracker } from "../components/order";
import { api, ApiError, type Cart, type Order } from "../lib/api";
import { navigate, useAction, useLoad } from "../lib/hooks";

export function Orders() {
  const { data, error, reload } = useLoad<Order[]>("/api/orders");
  return (
    <div className="page">
      <Masthead title="Your orders" />
      {error ? (
        <Problem message={error} retry={reload} />
      ) : !data ? (
        <Loading what="your orders" />
      ) : data.length === 0 ? (
        <div className="empty">
          <Tiffin filled={0} />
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
                  <div className="plates">
                    {o.items.slice(0, 3).map((i) => (
                      <DishArt key={i.name} name={i.name} />
                    ))}
                  </div>
                  <header>
                    <h2>{o.restaurant.name}</h2>
                    <p className="muted">
                      {statusText(o.status)},{" "}
                      {new Date(o.placed_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                    </p>
                  </header>
                  <p>{o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
                  <Again order={o} />
                  <OrderDetails order={o} />
                </article>
              ) : (
                <Tracker first={o} />
              )}
            </li>
          ))}
        </ul>
      )}
      {data && data.length >= 50 && <p className="muted">These are your latest 50 orders.</p>}
    </div>
  );
}

/** Fills the cart with an old order. It never orders by itself, and asks before emptying a cart. */
function Again({ order }: { order: Order }) {
  const [removes, setRemoves] = useState<string[] | null>(null);
  const [filled, setFilled] = useState<string[] | null>(null); // the dishes that were left out
  const again = useAction(async () => {
    try {
      const cart = await api<Cart & { left_out: string[] }>(`/api/orders/${order.order_id}/again`, { body: { replace_cart: !!removes } });
      if (cart.left_out.length) setFilled(cart.left_out);
      else navigate("/");
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== "CART_NOT_EMPTY") throw e;
      setRemoves(e.data.would_remove as string[]);
    }
  });
  if (filled)
    return (
      <p role="status">
        Left out {filled.join(", ")}, because you can't have it right now. The rest is in <Link to="/">your cart</Link>.
      </p>
    );
  return (
    <div className="row">
      {removes && <p role="status">This takes {removes.join(", ")} out of your cart.</p>}
      <button className="btn" disabled={again.busy} onClick={() => again.run()}>
        {removes ? "Replace my cart" : "Order again"}
      </button>
      {removes && (
        <button className="btn" onClick={() => setRemoves(null)}>
          Keep my cart
        </button>
      )}
      <Alert>{again.error}</Alert>
    </div>
  );
}
