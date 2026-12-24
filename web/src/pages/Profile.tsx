import { useState } from "react";
import { Alert, Loading, Masthead, Problem } from "../components/bits";
import { DeliveryFields, DietFields, readDiet } from "../components/fields";
import { api, type User } from "../lib/api";
import { useAction, useLoad } from "../lib/hooks";

type Props = { onUser: (u: User) => void; onLogout: () => Promise<void> };

/** Loaded fresh each time: Genie adds an allergy when you mention one, and saving must not undo that. */
export function Profile(props: Props) {
  const { data, error, reload } = useLoad<User>("/api/me");
  if (error) return <Problem message={error} retry={reload} />;
  if (!data) return <Loading what="your profile" />;
  return <Form user={data} {...props} />;
}

function Form({ user, onUser, onLogout }: Props & { user: User }) {
  const [saved, setSaved] = useState(false);
  const save = useAction(async (data: FormData) => {
    setSaved(false);
    const { name, city, address, budget } = Object.fromEntries(data);
    onUser(
      await api<User>("/api/me", {
        method: "PATCH",
        body: { name, city, address, budget: Number(budget), ...readDiet(data) },
      }),
    );
    setSaved(true);
  });
  const logout = useAction(onLogout);
  return (
    <div className="page">
      <Masthead title="Your profile">
        <p>Genie and every connected assistant follow these.</p>
      </Masthead>
      <form
        className="panel"
        onChange={() => setSaved(false)}
        onSubmit={(e) => {
          e.preventDefault();
          void save.run(new FormData(e.currentTarget));
        }}
      >
        <label className="field wide">
          Name
          <input name="name" required maxLength={80} defaultValue={user.name} autoComplete="given-name" />
        </label>
        <DietFields diet={user.diet} allergens={user.allergens} />
        <DeliveryFields {...user} />
        <Alert>{save.error}</Alert>
        <div className="row">
          <button className="btn main" disabled={save.busy}>
            Save changes
          </button>
          <span role="status">{saved && "Saved"}</span>
        </div>
      </form>
      <p className="muted">
        {/^guest-.+@example\.com$/.test(user.email)
          ? "This is a demo account. If you log out, you can't get back into it."
          : `Logged in as ${user.email}`}
      </p>
      <Alert>{logout.error}</Alert>
      <button className="btn" disabled={logout.busy} onClick={() => logout.run()}>
        Log out
      </button>
    </div>
  );
}
