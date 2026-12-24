import type { Cart, Order, User } from "./api";

export const isGuest = (user: User) => /^guest-.+@example\.com$/.test(user.email);

/** What a guest would lose by leaving now. Empty when there is nothing to ask about. */
export function atStake(cart: Pick<Cart, "items">, orders: Pick<Order, "status">[]) {
  if (orders.some((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED")) return "Your order is still on its way.";
  return cart.items.length ? "You still have dishes in your cart." : "";
}
