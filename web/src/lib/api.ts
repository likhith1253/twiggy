export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type User = {
  name: string;
  email: string;
  diet: Diet;
  allergens: string[];
  city: string;
  address: string;
  budget: number;
  profile_done: boolean;
};
export type Item = {
  dish_id: string;
  name: string;
  veg_type?: "veg" | "egg" | "nonveg"; // missing in older orders
  quantity: number;
  price: number;
  line_total: number;
  for: string | null;
};
export type Cart = {
  restaurant: { id: string; name: string } | null;
  items: Item[];
  total: number;
  removed?: string[];
};
export type Snapshot = Cart & {
  address: string;
  eta_minutes: number;
  untracked_allergens: string[];
  over_budget_by: number;
};
export type Preview = Snapshot & { confirmation_id: string; expires_at: string; notes: string[] };
export type Approval = Snapshot & { asked_by: string | null; approved: boolean; expired: boolean; ordered: boolean };
export type Permission = "cart" | "tap" | "auto";
export type Receipt = {
  kind: "session" | "assistant";
  assistant: string;
  permission: Permission;
  auto_limit: number | null;
  evidence: "agent_asserted" | "client_prompted" | "human_tapped";
  checks: string[];
};
export type Status = "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
export type Order = {
  order_id: string;
  status: Status;
  minutes_left: number;
  ride_minutes?: number;
  can_cancel: boolean;
  restaurant: { id: string; name: string };
  items: Item[];
  total: number;
  payment?: "on_delivery" | "paid" | "refunded"; // missing in chats saved before payments existed
  address: string;
  placed_at: string;
  receipt: Receipt;
};
export type Placed =
  | { status: "PLACED"; order: Order }
  | { status: "CONFIRM_AGAIN"; confirmation_id: string }
  | { status: "APPROVAL_REQUIRED"; approval_path: string };
export type Dish = {
  id: string;
  name: string;
  price: number;
  veg_type: "veg" | "egg" | "nonveg";
  spice_level: number;
  allergens: string[];
  rating: number;
  eta_minutes: number;
  blocked?: string[];
};
export type Pick = Dish & { restaurant: string; restaurant_id: string };
export type Usual = { dish_id: string; name: string; restaurant: string; times: number };
export type Suggestions = {
  usual: Usual[];
  now: {
    reason: string;
    weather: { temperature_c: number; raining: boolean; source: string; link: string } | null;
    dishes: Pick[];
  };
};
export type Menu = {
  restaurant: { id: string; name: string; cuisine: string; is_open: boolean };
  dishes: Dish[];
  untracked_allergens: string[];
};

export class ApiError extends Error {
  status: number;
  code: string;
  data: Record<string, unknown>;
  constructor(status: number, code: string, message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

const OFFLINE = "Can't reach Twiggy. Check your connection and try again.";

// The server words these for an AI assistant, so people get their own version.
const PLAIN: Record<string, string> = {
  EXPIRED: "That price check has expired. Check prices again to continue.",
  CHANGED: "Your cart, a price or your address changed. Check prices again to continue.",
  BAD_CONFIRMATION: "This order can't be confirmed any more. Check prices again to continue.",
  CANCELLED: "That order was cancelled. Check prices again to order it once more.",
  EMPTY_CART: "Your cart is empty. Add a dish first.",
  TOO_LATE: "The kitchen has already started, so this order can't be cancelled.",
  PAY_CLOSED: "This order is over, so there is nothing left to pay online.",
  BANK_SILENT: "The bank didn't answer. We checked and nothing was taken, so you can try again.",
  PROFILE_NEEDED: "Save your diet and allergies in your profile first, so we only offer food you can eat.",
  BAD_QUANTITY: "You can order up to 50 of one dish.",
};

async function failure(r: Response): Promise<ApiError> {
  const body = await r.json().catch(() => ({}));
  if (r.status === 422) {
    const field = Array.isArray(body.detail) ? body.detail[0]?.loc?.[1] : null;
    return new ApiError(422, "INVALID", field ? `Please check the ${field} field.` : "Please check the form.");
  }
  const code = String(body.code ?? "");
  let message = PLAIN[code];
  if (code === "NOT_SAFE" && Array.isArray(body.reasons))
    message = `That dish is blocked for this person: ${body.reasons.join(", ")}.`;
  message ??= String(body.message ?? (r.status === 401 ? "Please log in." : ""));
  return new ApiError(r.status, code, message || "Something went wrong on our side. Try again.", body);
}

/** How far this device's clock is behind the server's, so countdowns are right. */
let behind = 0;
export const serverNow = () => Date.now() + behind;

type Options = { method?: string; body?: unknown; member?: string; signal?: AbortSignal };

export async function request(path: string, { method, body, member, signal }: Options = {}): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(path, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: {
        ...(body !== undefined && { "Content-Type": body instanceof Blob ? body.type : "application/json" }),
        ...(member && { "X-Member-Token": member }),
      },
      body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
      signal,
    });
  } catch {
    throw new ApiError(0, "OFFLINE", OFFLINE);
  }
  const date = Date.parse(r.headers.get("date") ?? "");
  if (date) behind = date - Date.now();
  if (r.ok) return r;
  const error = await failure(r);
  if (r.status === 401 && error.code !== "BAD_LOGIN" && !member) dispatchEvent(new Event("signed-out"));
  throw error;
}

export async function api<T>(path: string, options?: Options): Promise<T> {
  const r = await request(path, options);
  try {
    return await r.json();
  } catch {
    throw new ApiError(r.status, "BAD_REPLY", "Something went wrong on our side. Try again.");
  }
}

export const messageOf = (e: unknown) =>
  e instanceof ApiError ? e.message : "Something went wrong. Try again.";
