import { useState } from "react";
import { Alert, Loading, Masthead, Problem, Sheet } from "../components/bits";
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
      <p className="muted">
        To answer you, Genie sends your messages, diet, allergies, city and budget to an AI provider (Google or Groq). Your
        name, email and address are not sent.
      </p>
      <div className="row">
        <Leave user={user} onOut={onOut} />
        {!isGuest(user) && <DeleteAccount onOut={onOut} />}
      </div>
    </div>
  );
}

function DeleteAccount({ onOut }: Pick<Props, "onOut">) {
  const [ask, setAsk] = useState(false);
  const remove = useAction(async () => {
    await api("/api/me", { method: "DELETE" });
    onOut();
  });
  return (
    <>
      <button className="btn small danger" onClick={() => setAsk(true)}>
        Delete my account
      </button>
      {ask && (
        <Sheet title="Delete your account?" onClose={() => remove.busy || setAsk(false)}>
          <p>Your profile, orders, chat and connected assistants are deleted now. This can't be undone.</p>
          <Alert>{remove.error}</Alert>
          <div className="row">
            <button className="btn danger" disabled={remove.busy} onClick={() => remove.run()}>
              Delete everything
            </button>
            <button className="btn" disabled={remove.busy} onClick={() => setAsk(false)}>
              Keep my account
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
