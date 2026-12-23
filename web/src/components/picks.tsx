import { useEffect, useState } from "react";
import { api, type Dish, type Suggestions } from "../lib/api";
import { rupees } from "../lib/format";
import { VegMark } from "./bits";

type Card = { id: string; name: string; restaurant: string; price?: number; eta?: number; veg?: Dish["veg_type"]; note?: string };
type Found = { restaurants: { id: string; name: string; dishes: Dish[] }[] };

const card = (d: Dish, restaurant: string): Card => ({
  id: d.id,
  name: d.name,
  restaurant,
  price: d.price,
  eta: d.eta_minutes,
  veg: d.veg_type,
});

/** Dishes to add with one tap. Search stands in when there are no suggestions. */
export function Picks({ onAdd }: { onAdd: (id: string) => Promise<unknown> }) {
  const [reason, setReason] = useState("");
  const [sky, setSky] = useState<Suggestions["now"]["weather"]>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [adding, setAdding] = useState("");

  useEffect(() => {
    let live = true;
    async function load() {
      const got = await api<Suggestions>("/api/suggestions").catch(() => null);
      let list: Card[] = [];
      if (got) {
        list = [
          ...got.usual.map((u) => ({
            id: u.dish_id,
            name: u.name,
            restaurant: u.restaurant,
            note: u.times === 1 ? "Ordered once" : `Ordered ${u.times} times`,
          })),
          ...got.now.dishes.map((d) => card(d, d.restaurant)),
        ].filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i);
      }
      let why = got?.now.reason ?? "";
      if (!list.length) {
        const found = await api<Found>("/api/search?limit=6").catch(() => null);
        list = found?.restaurants.map((r) => card(r.dishes[0], r.name)) ?? [];
        why = "Highly rated near you";
      }
      if (live) {
        setCards(list);
        setReason(why);
        setSky(got?.now.weather ?? null);
      }
    }
    void load();
    return () => {
      live = false;
    };
  }, []);

  if (!cards.length) return null;
  return (
    <section className="picks" aria-labelledby="picks-title">
      <h2 id="picks-title">{reason}</h2>
      <ul tabIndex={0} aria-labelledby="picks-title">
        {cards.map((c) => (
          <li key={c.id}>
            <b>
              {c.veg && <VegMark type={c.veg} />} {c.name}
            </b>
            <small>{c.restaurant}</small>
            <small>{c.note ?? `${rupees(c.price!)}, ${c.eta} min`}</small>
            <button
              className="btn small"
              aria-label={`Add ${c.name}`}
              disabled={adding === c.id}
              onClick={async () => {
                setAdding(c.id);
                await onAdd(c.id);
                setAdding("");
              }}
            >
              Add
            </button>
          </li>
        ))}
      </ul>
      {sky && (
        <p className="muted small">
          {Math.round(sky.temperature_c)}°C{sky.raining && " and raining"} right now. Weather by{" "}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
            Open-Meteo
          </a>
        </p>
      )}
    </section>
  );
}
