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
    D -->|"copied every minute"| M[Menu in memory] --> O
    R[(Redis)] --- X[Rate limits, in front of every address]
```

| File | Job |
|---|---|
| [app/policy.py](app/policy.py) | Can this person eat this dish? |
| [app/catalog.py](app/catalog.py) | Search, menus, arrival time |
| [app/orders.py](app/orders.py) | Cart, preview, place, approve, track, cancel |
| [app/payments.py](app/payments.py) | Test payments, bank messages, refunds |
| [app/accounts.py](app/accounts.py) | Users, tokens and permissions |
| [app/mcp_server.py](app/mcp_server.py) | The 8 tools, a thin layer over catalog and orders |
| [app/oauth.py](app/oauth.py) | Sign in for assistants that can't use a pasted token |
| [app/google.py](app/google.py) | Continue with Google |
| [app/genie.py](app/genie.py), [app/llm.py](app/llm.py) | The chat agent and the model call |
| [app/groups.py](app/groups.py), [app/insights.py](app/insights.py) | Group orders, suggestions, totals |
| [app/api.py](app/api.py) | REST for the web app, and the eval token |
| [app/voice.py](app/voice.py), [app/roman.py](app/roman.py) | Speech to text (Whisper on Groq), the spoken reply (Gemini), and Hindi written in English letters. A spoken order needs a clear yes to the card on that screen |
| [app/limits.py](app/limits.py) | How often one address may call us |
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

## Paying

The order is placed first and is pay on delivery. Paying online is an extra step on an order that already exists, so money can never be taken for an order that wasn't placed. The bank is a test one with three endings: approve, decline, and approve but lose the reply.

| What goes wrong | What happens |
|---|---|
| Pay is clicked many times | One payment. The page sends one request, and a unique index allows one open and one paid payment per order |
| The bank's reply is lost | The page reads the order again and shows what really happened |
| The bank repeats a message, or sends "failed" after "paid" | Only the first change counts |
| The payment lands while the order is being cancelled | Both lock the order row, so it always ends as refunded |
| The payment lands after delivery, or a second one does | Refunded at once |
| Someone fakes a bank message | HMAC signature over the time and the body, refused after five minutes. The amount must match the order too |

Only the logged-in person can pay. An assistant's token can't.

## Permission for each assistant

Every token carries one permission, chosen by the user.

| Permission | What the assistant can do |
|---|---|
| `cart` | Search and fill the cart |
| `tap` (default) | Order after the user approves that exact order on Twiggy |
| `auto` | Order alone within the user's own budget, then ask. The budget is per day so a big order can't be split |

An assistant can cancel only the orders it placed itself.

The **AI assistants** page lists what each one did and what was stopped, such as a dish that breaks an allergy or an order with a code we never gave. It reads the same `events` table the rest of the app writes to.

Tokens from `POST /api/eval/token` are `auto` with no limit, because a test script can't press Approve.

## Genie: ask or act

The model searches and fills the cart. Plain code makes the decisions that matter:

- **Ask** when nothing can be acted on: "make it two" with an empty cart, or "something nice" with no dish, cuisine, price or spice. One question, then decide.
- **Act** otherwise, then show the preview and wait.
- **It has to finish.** If a search found dishes and the model only names one, code sends it back once to add it or to ask.
- **A yes is matched by code**, in English, Hindi or Hinglish, and the whole message has to be a yes. "Yes but make it two" is an edit.
- **The model can't order.** It never sees `place_order`, and its token is `cart`, so the server would refuse anyway.
- **Genie can't make up a price.** A sentence with a rupee amount that no tool or user gave is held back, and the model has to look again. A small backup model once offered a dessert that no search had returned.
- **Limits like "under 300" are read by code too** and added to the search if the model leaves them out.

## Many people at once

`uv run python -m evals.load --users 100` sends a crowd that signs up, searches, fills a cart and orders at the same moment. Everyone also says yes three times in parallel, and each must end with exactly one order.

| 100 people at once, one laptop | |
|---|---|
| Requests answered | 1,200 of 1,200 |
| Speed | 170 to 265 requests a second |
| Double orders, unsafe dishes, errors | 0 |

On the live site, 60 people at once got all 720 requests answered, again with no double orders, unsafe dishes or errors.

- **The menu is cached in memory** and copied again every minute. Search used to read 500 dishes from Postgres each time. The cache is only for browsing: the cart, the preview and the order always read the database, so a restaurant that just closed can't be ordered from.
- **Redis holds the rate limits**, because counts must be shared when there is more than one server. The menu isn't in Redis: a copy in the same process is faster than a network call. If Redis is down, each server counts for itself and ordering continues.
- **Password checks wait in a short line.** Hashing is slow on purpose. When 45 people logged in at once, the waiting logins held every worker thread, `/health` got no answer and Render restarted the app. Now one password is checked at a time, five can wait, the rest are told to try again, and `/health` needs no worker thread. On the live site the same burst then got 13 answers and 32 quick "try again" replies, and `/health` kept answering in under 0.6 s.
- **Tokens are never cached**, so disconnecting an assistant works at once.
- **AI quota is the scarcest thing here.** A provider over its limit is skipped until its limit resets and the next one answers. Each person gets 100 chats a day.

## Security

| Attack | What stops it |
|---|---|
| Reading another person's orders | Every query includes the user id from the token. 17 calls per user are tested against another account |
| SQL injection | Values always travel as parameters, never inside the SQL text |
| Text planted in a restaurant's description | Descriptions never leave the database, and the model has no tool that orders |
| Talking the model into a purchase | Its token is `cart`. Only a yes matched by code, or a tap, places an order |
| Password guessing | 20 tries a minute per address and 10 per account, scrypt, and the same reply and timing for unknown emails |
| Stolen database | Tokens and passwords are stored as hashes |
| Taking over an account through Google | An email that already has an account is never linked, because sign-up doesn't verify emails. State, nonce and PKCE on every login |
| Fake sign-in pages and redirects | Redirect addresses must match exactly, use https and hold no user name. The consent page shows where you will be sent |
| Other sites acting as you | SameSite cookies, JSON-only bodies, no CORS, and pages can't be framed |
| Injected scripts | React escapes all text, and the content security policy allows only our own scripts |
| Huge uploads | Refused above 1 MB, even when the size isn't declared |

`tests/test_db_security.py` and `tests/test_db_traps.py` run these attacks.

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
    orders ||--o{ payments : "paid by"
    users ||--o{ events : "log of what happened"
```

- `quotes` are the previews. The id is the confirmation id, and the snapshot is what the user agreed to.
- `events` is append-only (searches are kept for 90 days) and written in the same transaction as the change it records. The insights page is four SQL views over it.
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
| Own agent loop, no framework | Under 100 lines that can be read top to bottom | We write our own streaming and retries |
| Search filters in Python | The same diet and allergen function is used by search, cart and order | Checks a city's 500 dishes in memory for each search |
| Order first, payment second | The worst failure, paid but no food ordered, can't happen | An unpaid order is collected at the door |
| Order status worked out from the clock | No background worker, nothing lost in a restart | It is a simulation |
| Order again fills the cart and stops there | Prices, menus and allergies change, so it needs a new preview and a new yes | One more tap |
| Two weather services | The free one counts calls per address, and a host shares its address with other apps | Two answers to read |
| Status pushed with SSE | One-way updates over plain HTTP | The server checks every five seconds for each open page |
| Two MCP addresses | Some apps ignore a pasted token once a server mentions OAuth | One more address to explain |
| Every address uses its city centre | The dataset has coordinates only for restaurants | Arrival times are the same across a city |
| Order time runs 6 times faster | A demo shows the whole delivery | Cancelling is possible for 90 real seconds |
