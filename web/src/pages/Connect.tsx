import { useState } from "react";
import { Alert, Link, Loading, Masthead, Problem } from "../components/bits";
import { CopyRow } from "../components/cart";
import { PassArt, PermissionFields, readPermission, slipText } from "../components/pass";
import { api, type Permission } from "../lib/api";
import { useAction, useLoad } from "../lib/hooks";

type Did = { at: string; assistant: string; text: string; stopped: boolean };
type Assistant = { id: string; label: string; permission: Permission; auto_limit: number | null; created_at: string };

export function Connect() {
  const request = new URLSearchParams(location.search).get("request");
  return request ? <Consent id={request} /> : <Assistants />;
}

function Assistants() {
  const list = useLoad<Assistant[]>("/api/assistants");
  const did = useLoad<Did[]>("/api/activity");
  const [made, setMade] = useState<{ label: string; token: string } | null>(null);
  const create = useAction(async (data: FormData) => {
    setMade(await api("/api/assistants", { body: { label: String(data.get("label")).trim(), ...readPermission(data) } }));
    await list.reload();
  });
  const cut = useAction(async (id: string) => {
    await api(`/api/assistants/${id}`, { method: "DELETE" });
    await list.reload();
  });

  return (
    <div className="page">
      <Masthead title="AI assistants">
        <p>
          Let Claude, Cursor or another AI app order food for you. Each one carries a pass that says how far it may go, and
          you can tear it up any time.
        </p>
      </Masthead>
      {made ? (
        <Setup {...made} onDone={() => setMade(null)} />
      ) : (
        <form
          className="issue"
          onSubmit={(e) => {
            e.preventDefault();
            void create.run(new FormData(e.currentTarget));
          }}
        >
          <h2 className="wide">Connect an assistant</h2>
          <label className="field wide">
            Name it
            <input name="label" required maxLength={60} pattern=".*\S.*" defaultValue="Claude" />
          </label>
          <PermissionFields />
          <Alert>{create.error}</Alert>
          <button className="btn main big" disabled={create.busy}>
            Create connection
          </button>
        </form>
      )}
      <h2>Connected</h2>
      <Alert>{cut.error}</Alert>
      {list.error ? (
        <Problem message={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Loading what="your assistants" />
      ) : list.data.length === 0 ? (
        <p className="muted">Nothing connected yet.</p>
      ) : (
        <ul className="stubs">
          {list.data.map((a) => (
            <li key={a.id} className={a.permission}>
              <PassArt kind={a.permission} />
              <div>
                <b>{a.label}</b>
                <p className="muted">
                  {slipText(a.permission, a.auto_limit)}. Added {new Date(a.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                </p>
              </div>
              <button className="btn danger" disabled={cut.busy} aria-label={`Disconnect ${a.label}`} onClick={() => cut.run(a.id)}>
                Disconnect
              </button>
            </li>
          ))}
        </ul>
      )}
      {!!did.data?.length && (
        <>
          <h2>What they did</h2>
          <p className="muted">The latest first. A red line is something Twiggy refused.</p>
          <ul className="did">
            {did.data.map((d, i) => (
              <li key={i} className={d.stopped ? "stopped" : undefined}>
                <b>{d.assistant}</b>
                <span>
                  {d.stopped && <strong>Stopped. </strong>}
                  {d.text}
                </span>
                <time dateTime={d.at} className="muted">
                  {new Date(d.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                </time>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Setup({ label, token, onDone }: { label: string; token: string; onDone: () => void }) {
  const url = `${location.origin}/mcp`;
  const auth = `Bearer ${token}`;
  const cursor = JSON.stringify({ mcpServers: { twiggy: { url, headers: { Authorization: auth } } } }, null, 2);
  return (
    <section className="panel setup" aria-labelledby="setup-title">
      <h2 id="setup-title">{label} is ready to connect</h2>
      <p className="again" role="status">
        Copy what you need now. For your protection, this token is shown only once.
      </p>
      <CopyRow label="Token" value={token} />
      <h3>Claude Code</h3>
      <p>Run this in your terminal.</p>
      <CopyRow label="Claude command" value={`claude mcp add --transport http twiggy ${url} --header "Authorization: ${auth}"`} />
      <h3>Cursor</h3>
      <p>
        Put this in <code>.cursor/mcp.json</code> in your project, or <code>~/.cursor/mcp.json</code> for all projects.
      </p>
      <CopyRow label="mcp.json" value={cursor} />
      <h3>Any other MCP app</h3>
      <CopyRow label="Address" value={url} />
      <CopyRow label="Authorization header" value={auth} />
      <h3>Apps that ask you to log in instead</h3>
      <p>ChatGPT and the Claude website don't take a token. Give them this address and log in when they ask.</p>
      <CopyRow label="Login address" value={`${location.origin}/mcp-oauth`} />
      <button className="btn" onClick={onDone}>
        I've copied it
      </button>
    </section>
  );
}

function Consent({ id }: { id: string }) {
  const path = `/api/oauth/requests/${encodeURIComponent(id)}`;
  const ask = useLoad<{ client_name: string; redirect_host: string }>(path);
  const [sent, setSent] = useState(false);
  const decide = useAction(async (data: FormData, allow: boolean) => {
    const { redirect } = await api<{ redirect: string }>(path, { body: { ...readPermission(data), allow } });
    // An app may use its own scheme, such as cursor://, but never one that runs code here.
    if (/^(javascript|data|vbscript|blob):/i.test(new URL(redirect).protocol)) throw new Error("bad redirect");
    setSent(true);
    location.assign(redirect);
  });
  if (ask.error)
    return (
      <div className="page narrow">
        <h1>This request has ended</h1>
        <p>{ask.status === 404 ? "Connection requests expire quickly. Go back to your AI app and connect again." : ask.error}</p>
        <Link className="btn" to="/connect">
          See your assistants
        </Link>
      </div>
    );
  if (!ask.data) return <Loading what="the request" />;
  const { client_name, redirect_host } = ask.data;
  if (sent)
    return (
      <div className="page narrow">
        <h1>Going back to {client_name}</h1>
        <p>If nothing happens, switch to the app yourself. You can close this tab.</p>
      </div>
    );
  return (
    <div className="page">
      <Masthead title={`${client_name} wants to order food for you`}>
        <p>
          It will send you back to <b className="code">{redirect_host}</b>. Apps choose their own names, so only continue
          if you started this and know that address.
        </p>
      </Masthead>
      <form
        className="issue"
        onSubmit={(e) => {
          e.preventDefault();
          const button = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
          void decide.run(new FormData(e.currentTarget), button.value === "allow");
        }}
      >
        <PermissionFields />
        <Alert>{decide.error}</Alert>
        <div className="decide">
          <button className="btn main big" value="allow" disabled={decide.busy}>
            Allow
          </button>
          <button className="btn" value="deny" formNoValidate disabled={decide.busy}>
            Don't allow
          </button>
        </div>
      </form>
    </div>
  );
}
