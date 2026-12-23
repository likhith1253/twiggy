import { useState } from "react";
import { Alert } from "../components/bits";
import { DeliveryFields, DietFields, readDiet } from "../components/fields";
import { api, type User } from "../lib/api";
import { useAction } from "../lib/hooks";

type SignedIn = (user: User) => void;

const signup = (body: object) => api<User>("/api/signup", { body });

export function Landing({ onUser }: { onUser: SignedIn }) {
  return (
    <div className="landing">
      <div className="pitch">
        <h1>Say what you're craving. Genie does the ordering.</h1>
        <p className="lead">
          Chat in English, Hindi or a mix. Genie searches 120 restaurants in six cities, fills your cart and waits for
          your yes.
        </p>
        <div className="carrier">
          <ol>
            <li>
              <h2>You ask</h2>
              <p className="said" lang="hi-Latn">
                Kuch spicy chahiye, ₹300 ke andar
              </p>
            </li>
            <li>
              <h2>Genie checks</h2>
              <p>Your diet, your allergies, your budget and whether the kitchen is open.</p>
            </li>
            <li>
              <h2>You say yes</h2>
              <p>You see the dishes, the address and the full price first.</p>
            </li>
          </ol>
        </div>
        <p className="lead">
          Use Claude or Cursor? Connect it to Twiggy and choose how much it may do, from filling your cart to ordering
          within a daily limit.
        </p>
      </div>
      <AuthCard onUser={onUser} demo />
    </div>
  );
}

export function AuthCard({ onUser, demo, title }: { onUser: SignedIn; demo?: boolean; title?: string }) {
  const [mode, setMode] = useState<"signup" | "login">(title ? "login" : "signup");
  const tryDemo = useAction(async () => {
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
  const submit = useAction(async (data: FormData) => {
    const { email, password, name, city, address, budget } = Object.fromEntries(data);
    onUser(
      mode === "login"
        ? await api<User>("/api/login", { body: { email, password } })
        : await signup({ name, email, password, city, address, budget: Number(budget), ...readDiet(data) }),
    );
  });
  const isNew = mode === "signup";
  return (
    <section className="panel auth" aria-label="Get started">
      {title && <h1>{title}</h1>}
      {demo && (
        <div className="demo">
          <button className="btn main full big" disabled={tryDemo.busy} onClick={() => tryDemo.run()}>
            {tryDemo.busy ? "Setting up your account" : "Try the demo"}
          </button>
          <p className="muted small">
            No typing. You get a fresh account: vegetarian, allergic to peanut, in Bengaluru, ₹500 budget.
          </p>
          <Alert>{tryDemo.error}</Alert>
        </div>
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
