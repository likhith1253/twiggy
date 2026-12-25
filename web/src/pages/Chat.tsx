import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Border, Steam, Street, Tiffin } from "../art";
import { Icon, Loading, Money, RichText, Sheet, Sign, Streamed } from "../components/bits";
import { CartHead, CartPanel, tiers } from "../components/cart";
import { isOver, PreviewCard, Tracker, type PreviewState } from "../components/order";
import { labelOf, Labels, usePicks, WeatherCredit, type Label } from "../components/picks";
import { canVoice, SAYS, useVoice, type Heard } from "../components/voice";
import { api, ApiError, messageOf, request, type Cart, type Order, type Pick, type Placed, type Preview, type User } from "../lib/api";
import { useCart } from "../lib/cart";
import { rupees } from "../lib/format";
import { useMedia } from "../lib/hooks";
import { flyToTiffin } from "../lib/motion";
import { useSky } from "../lib/sky";
import { sseParser } from "../lib/sse";

type Tool = { type: "tool"; id: string; name: string; args?: Record<string, unknown>; ok?: boolean; summary?: string; ms?: number; dishes?: Label[] };
type Part = { type: "text"; text: string } | Tool;
type Entry =
  | { kind: "user"; text: string }
  | { kind: "genie"; parts: Part[] }
  | { kind: "preview"; preview: Preview; state: PreviewState; viaChat: boolean }
  | { kind: "order"; order: Order }
  | { kind: "problem"; text: string };
type PreviewEntry = Entry & { kind: "preview" };
type Frame =
  | { type: "text"; delta: string }
  | { type: "rewind"; count: number }
  | { type: "tool_start"; id: string; name: string; args: Record<string, unknown> }
  | { type: "tool_end"; id: string; name: string; ok: boolean; summary: string; ms: number; dishes?: Pick[] }
  | { type: "cart"; cart: Cart }
  | { type: "preview"; preview: Preview }
  | { type: "order"; order: Order }
  | { type: "error"; message: string }
  | { type: "done"; id?: string; aloud?: string; line?: string; hindi?: boolean };
type Language = "en" | "hi";
const CHOICE = "twiggy-reply";
type History = {
  messages: { role: "user" | "assistant"; text: string; tools?: { name: string; ok: boolean; summary: string }[] }[];
  pending: Preview | null;
};

const STARTERS = [
  "Something spicy under ₹300, within 40 minutes",
  "Kuch meetha dikhao, ₹250 ke andar",
  "Biryani for two",
  "What's light and not oily?",
];
const DOING: Record<string, [string, string]> = {
  search_restaurants: ["Checking the kitchens near you", "Checked the kitchens near you"],
  get_menu: ["Reading the menu", "Read the menu"],
  add_to_cart: ["Changing your cart", "Changed your cart"],
  view_cart: ["Looking in your cart", "Looked in your cart"],
  preview_order: ["Adding up the price", "Added up the price"],
  place_order: ["Placing the order", "Placed the order"],
  track_order: ["Finding your order", "Found your order"],
  cancel_order: ["Cancelling the order", "Cancelled the order"],
};

const sameItems = (a: Cart, b: Cart) => {
  const key = (c: Cart) => c.items.map((i) => `${i.dish_id} ${i.for} ${i.quantity} ${i.price}`).sort().join();
  return key(a) === key(b);
};

const plain = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));

function ToolRow({ tool }: { tool: Tool }) {
  const running = tool.ok === undefined;
  const [doing, done] = DOING[tool.name] ?? [tool.name.replaceAll("_", " "), tool.name.replaceAll("_", " ")];
  const args = Object.entries(tool.args ?? {}).filter(([, v]) => v !== null && v !== "");
  return (
    <details className={`tool ${running ? "running" : tool.ok ? "" : "failed"}`}>
      <summary>
        <span className="step">{running ? doing : tool.ok ? done : `${doing} didn't work`}</span>
        {tool.ok && tool.summary && tool.name !== "preview_order" && <small>{tool.summary}</small>}
      </summary>
      <dl>
        <dt>Tool</dt>
        <dd className="code">{tool.name}</dd>
        {args.map(([k, v]) => (
          <div key={k}>
            <dt>{k.replaceAll("_", " ")}</dt>
            <dd>{plain(v)}</dd>
          </div>
        ))}
        {tool.summary && (
          <>
            <dt>Result</dt>
            <dd>{tool.summary}</dd>
          </>
        )}
        {tool.ms !== undefined && (
          <>
            <dt>Took</dt>
            <dd>{tool.ms} ms</dd>
          </>
        )}
      </dl>
    </details>
  );
}

