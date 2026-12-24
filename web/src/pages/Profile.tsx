import { useState } from "react";
import { Alert, Loading, Masthead, Problem } from "../components/bits";
import { DeliveryFields, DietFields, readDiet } from "../components/fields";
import { Leave } from "../components/leave";
import { api, type User } from "../lib/api";
import { isGuest } from "../lib/guest";
import { navigate, useAction, useLoad } from "../lib/hooks";

type Props = { onUser: (u: User) => void; onOut: () => void };

/** Loaded fresh each time: Genie adds an allergy when you mention one, and saving must not undo that. */
export function Profile(props: Props) {
  const { data, error, reload } = useLoad<User>("/api/me");
  if (error) return <Problem message={error} retry={reload} />;
  if (!data) return <Loading what="your profile" />;
  return <Form user={data} {...props} />;
}

function Form({ user, onUser, onOut }: Props & { user: User }) {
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
    if (!user.profile_done) navigate("/");
  });
  return (
    <div className="page">
      <Masthead title={user.profile_done ? "Your profile" : "What can you eat?"}>
        <p>
          {user.profile_done
            ? "Genie and every connected assistant follow these."
            : "Set your diet, allergies and address once. Genie and every connected assistant follow them."}
        </p>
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
            {user.profile_done ? "Save changes" : "Save and start ordering"}
          </button>
          <span role="status">{saved && "Saved"}</span>
        </div>
      </form>
      <p className="muted">
        {isGuest(user)
          ? "This is a demo account. Its cart and orders go away when you exit, and you can't get them back."
          : `Logged in as ${user.email}`}
      </p>
      <Leave user={user} onOut={onOut} />
    </div>
  );
}
