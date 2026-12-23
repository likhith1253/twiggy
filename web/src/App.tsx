import { useEffect, useRef, useState } from "react";
import { Icon, Link, Loading, Problem } from "./components/bits";
import { forgetGroup } from "./components/cart";
import { api, ApiError, messageOf, type User } from "./lib/api";
import { navigate, usePath } from "./lib/hooks";
import { match, type Route } from "./lib/router";
import { Approve } from "./pages/Approve";
import { Chat } from "./pages/Chat";
import { Connect } from "./pages/Connect";
import { Group } from "./pages/Group";
import { Insights } from "./pages/Insights";
import { AuthCard, Landing } from "./pages/Landing";
import { Orders } from "./pages/Orders";
import { Profile } from "./pages/Profile";

const NAV: [string, string][] = [
  ["/", "Order"],
  ["/orders", "Your orders"],
  ["/connect", "AI assistants"],
  ["/insights", "Insights"],
  ["/profile", "Profile"],
];
const TITLES: Record<Route["page"], string> = {
  home: "Twiggy Genie: order food by chatting",
  orders: "Your orders",
  connect: "AI assistants",
  insights: "Insights",
  profile: "Profile",
  approve: "Approve an order",
  group: "Group order",
  missing: "Page not found",
};

export default function App() {
  const path = usePath();
  const route = match(path);
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState("");
  const main = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);

  async function load() {
    setError("");
    try {
      setUser(await api<User>("/api/me"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setUser(null);
      else setError(messageOf(e));
    }
  }
  useEffect(() => {
    const out = () => setUser(null);
    addEventListener("signed-out", out);
    void load();
    return () => removeEventListener("signed-out", out);
  }, []);

  const first = useRef(true);
  useEffect(() => {
    document.title = route.page === "home" ? TITLES.home : `${TITLES[route.page]} | Twiggy Genie`;
    setOpen(false);
    if (first.current) first.current = false;
    else {
      scrollTo(0, 0);
      main.current?.focus();
    }
  }, [path]);

  async function logout() {
    await api("/api/logout", { method: "POST" });
    forgetGroup();
    setUser(null);
    navigate("/");
  }

  function page() {
    if (route.page === "group") return <Group key={route.id} code={route.id} />;
    if (route.page === "missing")
      return (
        <div className="page narrow">
          <h1>Nothing on this page</h1>
          <p>The link may be old or mistyped.</p>
          <Link className="btn main" to="/">
            Go to Twiggy Genie
          </Link>
        </div>
      );
    if (error) return <Problem message={error} retry={load} />;
    if (user === undefined) return <Loading what="Twiggy" />;
    if (user === null) {
      if (route.page === "home") return <Landing onUser={setUser} />;
      // An approval belongs to one account, so a new demo account can't open it.
      const approving = route.page === "approve";
      return (
        <div className="page narrow">
          <AuthCard onUser={setUser} demo={!approving} title={approving ? "Log in to see this order" : "Log in to continue"} />
        </div>
      );
    }
    if (route.page === "home") return <Chat user={user} />;
    if (route.page === "orders") return <Orders />;
    if (route.page === "connect") return <Connect />;
    if (route.page === "insights") return <Insights />;
    if (route.page === "approve") return <Approve key={route.id} id={route.id} />;
    return <Profile onUser={setUser} onLogout={logout} />;
  }

  const chatting = route.page === "home" && user;
  return (
    <div className={chatting ? "app fixed" : "app"}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="top">
        <Link to="/" className="brand" aria-label="Twiggy Genie, home">
          twiggy <span>genie</span>
        </Link>
        {user && route.page !== "group" && (
          <>
            <button className="round burger" aria-label="Menu" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>
              <Icon name={open ? "close" : "menu"} />
            </button>
            <nav id="nav" aria-label="Main" className={open ? "open" : ""} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
              {NAV.map(([to, label]) => (
                <Link key={to} to={to} aria-current={path === to ? "page" : undefined}>
                  {label}
                </Link>
              ))}
            </nav>
          </>
        )}
      </header>
      <main id="main" ref={main} tabIndex={-1}>
        {page()}
      </main>
      {!chatting && <footer>Twiggy Genie is a contest demo. No payment is taken and no food is delivered.</footer>}
    </div>
  );
}
