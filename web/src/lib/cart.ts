import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, messageOf, type Cart, type Item, type Preview } from "./api";

export type Conflict = { dish_id: string; quantity: number; removes: string[] };

/** The cart shown on screen is always the server's last answer. */
export function useCart() {
  const [cart, setCart] = useState<Cart | null>(null);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const latest = useRef<Cart | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  /** Returns the dishes this change added. */
  const show = useCallback((next: Cart): string[] => {
    const before = latest.current?.items ?? [];
    latest.current = next;
    setCart(next);
    const had = (id: string) => before.find((i) => i.dish_id === id && !i.for)?.quantity ?? 0;
    return next.items.filter((i) => !i.for && i.quantity > had(i.dish_id)).map((i) => i.dish_id);
  }, []);

  // One change at a time, so quick taps on + never work from an old quantity.
  const enqueue = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    const done = queue.current.then(job);
    queue.current = done.catch(() => {});
    return done;
  }, []);

  const refresh = useCallback(
    () => enqueue(async () => void show(await api<Cart>("/api/cart"))).catch((e) => setError(messageOf(e))),
    [enqueue, show],
  );
  useEffect(() => {
    void refresh();
    // Another tab or an assistant may have changed the cart while this tab was hidden.
    const back = () => document.hidden || void refresh();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [refresh]);

  async function send(body: { dish_id: string; quantity: number; mode?: string; replace_cart?: boolean }) {
    setError("");
    try {
      show(await api<Cart>("/api/cart", { body }));
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === "DIFFERENT_RESTAURANT")
        setConflict({ ...body, removes: (e.data.would_remove as string[]) ?? [] });
      else {
        // The change may have worked and only its answer got lost.
        if (e instanceof ApiError && !e.status) await api<Cart>("/api/cart").then(show, () => {});
        setError(messageOf(e));
      }
      return false;
    }
  }

  return {
    cart,
    error,
    conflict,
    show,
    refresh,
    add: (dish_id: string) => enqueue(() => send({ dish_id, quantity: 1 })),
    step: (item: Item, by: number) =>
      enqueue(() => {
        // "Add one" is right even if this screen is behind another device.
        if (by === 1) return send({ dish_id: item.dish_id, quantity: 1 });
        const now = latest.current?.items.find((i) => i.dish_id === item.dish_id && !i.for);
        return send({ dish_id: item.dish_id, quantity: Math.max(0, (now?.quantity ?? 0) + by), mode: "set" });
      }),
    removeFor: (item: Item) =>
      enqueue(async () =>
        show(await api<Cart>(`/api/cart/${item.dish_id}/${encodeURIComponent(item.for!)}`, { method: "DELETE" })),
      ).catch((e) => setError(messageOf(e))),
    replace: () => {
      const { dish_id, quantity } = conflict!;
      setConflict(null);
      return enqueue(() => send({ dish_id, quantity, replace_cart: true }));
    },
    keep: () => setConflict(null),
    preview: () => enqueue(() => api<Preview>("/api/orders/preview", { method: "POST" })),
  };
}
export type CartControl = ReturnType<typeof useCart>;

export const GROUP = "twiggy_group";
export const forgetGroup = () => localStorage.removeItem(GROUP);
