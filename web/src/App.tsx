import { Component, lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Icon, Link, Loading, Masthead, Problem } from "./components/bits";
import { Leave } from "./components/leave";
import { api, ApiError, messageOf, type User } from "./lib/api";
import { forgetGroup } from "./lib/cart";
import { isGuest } from "./lib/guest";
import { patient, usePath } from "./lib/hooks";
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
const Privacy = lazy(() => import("./pages/Privacy").then((m) => ({ default: m.Privacy })));
const Group = lazy(() => load.group().then((m) => ({ default: m.Group })));

/** Tells other open tabs that the account changed here, because they share its cookie. */
const tabs = new BroadcastChannel("twiggy-session");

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
  privacy: "Privacy",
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
      setUser(await patient<User>("/api/me"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setUser(null);
      else setError(messageOf(e));
    }
  }
  useEffect(() => {
    const out = () => setUser(null);
    addEventListener("signed-out", out);
    tabs.onmessage = loadUser;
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

  function signedIn(now: User) {
    setUser(now);
    tabs.postMessage(null);
  }
  function signedOut() {
    forgetGroup();
    tabs.postMessage(null);
    if (location.pathname !== "/") history.pushState(null, "", "/");
    // Together, so the login card for the old page never flashes up.
    flushSync(() => {
      setUser(null);
      dispatchEvent(new Event("popstate"));
    });
    scrollTo(0, 0);
    main.current?.focus();
  }

  function page() {
    if (route.page === "group") return <Group key={route.id} code={route.id} />;
    if (route.page === "privacy") return <Privacy />;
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
      if (route.page === "home") return <Landing onUser={signedIn} />;
      // An approval belongs to one account, so a new demo account can't open it.
      const approving = route.page === "approve";
      return (
        <div className="page narrow">
          <AuthCard onUser={signedIn} demo={!approving} title={approving ? "Log in to see this order" : "Log in to continue"} />
        </div>
      );
    }
    // Google doesn't know what someone can eat, so that comes before any food.
    if (!user.profile_done) return <Profile onUser={setUser} onOut={signedOut} />;
    if (route.page === "home") return <Chat key={user.email} user={user} />;
    if (route.page === "orders") return <Orders />;
    if (route.page === "connect") return <Connect />;
    if (route.page === "insights") return <Insights />;
    if (route.page === "approve") return <Approve key={route.id} id={route.id} />;
    return <Profile onUser={setUser} onOut={signedOut} />;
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
        {user && isGuest(user) && <span className="demo-mark">Demo</span>}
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
        {user && <Leave key={user.email} user={user} onOut={signedOut} />}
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
      {!chatting && (user !== undefined || route.page === "group") && <footer>Twiggy Genie is a contest demo. No real money is taken and no food is delivered. <Link to="/privacy">Privacy</Link></footer>}
    </div>
  );
}