export function Chat({ user }: { user: User }) {
  const control = useCart();
  const { cart, conflict } = control;
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [language, setLanguage] = useState(() => localStorage.getItem(CHOICE) as Language | null);
  const [latest, setLatest] = useState<Language>("en"); // what Genie used last, until the person chooses
  const [heard, setHeard] = useState(""); // finished replies, for screen readers
  const wide = useMedia("(min-width: 1000px)");
  const picks = usePicks();
  const sky = useSky();
  const box = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const gone = useRef(false); // left mid-reply, so the rest of it must not speak, fly or send
  const voice = useVoice({
    busy: () => busy,
    card: () => entries?.find(canConfirm)?.preview.confirmation_id,
    send: (heard: Heard) => send(heard.text, heard),
  });

  useEffect(() => {
    let live = true;
    async function load() {
      const [chat, orders] = await Promise.all([
        api<History>(`/api/chat${language ? `?reply=${language}` : ""}`).catch(() => null),
        api<Order[]>("/api/orders").catch(() => []),
      ]);
      const list: Entry[] = (chat?.messages ?? []).map((m, n) =>
        m.role === "user"
          ? { kind: "user", text: m.text }
          : {
              kind: "genie",
              parts: [
                ...(m.tools ?? []).map((t, i): Part => ({ type: "tool", id: `${n}-${i}`, ...t })),
                { type: "text", text: m.text },
              ],
            },
      );
      if (chat?.pending) list.push({ kind: "preview", preview: chat.pending, state: "open", viaChat: true });
      if (orders[0] && !isOver(orders[0])) list.push({ kind: "order", order: orders[0] });
      if (live) setEntries(list);
    }
    void load();
    return () => {
      live = false;
      gone.current = true;
    };
  }, []);

  /** Keeps the newest thing in view. A new chat starts at the top, and an order shows its street first. */
  const follow = useCallback(() => {
    const el = scroller.current!;
    const last = el.firstElementChild!.lastElementChild as HTMLElement | null;
    if (!stick.current || el.querySelector(".hello")) return;
    el.scrollTop = last?.matches(".journey") ? last.offsetTop - 12 : el.scrollHeight;
  }, []);
  useEffect(follow, [entries, follow]);

  // The keyboard, a longer message or a rotated phone all resize the chat.
  useEffect(() => {
    const el = scroller.current!;
    const watch = new ResizeObserver(follow);
    watch.observe(el);
    watch.observe(el.firstElementChild!); // suggestions arrive after the message above them
    return () => watch.disconnect();
  }, [follow]);

  // Pressing Confirm removes the button, which would drop keyboard users back at the top.
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy && document.activeElement === document.body)
      scroller.current!.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    wasBusy.current = busy;
  }, [busy]);

  const change = (edit: (list: Entry[]) => Entry[]) => setEntries((list) => edit(list ?? []));
  const push = (entry: Entry) => change((list) => [...list, entry]);
  const settle = (state: PreviewState) =>
    change((list) => list.map((e) => (isOpen(e) ? { ...e, state } : e)));
  const isOpen = (e: Entry): e is PreviewEntry =>
    e.kind === "preview" && e.state !== "ordered" && e.state !== "declined";
  const canConfirm = (e: Entry): e is PreviewEntry => isOpen(e) && e.state !== "stale";
  const showPreview = (preview: Preview, viaChat: boolean) =>
    change((list) => {
      // The second question about a large order keeps the first one's deadline.
      const old = list.find((e) => isOpen(e) && e.preview.expires_at === preview.expires_at) as PreviewEntry | undefined;
      const again = old && (old.preview.confirmation_id !== preview.confirmation_id || old.state === "again");
      // Only the newest preview can be confirmed, so older ones leave the page.
      return [...list.filter((e) => !isOpen(e)), { kind: "preview", preview, state: again ? "again" : "open", viaChat }];
    });
  function showOrder(order: Order) {
    settle("ordered");
    change((list) => [...list.filter((e) => e.kind !== "order" || e.order.order_id !== order.order_id), { kind: "order", order }]);
  }
  const editReply = (edit: (parts: Part[]) => Part[]) =>
    change((list) => {
      // The reply sits right under the question. Cards that arrive before its text stay below it.
      const at = list.findLastIndex((e) => e.kind === "user") + 1;
      const reply = list[at];
      return reply?.kind === "genie"
        ? list.with(at, { ...reply, parts: edit(reply.parts) })
        : list.toSpliced(at, 0, { kind: "genie", parts: edit([]) });
    });

  /** Sends one message and shows the reply as it arrives. Returns false if Genie didn't finish. */
  async function send(message: string, heard?: Heard): Promise<boolean> {
    if (gone.current || busy || !message.trim()) return false;
    setBusy(true);
    stick.current = true;
    push({ kind: "user", text: heard?.shown ?? message });
    const card = heard ? heard.card : entries?.find(canConfirm)?.preview.confirmation_id; // so a yes can only mean the card on this screen
    let reply = "";
    let end: (Frame & { type: "done" }) | undefined;
    let settled = false; // this reply showed a card or placed the order
    let failed = "";
    function handle(f: Frame) {
      if (gone.current) return;
      if (f.type === "text") {
        reply += f.delta;
        editReply((parts) => {
          const last = parts.at(-1);
          return last?.type === "text"
            ? [...parts.slice(0, -1), { type: "text", text: last.text + f.delta }]
            : [...parts, { type: "text", text: f.delta }];
        });
      } else if (f.type === "rewind" && f.count) {
        // One AI broke off, and the next one says it from the start.
        reply = reply.slice(0, -f.count);
        editReply((parts) => {
          const last = parts.at(-1);
          return last?.type === "text" ? [...parts.slice(0, -1), { type: "text", text: last.text.slice(0, -f.count) }] : parts;
        });
      } else if (f.type === "tool_start") editReply((parts) => [...parts, { type: "tool", id: f.id, name: f.name, args: f.args }]);
      else if (f.type === "tool_end")
        change((list) =>
          list.map((e) =>
            e.kind === "genie"
              ? { ...e, parts: e.parts.map((p) => (p.type === "tool" && p.id === f.id && p.ok === undefined
                      ? { ...p, ok: f.ok, summary: f.summary, ms: f.ms, dishes: f.dishes?.map((d) => labelOf(d, d.restaurant)) }
                      : p)) }
              : e,
          ),
        );
      else if (f.type === "cart") control.show(f.cart).forEach(flyToTiffin);
      else if (f.type === "preview") {
        settled = true;
        showPreview(f.preview, true);
      } else if (f.type === "order") {
        settled = true;
        showOrder(f.order);
      }
      else if (f.type === "error") failed = f.message;
      else if (f.type === "done") end = f;
    }
    try {
      const r = await request("/api/chat", {
        body: { message, confirmation_id: card, reply: language, ...(heard && { spoken: true, sure: heard.sure }) },
      });
      const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
      const parse = sseParser();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const data of parse(value)) handle(JSON.parse(data));
      }
      if (!end && !failed) failed = "The connection dropped before Genie finished. Check your cart, then send it again.";
    } catch (e) {
      const missing = e instanceof ApiError && (e.status === 404 || e.status >= 500);
      failed = missing
        ? "Genie can't chat right now. You can still add dishes below and order from your cart."
        : e instanceof ApiError
          ? e.message
          : "The connection dropped before Genie finished. Check your cart, then send it again.";
    }
    if (gone.current) return false;
    // A reply that stopped halfway leaves tools running forever, so mark them.
    change((list) =>
      list.map((e) => (e.kind === "genie" ? { ...e, parts: e.parts.map((p) => (p.type === "tool" && p.ok === undefined ? { ...p, ok: false } : p)) } : e)),
    );
    // Genie moved on to something else, so the old card must not take a later yes.
    if (!failed && !settled) settle(end?.line === "stopped" ? "declined" : "stale");
    if (failed) {
      push({ kind: "problem", text: failed });
      // Sending again by itself could add the same dish twice, so the person decides.
      if (!heard && message !== "yes" && message !== "no") setText((now) => now || message);
    }
    void control.refresh();
    setHeard(reply || failed);
    if (end?.hindi !== undefined) setLatest(end.hindi ? "hi" : "en");
    voice.say(failed ? { aloud: failed } : { id: end?.id, aloud: end?.aloud ?? reply });
    setBusy(false);
    return !failed;
  }

  async function review() {
    setSheet(false);
    setBusy(true);
    stick.current = true;
    try {
      showPreview(await control.preview(), false);
    } catch (e) {
      push({ kind: "problem", text: messageOf(e) });
    }
    setBusy(false);
  }

  async function confirm(entry: PreviewEntry) {
    if (entry.viaChat) {
      if (await send("yes")) return;
      // Genie may be down, or it ordered and only the reply got lost. Asking again with the same id
      // settles it, because one id can't order twice.
      change((list) => list.map((e) => (isOpen(e) ? { ...e, viaChat: false } : e)));
    }
    setBusy(true);
    stick.current = true;
    const { confirmation_id } = entry.preview;
    try {
      const result = await api<Placed>("/api/orders", { body: { confirmation_id } });
      if (result.status === "PLACED") showOrder(result.order);
      else if (result.status === "CONFIRM_AGAIN")
        change((list) =>
          list.map((e) =>
            e.kind === "preview" && e.preview.confirmation_id === confirmation_id
              ? { ...e, state: "again", preview: { ...e.preview, confirmation_id: result.confirmation_id } }
              : e,
          ),
        );
      await control.refresh();
    } catch (e) {
      if (e instanceof ApiError && ["EXPIRED", "CHANGED", "BAD_CONFIRMATION", "EMPTY_CART"].includes(e.code)) settle("stale");
      else push({ kind: "problem", text: messageOf(e) });
    }
    setBusy(false);
  }

  async function decline(entry: PreviewEntry) {
    if (!entry.viaChat || (await send("no"))) settle("declined");
  }

  /** Also changes the replies already on the screen. */
  async function choose(next: Language) {
    setLanguage(next);
    localStorage.setItem(CHOICE, next);
    try {
      const replies = await api<{ was: string[]; text: string }[]>("/api/chat/language", { body: { reply: next } });
      change((list) =>
        list.map((e) => {
          if (e.kind !== "genie") return e;
          const words = e.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
          const same = replies.find((r) => r.was.includes(words));
          return same ? { ...e, parts: [...e.parts.filter((p) => p.type === "tool"), { type: "text", text: same.text }] } : e;
        }),
      );
    } catch {
      // The next replies still come in the chosen language.
    }
  }

  async function clear() {
    try {
      await api("/api/chat", { method: "DELETE" });
      change((list) => list.filter((e) => e.kind === "order")); // a running order stays in view
    } catch (e) {
      push({ kind: "problem", text: messageOf(e) });
    }
  }

  const last = entries?.at(-1);
  // A card ends the smooth reveal, so nobody sees a bill before the sentence about it.
  const reply = entries?.findLast((e) => e.kind === "genie");
  const after = last !== reply;
  const count = cart?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  const panel = <CartPanel control={control} busy={busy} onReview={review} />;
  const labels = {
    inCart: (id: string) => cart?.items.find((i) => i.dish_id === id && !i.for)?.quantity ?? 0,
    onAdd: async (id: string) => (await control.add(id)) && flyToTiffin(id),
  };
  const offer = picks && picks.labels.length > 0 && (
    <section className="picks" aria-labelledby="picks-title">
      <h2 id="picks-title">{picks.reason}</h2>
      <Labels {...labels} labels={picks.labels} name={picks.reason} />
      {picks.weather && <WeatherCredit weather={picks.weather} />}
    </section>
  );

  return (
    <div className="chat">
      <section className="talk" aria-label="Chat with Genie">
        <div
          className="scroll"
          ref={scroller}
          tabIndex={0}
          role="region"
          aria-label="Conversation"
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
        >
          <div className="thread">
            {!entries && <Loading what="your chat" />}
            {entries?.length === 0 && (
              <div className="hello">
                <Street hour={sky.hour} weather={sky.weather} />
                <Border />
                <h1>What are you hungry for, {user.name.split(" ")[0]}?</h1>
                <p className="muted">
                  {canVoice ? "Type it, or tap the mic and speak in Hindi, English or both." : "Type it any way you like."} Delivering in {user.city}, budget {rupees(user.budget)}.
                </p>
                <ul className="starters">
                  {STARTERS.map((s) => (
                    <li key={s}>
                      <button onClick={() => send(s)}>{s}</button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {entries?.map((e, i) => {
              if (e.kind === "user")
                return (
                  <p className="mine" key={i}>
                    <span className="sr">You: </span>
                    {e.text}
                  </p>
                );
              if (e.kind === "genie")
                return (
                  <div className="reply" key={i}>
                    <span className="sr">Genie: </span>
                    {e.parts.map((p, n) => {
                      if (p.type === "text") return <Streamed key={n} text={p.text} live={busy && e === reply && n === e.parts.length - 1 && !after} />;
                      return (
                        <Fragment key={n}>
                          <ToolRow tool={p} />
                          {p.dishes && p.dishes.length > 0 && <Labels {...labels} labels={p.dishes} name="Dishes Genie found" />}
                        </Fragment>
                      );
                    })}
                  </div>
                );
              if (e.kind === "order") return <Tracker key={e.order.order_id} first={e.order} />;
              if (e.kind === "problem") return <Sign key={i} message={e.text} />;
              const stale = !busy && isOpen(e) && cart && !sameItems(cart, e.preview);
              return (
                <PreviewCard
                  key={i}
                  preview={e.preview}
                  state={stale ? "stale" : e.state}
                  busy={busy}
                  onConfirm={() => confirm(e)}
                  onDecline={() => decline(e)}
                  onRefresh={review}
                />
              );
            })}
            {busy && last?.kind === "user" && (
              <p className="thinking">
                <Steam /> Genie is thinking
              </p>
            )}
            {entries && (entries.length === 0 || last?.kind === "problem") && offer}
          </div>
        </div>
        <p className="sr" aria-live="polite">
          {heard}
        </p>
        {!wide && count > 0 && (
          <button className="cartbar" onClick={() => setSheet(true)}>
            <span data-tiffin>
              <Tiffin filled={tiers(cart)} />
            </span>
            <span>
              {count} {count === 1 ? "item" : "items"}, <Money value={cart!.total} />
            </span>
            <b>View cart</b>
          </button>
        )}
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            const message = text;
            if (busy || !message.trim()) return;
            setText("");
            const open = entries?.find(isOpen);
            // Genie doesn't know about a preview opened from the cart, so its yes is handled here.
            if (open && !open.viaChat && /^(yes|y|ok|haan?|confirm)[.!]*$/i.test(message.trim())) {
              push({ kind: "user", text: message });
              void confirm(open);
            } else void send(message);
          }}
        >
          <textarea
            ref={box}
            aria-label="Message Genie"
            placeholder="Type your order"
            rows={1}
            maxLength={1000}
            value={text}
            onPointerDown={voice.stop}
            onChange={(e) => {
              voice.stop();
              setText(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form!.requestSubmit();
              }
            }}
          />
          {canVoice && (
            <button
              type="button"
              className={voice.on ? `round on ${voice.state}` : "round"}
              aria-pressed={voice.on}
              aria-label="Talk to Genie"
              title={voice.on ? "Turn the mic off" : "Talk to Genie"}
              onClick={voice.toggle}
            >
              <Icon name="mic" />
            </button>
          )}
          <span className={voice.note || voice.on ? "voice-note" : "sr"} role="status">
            {voice.note || SAYS[voice.state]}
          </span>
          <button className="round send" aria-label="Send" disabled={busy || !text.trim()}>
            <Icon name="send" />
          </button>
        </form>
        <div className="under">
          <div className="switch" role="group" aria-label="Language of Genie's replies">
            {(["en", "hi"] as const).map((l) => (
              <button key={l} type="button" aria-pressed={(language ?? latest) === l} disabled={busy} onClick={() => choose(l)}>
                {l === "en" ? "English" : "Hinglish"}
              </button>
            ))}
          </div>
          {!!entries?.length && (
            <button className="link" disabled={busy} onClick={clear}>
              Clear chat
            </button>
          )}
        </div>
      </section>
      {wide && (
        <aside className="cart" aria-labelledby="cart-title">
          <CartHead cart={cart} />
          <h2 id="cart-title">Your cart</h2>
          {panel}
        </aside>
      )}
      {!wide && sheet && (
        <Sheet title="Your cart" className="cart" onClose={() => setSheet(false)}>
          {panel}
        </Sheet>
      )}
      {conflict && (
        <Sheet title="Start a new cart?" onClose={control.keep}>
          <p>One order comes from one restaurant. Adding this removes {conflict.removes.join(", ")}.</p>
          <div className="row">
            <button className="btn main" onClick={async () => (await control.replace()) && flyToTiffin(conflict.dish_id)}>
              Replace cart
            </button>
            <button className="btn" onClick={control.keep}>
              Keep my cart
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
