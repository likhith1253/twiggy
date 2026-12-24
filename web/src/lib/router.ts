export type Route =
  | { page: "home" | "connect" | "orders" | "profile" | "insights" | "privacy" | "missing" }
  | { page: "approve" | "group"; id: string };

export function match(pathname: string): Route {
  const [first = "", id, ...rest] = pathname.split("/").filter(Boolean);
  if (rest.length) return { page: "missing" };
  if (id !== undefined) {
    if (first !== "approve" && first !== "group") return { page: "missing" };
    try {
      return { page: first, id: decodeURIComponent(id) };
    } catch {
      return { page: "missing" };
    }
  }
  if (first === "") return { page: "home" };
  if (first === "connect" || first === "orders" || first === "profile" || first === "insights" || first === "privacy")
    return { page: first };
  return { page: "missing" };
}
