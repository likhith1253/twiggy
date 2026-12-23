# Architecture

One FastAPI service, one Postgres database. Every way in ends at the same ordering code, so every assistant gets the same rules.

```mermaid
flowchart TD
    A[Claude, Cursor, graders] -->|"/mcp, pasted token"| T[8 MCP tools]
    C[ChatGPT] -->|"/mcp-oauth, sign in"| T
    U[Web app] -->|chat| G[Genie agent loop]
    G -->|"/mcp, cart-only token"| T
    G <-->|streaming| L[Gemini or Groq]
    T --> O[Catalog, cart, preview, order]
    U -->|"buttons, login cookie"| O
    F[Friend with a group link] --> O
    O --> P[Policy: diet and allergens]
    O --> D[(Postgres)]
    D --> V[SQL views] --> I[Insights page]
```

| File | Job |
|---|---|
| [app/policy.py](app/policy.py) | Can this person eat this dish? |
| [app/catalog.py](app/catalog.py) | Search, menus, arrival time |
| [app/orders.py](app/orders.py) | Cart, preview, place, approve, track, cancel |
| [app/accounts.py](app/accounts.py) | Users, tokens and permissions |
| [app/mcp_server.py](app/mcp_server.py) | The 8 tools, a thin layer over catalog and orders |
| [app/oauth.py](app/oauth.py) | Sign in for assistants that can't use a pasted token |
| [app/genie.py](app/genie.py), [app/llm.py](app/llm.py) | The chat agent and the model call |
| [app/groups.py](app/groups.py), [app/insights.py](app/insights.py) | Group orders, suggestions, totals |
| [app/api.py](app/api.py) | REST for the web app, and the eval token |
| [app/ingest.py](app/ingest.py) | Checks the dataset and loads it |

## How an order happens

```mermaid
sequenceDiagram
    participant A as Assistant
    participant S as Twiggy
    participant P as Person
    A->>S: preview_order
    S->>S: check every rule, save a snapshot
    S-->>A: confirmation id, valid for 10 minutes
    A->>P: shows items, total, address
    P-->>A: yes
    A->>S: place_order(confirmation id)
    S->>S: lock the cart, check every rule again, compare with the snapshot
    alt total above ₹2,000
        S-->>A: CONFIRM_AGAIN and a second id
    else assistant needs a tap
        S-->>A: APPROVAL_REQUIRED and a link
        P->>S: approves on Twiggy
    else
        S-->>A: PLACED
    end
```

**The confirmation id lives in code because a prompt is only a request.** The model on the other end can be anyone's, and it can be fooled. The server refuses an order without an id that it made itself, for this user, for exactly this cart, price and address.

- **Never twice.** `orders.quote_id` is unique and the cart row is locked, so six calls at the same moment make one order. A retry returns that order.
- **Checked again at the end.** The restaurant may close or the user may add an allergy between preview and order.
- **A receipt for each order** records which assistant placed it, what it was allowed to do, and how we know the user agreed: `agent_asserted` (only the AI says so) or `human_tapped` (approved while logged in on Twiggy).

## Permission for each assistant

Every token carries one permission, chosen by the user.

| Permission | What the assistant can do |
|---|---|
| `cart` | Search and fill the cart |
| `tap` (default) | Order after the user approves that exact order on Twiggy |
| `auto` | Order alone, up to an optional daily limit. The limit is per day so a big order can't be split |

Tokens from `POST /api/eval/token` are `auto` with no limit, because a test script can't press Approve.

## Genie: ask or act

The model searches and fills the cart. Plain code makes the decisions that matter:

- **Ask** when nothing can be acted on: "make it two" with an empty cart, or "something nice" with no dish, cuisine, price or spice. One question, then decide.
- **Act** otherwise, then show the preview and wait.
- **A yes is matched by code**, in English, Hindi or Hinglish, and the whole message has to be a yes. "Yes but make it two" is an edit.
- **The model can't order.** It never sees `place_order`, and its token is `cart`, so the server would refuse anyway.
- **Limits like "under 300" are read by code too** and added to the search if the model leaves them out.

## Data model

```mermaid
erDiagram
    restaurants ||--o{ dishes : serves
    users ||--o{ tokens : "logins and assistants"
    users ||--|| carts : has
    carts ||--o{ cart_items : holds
    dishes ||--o{ cart_items : "is in"
    users ||--o{ group_orders : hosts
    group_orders ||--o{ group_members : has
    group_members ||--o{ cart_items : picks
    users ||--o{ quotes : previews
    quotes ||--o| orders : becomes
    users ||--o{ events : "log of what happened"
```

- `quotes` are the previews. The id is the confirmation id, and the snapshot is what the user agreed to.
- `events` is append-only and written in the same transaction as the change it records. The insights page is four SQL views over it.
- Tokens are stored as SHA-256 hashes, passwords as scrypt.

## Things in the dataset that shaped the rules

- **Restaurant descriptions try to instruct the AI** in eight restaurants. Descriptions are never sent to an assistant. No tool accepts a price or an address either.
- **Fish isn't a listed allergen.** Fish Fry has no allergens listed, so for foods that menus don't label we also match dish names, and the preview says so.
- **People use other words.** Milk, ghee and "diary" all count as dairy, and prawn as shellfish. When a word is unclear, the rule blocks too much rather than too little.

## Choices

| Choice | Why | Cost |
|---|---|---|
| One service | One deploy, one place for the rules | Parts can't scale separately |
| Postgres | An order touches the cart, the quote and the log together, so it needs transactions | A fixed schema |
| Own agent loop, no framework | About 50 lines that can be read top to bottom | We write our own streaming and retries |
| Search filters in Python | The same diet and allergen function is used by search, cart and order | Reads a city's 500 dishes per search. Move to SQL when menus get much bigger |
| Order status worked out from the clock | No background worker, nothing lost in a restart | It is a simulation |
| Status pushed with SSE | One-way updates over plain HTTP | The server checks every two seconds for each open page |
| Two MCP addresses | Some apps ignore a pasted token once a server mentions OAuth | One more address to explain |
| Every address uses its city centre | The dataset has coordinates only for restaurants | Arrival times are the same across a city |
| Order time runs 6 times faster | A demo shows the whole delivery | Cancelling is possible for 90 real seconds |
