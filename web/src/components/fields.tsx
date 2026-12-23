import { useState } from "react";
import type { Diet, Permission } from "../lib/api";

export const CITIES = ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"];
export const DIETS: Record<Diet, string> = {
  veg: "Veg",
  jain: "Jain",
  eggetarian: "Veg + egg",
  nonveg: "Non-veg",
};
const TAGS: Record<string, string> = {
  peanut: "Peanut",
  tree_nut: "Tree nuts",
  dairy: "Dairy",
  gluten: "Gluten",
  egg: "Egg",
  soy: "Soy",
  shellfish: "Shellfish",
};
export const allergenName = (tag: string) => TAGS[tag] ?? tag;

export function DietFields({ diet = "veg", allergens = [] }: { diet?: Diet; allergens?: string[] }) {
  const other = allergens.filter((a) => !(a in TAGS)).join(", ");
  return (
    <>
      <fieldset>
        <legend>What do you eat?</legend>
        <div className="chips">
          {Object.entries(DIETS).map(([value, label]) => (
            <label className="chip" key={value}>
              <input type="radio" name="diet" value={value} defaultChecked={value === diet} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Anything you're allergic to?</legend>
        <div className="chips">
          {Object.entries(TAGS).map(([value, label]) => (
            <label className="chip" key={value}>
              <input type="checkbox" name="allergens" value={value} defaultChecked={allergens.includes(value)} />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <label className="field">
          Something else
          <input name="other" defaultValue={other} placeholder="fish, mustard" maxLength={200} />
          <small>
            Menus don't label these, so we can only block dishes with the word in their name.
          </small>
        </label>
      </fieldset>
    </>
  );
}

export function readDiet(data: FormData) {
  const other = String(data.get("other") ?? "").split(",");
  return {
    diet: data.get("diet") as Diet,
    allergens: [...data.getAll("allergens").map(String), ...other.map((a) => a.trim()).filter(Boolean)],
  };
}

export function DeliveryFields({ city, address, budget }: { city?: string; address?: string; budget?: number }) {
  return (
    <>
      <label className="field">
        City
        <select name="city" defaultValue={city ?? "Bengaluru"}>
          {CITIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Usual budget per order (₹)
        <input name="budget" type="number" inputMode="numeric" min={1} max={100000} required defaultValue={budget ?? 500} />
      </label>
      <label className="field wide">
        Delivery address
        <input name="address" autoComplete="street-address" minLength={3} maxLength={300} required defaultValue={address} placeholder="14, 2nd Cross, Indiranagar" />
      </label>
    </>
  );
}

const SLIPS: Record<Permission, [string, string]> = {
  cart: ["Fill my cart only", "It can search and add dishes. It can't place an order."],
  tap: ["Order after I tap approve", "Every order waits for you to press Approve here on Twiggy."],
  auto: ["Order alone, up to a daily limit", "It can order without asking until the limit is used up. After that, you approve."],
};
export function slipText(permission: Permission, limit: number | null) {
  if (permission !== "auto") return SLIPS[permission][0];
  return limit === null ? "Order alone, no limit" : `Order alone, up to ₹${limit.toLocaleString("en-IN")} a day`;
}

export function PermissionFields() {
  const [permission, setPermission] = useState<Permission>("tap");
  return (
    <fieldset className="slip">
      <legend>What may it do?</legend>
      {(Object.keys(SLIPS) as Permission[]).map((value) => (
        <label className="option" key={value}>
          <input
            type="radio"
            name="permission"
            value={value}
            checked={value === permission}
            onChange={() => setPermission(value)}
          />
          <span>
            <b>{SLIPS[value][0]}</b>
            <small>{SLIPS[value][1]}</small>
          </span>
        </label>
      ))}
      {permission === "auto" && (
        <label className="field">
          Daily limit (₹)
          <input name="auto_limit" type="number" inputMode="numeric" min={1} max={100000} required defaultValue={500} />
        </label>
      )}
    </fieldset>
  );
}

export function readPermission(data: FormData) {
  const limit = data.get("auto_limit");
  return { permission: data.get("permission") as Permission, auto_limit: limit ? Number(limit) : null };
}
