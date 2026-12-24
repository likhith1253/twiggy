import { Component, lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Icon, Link, Loading, Masthead, Problem } from "./components/bits";
import { api, ApiError, messageOf, type User } from "./lib/api";
import { forgetGroup } from "./lib/cart";
import { navigate, usePath } from "./lib/hooks";
import { skyPaint, useSky } from "./lib/sky";
import { match, type Route } from "./lib/router";
import { AuthCard, Landing } from "./pages/Landing";

const load = {
  chat: () => import("./pages/Chat"),
  orders: () => import("./pages/Orders"),
  connect: () => import("./pages/Connect"),
  insights: () => import("./pages/Insights"),
  profile: () => import("./pages/Profile"),
  approve: () => import("./pages/Approve"),
  group: () => import("./pages/Group"),
};
const Chat = lazy(() => load.chat().then((m) => ({ default: m.Chat })));
const Orders = lazy(() => load.orders().then((m) => ({ default: m.Orders })));
const Connect = lazy(() => load.connect().then((m) => ({ default: m.Connect })));
const Insights = lazy(() => load.insights().then((m) => ({ default: m.Insights })));
const Profile = lazy(() => load.profile().then((m) => ({ default: m.Profile })));
const Approve = lazy(() => load.approve().then((m) => ({ default: m.Approve })));
const Group = lazy(() => load.group().then((m) => ({ default: m.Group })));

/** A page that failed to download, usually after losing the connection. */
class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  render() {
    if (!this.state.broken) return this.props.children;
    return <Problem message="This page couldn't open. Check your connection." retry={() => location.reload()} />;
  }
}

function useOnline() {
  return useSyncExternalStore(
    (tell) => {
      addEventListener("online", tell);
      addEventListener("offline", tell);
      return () => {
        removeEventListener("online", tell);
        removeEventListener("offline", tell);
      };
    },
    () => navigator.onLine,
  );
}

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
  const online = useOnline();
  const sky = useSky();

  async function loadUser() {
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
    void loadUser();
    return () => removeEventListener("signed-out", out);
  }, []);

  // Fetch the other pages once this one has settled, so moving around is instant.
  useEffect(() => {
    if (!user) return;
    const id = setTimeout(() => Object.values(load).forEach((get) => void get().catch(() => {})), 2000);
    return () => clearTimeout(id);
  }, [user]);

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
          <Masthead title="Nothing on this page">
            <p>The link may be old or mistyped.</p>
          </Masthead>
          <Link className="btn main" to="/">
            Go to Twiggy Genie
          </Link>
        </div>
      );
    if (error) return <Problem message={error} retry={loadUser} />;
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
  const look = route.page === "home" ? (user ? "chat" : "landing") : user === null && route.page !== "group" ? "login" : route.page;
  return (
    <div className={chatting ? "app fixed" : "app"} data-page={look} style={look === "chat" || look === "landing" ? skyPaint(sky.hour, sky.weather) : undefined}>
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
        {!online && (
          <p className="offline" role="alert">
            <b>No signal.</b> What you see may be old until you're back online.
          </p>
        )}
        <Safe key={path}>
          <Suspense fallback={<Loading what="the page" />}>{page()}</Suspense>
        </Safe>
      </main>
      {!chatting && (user !== undefined || route.page === "group") && <footer>Twiggy Genie is a contest demo. No payment is taken and no food is delivered.</footer>}
    </div>
  );
}
