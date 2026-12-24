import { useEffect, useState } from "react";
import { DishArt } from "../art";
import { api, type Dish, type Suggestions } from "../lib/api";
import { rupees } from "../lib/format";
import { setSky } from "../lib/sky";
import { VegMark } from "./bits";

export type Label = { id: string; name: string; restaurant: string; price?: number; eta?: number; veg?: Dish["veg_type"]; note?: string };
type Found = { restaurants: { id: string; name: string; dishes: Dish[] }[] };
type Picks = { reason: string; labels: Label[]; weather: Suggestions["now"]["weather"] };

export const labelOf = (d: Dish, restaurant: string): Label => ({
  id: d.id,
  name: d.name,
  restaurant,
  price: d.price,
  eta: d.eta_minutes,
  veg: d.veg_type,
});

/** What to offer before anyone asks. Search stands in when there are no suggestions. */
export function usePicks(): Picks | null {
  const [picks, setPicks] = useState<Picks | null>(null);
  useEffect(() => {
    let live = true;
    async function load() {
      const got = await api<Suggestions>("/api/suggestions").catch(() => null);
      let labels: Label[] = [];
      let reason = got?.now.reason ?? "";
      if (got) {
        labels = [
          ...got.usual.map((u) => ({
            id: u.dish_id,
            name: u.name,
            restaurant: u.restaurant,
            note: u.times === 1 ? "Ordered once" : `Ordered ${u.times} times`,
          })),
          ...got.now.dishes.map((d) => labelOf(d, d.restaurant)),
        ].filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i);
      }
      if (!labels.length) {
        const found = await api<Found>("/api/search?limit=6").catch(() => null);
        labels = found?.restaurants.map((r) => labelOf(r.dishes[0], r.name)) ?? [];
        reason = "Highly rated near you";
      }
      if (!live) return;
      setSky(got?.now.weather ?? null);
      setPicks({ labels, reason, weather: got?.now.weather ?? null });
    }
    void load();
    return () => {
      live = false;
    };
  }, []);
  return picks;
}

type LabelsProps = { labels: Label[]; name: string; inCart: (id: string) => number; onAdd: (id: string) => Promise<unknown> };

/** Dishes as matchbox labels. Each can go straight into the tiffin. */
export function Labels({ labels, name, inCart, onAdd }: LabelsProps) {
  const [adding, setAdding] = useState("");
  return (
    <ul className="labels" tabIndex={0} aria-label={name}>
      {labels.map((d) => {
        const have = inCart(d.id);
        return (
          <li key={d.id} className="label" data-dish={d.id}>
            <DishArt name={d.name} />
            <div className="label-text">
              <b>{d.name}</b>
              <small>
                {d.veg && <VegMark type={d.veg} />} {d.restaurant}
              </small>
              <span className="label-price">
                {d.price !== undefined && <b className="num">{rupees(d.price)}</b>}
                <small>{d.note ?? `${d.eta} min`}</small>
              </span>
            </div>
            <button
              aria-label={have ? `Add ${d.name}, ${have} in cart` : `Add ${d.name}`}
              aria-disabled={adding === d.id}
              onClick={async () => {
                if (adding) return;
                setAdding(d.id);
                await onAdd(d.id);
                setAdding("");
              }}
            >
              {have ? `Add more (${have})` : "Add"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export const WeatherCredit = ({ weather }: { weather: NonNullable<Picks["weather"]> }) => (
  <p className="muted small">
    {Math.round(weather.temperature_c)}°C{weather.raining && " and raining"} right now. Weather by{" "}
    <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
      Open-Meteo
    </a>
  </p>
);
