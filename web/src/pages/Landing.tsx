import { lazy, Suspense, useState } from "react";
// Straight from their files: the art index would pull every dish into the first download.
import { Border } from "../art/ornaments";
import { Street } from "../art/Street";
import { Alert } from "../components/bits";
import { DeliveryFields, DietFields, readDiet } from "../components/fields";
import { PassShow } from "../components/pass";
import { api, type User } from "../lib/api";
import { useAction, useLoad } from "../lib/hooks";
import { useSky } from "../lib/sky";

// The dish drawings are heavy and below the first screen, so they come after it.
const Story = lazy(() => import("./Story").then((m) => ({ default: m.Story })));

type SignedIn = (user: User) => void;

const signup = (body: object) => api<User>("/api/signup", { body });

function TryDemo({ onUser }: { onUser: SignedIn }) {
  const demo = useAction(async () => {
    onUser(
      await signup({
        name: "Guest",
        email: `guest-${crypto.randomUUID()}@example.com`,
        password: crypto.randomUUID(),
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        address: "14, 2nd Cross, Indiranagar",
        budget: 500,
      }),
    );
  });
  return (
    <>
      <button className="btn main huge" disabled={demo.busy} onClick={() => demo.run()}>
        {demo.busy ? "Setting up your account" : "Try the demo"}
      </button>
      <p className="small">
        No form to fill in. Order by typing or speaking. The demo account is vegetarian, no peanut, Bengaluru, ₹500 budget. Its cart and orders go away when
        you exit.
      </p>
      <Alert>{demo.error}</Alert>
    </>
  );
}

export function Landing({ onUser }: { onUser: SignedIn }) {
  const sky = useSky();
  return (
    <div className="landing">
      <section className="hero">
        <Street hour={sky.hour} weather={sky.weather} />
        <div className="hero-say">
          <h1 className="lettered">Hungry? Just say so.</h1>
          <p className="lead">Genie finds the food, fills your tiffin and waits for your yes.</p>
          <Alert>{loginError()}</Alert>
          <div className="hero-go">
            <TryDemo onUser={onUser} />
          </div>
          <a className="quiet" href="#start">
            Log in or sign up
          </a>
        </div>
      </section>
      <Border />
      <Suspense fallback={<section className="story" />}>
        <Story />
      </Suspense>
      <section className="landing-passes" aria-labelledby="passes-title">
        <div>
          <h2 id="passes-title">Your AI can order too. You decide how far it goes.</h2>
          <p className="lead">Connect Claude, Cursor or any MCP app, and hand it one of three passes.</p>
        </div>
        <PassShow />
      </section>
      <section className="landing-start">
        <h2>Rather have your own account?</h2>
        <AuthCard onUser={onUser} />
      </section>
    </div>
  );
}

const LOGIN_ERRORS: Record<string, string> = {
  email_taken: "That email already has an account here. Log in with its password.",
  google_failed: "Google login didn't finish. Try again, or use your email and password.",
};
const loginError = () => {
  const code = new URLSearchParams(location.search).get("login");
  return code ? (LOGIN_ERRORS[code] ?? LOGIN_ERRORS.google_failed) : "";
};

export function AuthCard({ onUser, demo, title }: { onUser: SignedIn; demo?: boolean; title?: string }) {
  const [mode, setMode] = useState<"signup" | "login">(title ? "login" : "signup");
  const submit = useAction(async (data: FormData) => {
    const { email, password, name, city, address, budget } = Object.fromEntries(data);
    onUser(
      mode === "login"
        ? await api<User>("/api/login", { body: { email, password } })
        : await signup({ name, email, password, city, address, budget: Number(budget), ...readDiet(data) }),
    );
  });
  const isNew = mode === "signup";
  const options = useLoad<{ google: boolean }>("/api/auth/options");
  return (
    <section className="panel auth" id="start" aria-label="Get started">
      {title && <h1>{title}</h1>}
      {demo && (
        <div className="demo">
          <TryDemo onUser={onUser} />
        </div>
      )}
      {options.data?.google && (
        <a className="btn full google" href="/api/auth/google">
          Continue with Google
        </a>
      )}
      <div className="tabs">
        <button aria-pressed={isNew} onClick={() => setMode("signup")}>
          Sign up
        </button>
        <button aria-pressed={!isNew} onClick={() => setMode("login")}>
          Log in
        </button>
      </div>
      <form
        key={mode}
        onSubmit={(e) => {
          e.preventDefault();
          void submit.run(new FormData(e.currentTarget));
        }}
      >
        {isNew && (
          <label className="field wide">
            Name
            <input name="name" autoComplete="given-name" required maxLength={80} />
          </label>
        )}
        <label className={isNew ? "field" : "field wide"}>
          Email
          <input name="email" type="email" autoComplete="email" required maxLength={200} />
        </label>
        <label className={isNew ? "field" : "field wide"}>
          Password
          <input
            name="password"
            type="password"
            autoComplete={isNew ? "new-password" : "current-password"}
            required
            minLength={isNew ? 8 : undefined}
            maxLength={200}
          />
          {isNew && <small>8 characters or more</small>}
        </label>
        {isNew && (
          <>
            <DietFields />
            <DeliveryFields />
          </>
        )}
        <Alert>{submit.error}</Alert>
        <button className="btn full" disabled={submit.busy}>
          {isNew ? "Create account" : "Log in"}
        </button>
      </form>
    </section>
  );
}
