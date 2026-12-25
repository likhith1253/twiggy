import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

/** Dev server only, with MOCK=1: a scripted Genie over the real cart and order API, so the chat
 * can be worked on without an AI key. Try "yes", "no", "drop", "fail", or any dish name. */
export function mock(api: string): Plugin {
  async function chat(req: IncomingMessage, res: ServerResponse) {
    if (req.url === "/language") return res.end("[]");
    if (req.method === "GET") return res.end('{"messages":[],"pending":null}');
    if (req.method === "DELETE") return res.end('{"ok":true}');
    let raw = "";
    for await (const piece of req) raw += piece;
    const message: string = JSON.parse(raw).message;

    const call = async (path: string, body?: unknown, method = body ? "POST" : "GET") => {
      const r = await fetch(api + path, {
        method,
        headers: { cookie: req.headers.cookie ?? "", "content-type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { ok: r.ok, body: await r.json() };
    };
    const wait = (ms: number) => new Promise((go) => setTimeout(go, ms));
    res.setHeader("content-type", "text/event-stream");
    const send = (frame: object) => res.write(`data: ${JSON.stringify(frame)}\n\n`);
    const say = async (text: string) => {
      for (const delta of text.split(/(?<= )/)) {
        send({ type: "text", delta });
        await wait(25);
      }
    };
    let n = 0;
    const tool = async (name: string, args: object, path: string, body?: unknown, method?: string) => {
      const id = `t${n++}`;
      const start = Date.now();
      send({ type: "tool_start", id, name, args });
      await wait(300);
      const r = await call(path, body, method);
      const found = r.ok ? r.body.restaurants : undefined;
      const dishes = found?.flatMap((x: { id: string; name: string; dishes: object[] }) =>
        x.dishes.map((d) => ({ ...d, restaurant: x.name, restaurant_id: x.id })),
      );
      const summary = !r.ok ? r.body.message : dishes ? `${dishes.length} dishes at ${found.length} restaurants` : "Done";
      send({ type: "tool_end", id, name, ok: r.ok, summary, ms: Date.now() - start, dishes: dishes?.slice(0, 8) });
      return r;
    };

    if (message === "fail") {
      send({ type: "error", message: "Genie is busy right now. Try again in a minute." });
      return res.end();
    }
    if (message === "drop") {
      await say("Let me have a look at ");
      return res.end();
    }
    if (message === "no") await say("No problem. Your cart is still here.");
    else if (message === "yes") {
      const preview = await call("/api/orders/preview", {});
      const placed = await tool("place_order", {}, "/api/orders", { confirmation_id: preview.body.confirmation_id });
      if (placed.body.order) send({ type: "order", order: placed.body.order });
      send({ type: "cart", cart: (await call("/api/cart")).body });
      await say(placed.ok ? "Done. The kitchen has your order." : "That didn't go through.");
    } else {
      const query = message.length < 20 ? message : "";
      const found = await tool("search_restaurants", { query, max_price: 300 }, `/api/search?max_price=300&query=${encodeURIComponent(query)}`);
      const dish = found.body.restaurants?.[0]?.dishes[0];
      if (!dish) await say("I couldn't find that near you. Want to try something else?");
      else {
        const cart = await tool("add_to_cart", { dish_id: dish.id }, "/api/cart", { dish_id: dish.id, replace_cart: true });
        if (cart.ok) send({ type: "cart", cart: cart.body });
        const preview = await tool("preview_order", {}, "/api/orders/preview", {});
        await say(`I picked **${dish.name}** for ₹${dish.price}.\n\n- Rated ${dish.rating}\n- About ${dish.eta_minutes} minutes\n\nShall I order it?`);
        if (preview.ok) send({ type: "preview", preview: preview.body });
      }
    }
    send({ type: "done" });
    res.end();
  }

  return {
    name: "mock-genie",
    apply: "serve",
    configureServer: (server) => {
      server.middlewares.use("/api/chat", (req, res, next) => void chat(req, res).catch(next));
    },
  };
}
