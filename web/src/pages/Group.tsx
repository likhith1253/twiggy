import { useCallback, useState } from "react";
import { Border, DishArt, Tiffin } from "../art";
import { Alert, Loading, Masthead, Money, VegMark } from "../components/bits";
import { DietFields, readDiet } from "../components/fields";
import { api, ApiError, messageOf, type Menu } from "../lib/api";
import { rupees } from "../lib/format";
import { useAction, useLoad, usePoll } from "../lib/hooks";

type Info = { host: string; restaurant: { name: string } | null; members: { name: string }[]; open: boolean };
type Mine = { items: { dish_id: string; name: string; quantity: number; line_total: number }[]; total: number };
type GroupMenu = Omit<Menu, "restaurant"> & { restaurant: Menu["restaurant"] | null; mine: Mine; message?: string };

const readableBlock = (reason: string) => reason.replaceAll("_", " ");

export function Group({ code }: { code: string }) {
  const path = `/api/groups/${encodeURIComponent(code)}`;
  const info = useLoad<Info>(path);
  // This tab only: a refresh keeps your place, closing the tab forgets it.
  const [member, setMember] = useState(() => sessionStorage.getItem(`group:${code}`));
  const join = useAction(async (data: FormData) => {
    const { member_token } = await api<{ member_token: string }>(`${path}/join`, {
      body: { name: String(data.get("name")).trim(), ...readDiet(data) },
    });
    sessionStorage.setItem(`group:${code}`, member_token);
    setMember(member_token);
  });
  const leave = useCallback(() => {
    sessionStorage.removeItem(`group:${code}`);
    setMember(null);
  }, [code]);

  if (info.error)
    return (
      <div className="page narrow">
        <h1>{info.status === 404 ? "This link doesn't work" : "Couldn't open the group"}</h1>
        <p>{info.error}</p>
        <button className="btn" onClick={info.reload}>
          Try again
        </button>
      </div>
    );
  if (!info.data) return <Loading what="the group" />;
  const { host, restaurant, members, open } = info.data;
  if (!open)
    return (
      <div className="page narrow">
        <h1>This group order is closed</h1>
        <p>{host} has ordered or stopped taking dishes. Ask them for a new link next time.</p>
      </div>
    );
  if (member) return <Table host={host} path={path} member={member} onClosed={info.reload} onLeave={leave} />;
  return (
    <div className="page narrow">
      <Masthead title={`${host} is ordering food. What do you want?`}>
        <p>
          {restaurant ? `From ${restaurant.name}. ` : ""}
          {members.length > 0 && `${members.map((m) => m.name).join(", ")} already joined. `}
          You don't need an account.
        </p>
      </Masthead>
      <Border />
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          void join.run(new FormData(e.currentTarget));
        }}
      >
        <label className="field wide">
          Your name
          <input
            name="name"
            required
            maxLength={20}
            pattern="\s*[\p{L}\p{M}]+([ _'\-][\p{L}\p{M}]+)?\s*"
            title="Letters only, up to two words"
            autoComplete="given-name"
          />
        </label>
        <DietFields />
        <Alert>{join.error}</Alert>
        <button className="btn main" disabled={join.busy}>
          See the menu
        </button>
      </form>
    </div>
  );
}

type TableProps = { host: string; path: string; member: string; onClosed: () => void; onLeave: () => void };

function Table({ host, path, member, onClosed, onLeave }: TableProps) {
  const [menu, setMenu] = useState<GroupMenu | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");

  const failed = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) onLeave();
      else if (e instanceof ApiError && e.code === "GROUP_CLOSED") onClosed();
      else setError(messageOf(e));
    },
    [onClosed, onLeave],
  );
  const load = useCallback(async () => {
    try {
      setMenu(await api<GroupMenu>(`${path}/menu`, { member }));
    } catch (e) {
      failed(e);
    }
  }, [path, member, failed]);
  usePoll(load, 10000);

  async function set(dish_id: string, quantity: number) {
    if (saving) return;
    setSaving(dish_id);
    setError("");
    try {
      const mine = await api<Mine>(`${path}/items`, { member, body: { dish_id, quantity, mode: "set" } });
      setMenu((m) => m && { ...m, mine });
    } catch (e) {
      failed(e);
    }
    setSaving("");
  }

  if (!menu) return error ? <Alert>{error}</Alert> : <Loading what="the menu" />;
  const { mine } = menu;
  if (!menu.restaurant)
    return (
      <div className="page narrow">
        <Masthead title="You're in" />
        <Border />
        <Tiffin filled={0} />
        <p role="status">{menu.message} This page updates by itself.</p>
      </div>
    );
  return (
    <div className="page">
      <Masthead title={menu.restaurant.name}>
        <p>
          Add what you want. It goes straight into {host}'s cart, and {host} places the order.
        </p>
      </Masthead>
      <Border />
      {menu.untracked_allergens.length > 0 && (
        <p className="again">
          Menus don't label {menu.untracked_allergens.join(", ")}. We can only block dishes with the word in their name, so
          ask the restaurant if it matters.
        </p>
      )}
      <ul className="rows menu">
        {/* What they can eat comes first. */}
        {menu.dishes.toSorted((a, b) => (a.blocked?.length ? 1 : 0) - (b.blocked?.length ? 1 : 0)).map((d) => {
          const have = mine.items.find((i) => i.dish_id === d.id)?.quantity ?? 0;
          const blocked = d.blocked ?? [];
          return (
            <li key={d.id} className={blocked.length ? "blocked" : ""}>
              <DishArt name={d.name} />
              <div>
                <b>
                  <VegMark type={d.veg_type} /> {d.name}
                </b>
                <p className="muted">
                  {blocked.length ? `Blocked for you: ${blocked.map(readableBlock).join(", ")}` : `${rupees(d.price)}, spice ${d.spice_level} of 5`}
                </p>
              </div>
              {have > 0 ? (
                <div className="qty">
                  <button aria-label={`One less ${d.name}`} onClick={() => set(d.id, have - 1)}>
                    −
                  </button>
                  <span className="num">{have}</span>
                  <button aria-label={`One more ${d.name}`} onClick={() => set(d.id, have + 1)}>
                    +
                  </button>
                </div>
              ) : (
                <button className="btn" disabled={blocked.length > 0} aria-label={`Add ${d.name}`} onClick={() => set(d.id, 1)}>
                  Add
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="yours">
        <Alert>{error}</Alert>
        <p role="status">
          <span>{mine.items.length ? mine.items.map((i) => `${i.quantity} × ${i.name}`).join(", ") : "You haven't added anything yet."}</span>
          <b>
            <Money value={mine.total} />
          </b>
        </p>
      </div>
    </div>
  );
}
