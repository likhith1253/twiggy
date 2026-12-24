import type { ReactNode } from "react";
import { Loading, Masthead, Problem } from "../components/bits";
import { rupees } from "../lib/format";
import { useLoad } from "../lib/hooks";

type Data = {
  orders_by_evidence: { evidence: string; orders: number; total: number }[];
  blocked: { code: string; times: number }[];
  unmet_demand: { city: string; looking_for: string; searches: number }[];
  funnel: { searches: number; previews: number; orders: number } | null;
  note?: string;
};

const EVIDENCE: Record<string, string> = {
  human_tapped: "Person approved on Twiggy",
  client_prompted: "AI app says it asked",
  agent_asserted: "Only the AI's word",
};
const BLOCKED: Record<string, string> = {
  NOT_SAFE: "Dish clashed with diet or allergies",
  DIFFERENT_RESTAURANT: "Mixed two restaurants",
  OUT_OF_AREA: "Restaurant in another city",
  RESTAURANT_CLOSED: "Restaurant closed",
  NOT_ALLOWED: "Assistant lacked permission",
  BAD_CONFIRMATION: "Unknown confirmation code",
  EXPIRED: "Confirmation had expired",
  CHANGED: "Cart or price changed after the preview",
  EMPTY_CART: "Cart was empty",
  TOO_LATE: "Cancelled too late",
  BAD_QUANTITY: "Impossible quantity",
  NOT_FOUND: "Dish or order doesn't exist",
};
const words = (code: string) => code.toLowerCase().replaceAll("_", " ");

type Bar = { label: string; value: number; extra?: string };

/** A table with bars in it, so the numbers are always there to read. */
function Bars({ title, about, unit, rows, empty, children }: { title: string; about: string; unit: string; rows: Bar[]; empty: string; children?: ReactNode }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="chart">
      <h2>{title}</h2>
      <p className="muted">{about}</p>
      {rows.every((r) => !r.value) ? (
        <p>{empty}</p>
      ) : (
        <table>
          <thead className="sr">
            <tr>
              <th scope="col">{title}</th>
              <th scope="col">{unit}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td>
                  <span className="bar" style={{ width: `${(r.value / top) * 100}%` }} />
                  <span className="num">
                    {r.value.toLocaleString("en-IN")}
                    {r.extra && <small>{r.extra}</small>}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {children}
    </section>
  );
}

export function Insights() {
  const { data, error, status, reload } = useLoad<Data>("/api/insights");
  return (
    <div className="page wide-page">
      <Masthead title="Insights">
        <p>Totals across everyone who uses Twiggy, with no names or addresses.</p>
      </Masthead>
      {error ? (
        <Problem message={status === 404 ? "Insights aren't available yet." : error} retry={reload} />
      ) : !data ? (
        <Loading what="insights" />
      ) : (
        <div className="charts">
          <Bars
            title="Who really said yes"
            about="How we know each order was wanted."
            unit="Orders"
            empty="No orders yet."
            rows={data.orders_by_evidence.map((o) => ({
              label: EVIDENCE[o.evidence] ?? words(o.evidence),
              value: o.orders,
              extra: rupees(o.total),
            }))}
          />
          <Bars
            title="From search to order"
            about="How many times each step happened."
            unit="Times"
            empty="No searches yet."
            rows={[
              { label: "Searches", value: data.funnel?.searches ?? 0 },
              { label: "Price previews", value: data.funnel?.previews ?? 0 },
              { label: "Orders", value: data.funnel?.orders ?? 0 },
            ]}
          />
          <Bars
            title="What we stopped"
            about="Requests refused before they reached a cart or a kitchen."
            unit="Times"
            empty="Nothing has been refused yet."
            rows={data.blocked.map((b) => ({ label: BLOCKED[b.code] ?? words(b.code), value: b.times }))}
          />
          <Bars
            title="What people couldn't find"
            about="Searches that came back empty, by city."
            unit="Searches"
            empty="No repeated empty searches yet."
            rows={data.unmet_demand.map((u) => ({ label: `${u.looking_for}, ${u.city}`, value: u.searches }))}
          >
            {data.note && <p className="muted small">{data.note}</p>}
          </Bars>
        </div>
      )}
    </div>
  );
}
