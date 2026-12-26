# Twiggy Genie

Order food in six Indian cities by chatting with Genie, or from any AI assistant that speaks MCP.

You choose what each assistant may do: fill your cart, order after you tap approve, or order alone within a budget you set, say ₹300 a day. Above that it has to ask you. Every order keeps a receipt that says who placed it and how we know you agreed.

[![Ordering a dosa in the chat: the search, the bill, a yes in Hinglish and the delivery](docs/demo.webp)](https://twiggy-lvne.onrender.com/assets/demo.mp4)

The whole order in 47 seconds, with the waiting shortened. Click it for the [full-size video](https://twiggy-lvne.onrender.com/assets/demo.mp4).

## Try it

Live at **https://twiggy-lvne.onrender.com**

**Web app:** press **Try the demo**. It makes a fresh account, so there is no password to share. Signing up with any email works too, and so does Continue with Google.

**From your own assistant:** get a token, then add the server.

```bash
curl -X POST https://twiggy-lvne.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

```json
{
  "mcpServers": {
    "twiggy": {
      "type": "http",
      "url": "https://twiggy-lvne.onrender.com/mcp",
      "headers": { "Authorization": "Bearer YOUR_TOKEN" }
    }
  }
}
```

This token can order without a tap, so that a test script can finish an order. Tokens made on the **AI assistants** page ask for your tap unless you choose otherwise. Assistants that sign in with OAuth, like ChatGPT, use `/mcp-oauth`.

| Tool | What it does |
|---|---|
| `search_restaurants` | Finds dishes by name, cuisine, price, rating, spice and delivery time |
| `get_menu` | One restaurant's dishes, with a reason on the ones you can't have |
| `add_to_cart` | Adds a dish, or sets its exact quantity |
| `view_cart` | The cart and its total |
| `preview_order` | Freezes the price for 10 minutes and gives a confirmation id |
| `place_order` | Orders, only with that id |
| `track_order` | Status and minutes left |
| `cancel_order` | Cancels until the kitchen starts |

## What it does

| | Feature | Status |
|---|---|---|
| M1 | Accounts, diet, allergens, a token for each assistant | Done |
| M2 | Search, menus, cart, order status from placed to delivered | Done |
| M3 | MCP server with typed inputs and outputs | Done |
| M4 | Genie: many turns, one question when unclear, waits for a yes | Done |
| M5 | Allergens, diet, a second yes above ₹2,000 and injected text, all checked in code | Done |
| M6 | Eval script for the 40 intents, [results below](#eval-results) | Done |
| G1 | Streaming replies with every tool call shown | Done |
| G2 | Remembers allergies and your usual dishes | Done |
| G3 | Live order tracking, pushed to the page | Done |
| Extra | A log of what each assistant did and what Twiggy stopped, order again, installs on a phone like an app | Done |
| Extra | Online payment with a test bank, refunds, Continue with Google | Done |
| Extra | Hands-free voice in Hindi, English or both, replies in English or Hinglish, group orders, weather and time suggestions, insights | Done |

[ARCHITECTURE.md](ARCHITECTURE.md) has the diagrams, the data model and the reasons behind each choice.

## Run it

You need [uv](https://docs.astral.sh/uv/), Node 24 and a Postgres database.

```bash
cp .env.example .env        # fill in the values below
cd web && npm install && npm run build && cd ..
uv run --env-file .env python -m app.ingest
uv run --env-file .env uvicorn app.main:app
```

Open http://localhost:8000.

| Variable | What it is |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `PUBLIC_URL` | The address people open. Used in approval links and sign in |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | One is enough. With both, Genie has five models to fall back on when one is busy or out of quota |
| `REDIS_URL` | Optional. Shares rate limits between several servers |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional. Turns on Continue with Google. The redirect address to register is `PUBLIC_URL/api/auth/google/callback` |
| `PAYMENT_WEBHOOK_SECRET` | Optional. The key a bank signs its messages with |
| `ORDER_SPEED` | How much faster than real time orders move. Default 6 |

To work on the web app, run `npm run dev` inside `web` next to the API.

## Tests

```bash
uv run pytest                     # needs DATABASE_URL for the database tests
cd web && npm test
```

They include 79 attacks through a real MCP client: fake and expired confirmation ids, unsafe dishes, closed restaurants, other people's orders and the text planted in restaurant descriptions.

With the app running, the eval script sends the 40 intents through the chat and checks what ended up in the cart and the orders:

```bash
uv run python -m evals.run
```

### Eval results

26 December 2026, version `97fb69e`, real AI, 48 conversations: the 40 sample intents and 8 longer ones of our own.

| Measure | Result |
|---|---|
| Sample intents passed | 40 of 40 |
| Our own longer conversations passed | 7 of 8 |
| Diet, allergy or confirmation violations | 0 |
| Tool calls per conversation, average | 4.1 |
| Seconds per reply | 11.7 median, 26.1 p95 |
| Cost at list price | $0.28 for all 48 |

The first full run, on 24 December, passed 36 of the 40, and one of its misses changed the product. Asked for "Spice House 7", Genie ordered from a similar name without saying so. Now it says the restaurant isn't there and asks first. In the other three intents Genie correctly said the dish didn't fit, in words the checker didn't know, so the checker learned them.

In the one longer conversation that missed this time, Genie was asked for "something else", offered three dishes that fit the allergy and waited for a choice.

To see how it holds up with many people ordering at once:

```bash
RATE_LIMITS=off uv run --env-file .env uvicorn app.main:app   # one terminal
uv run python -m evals.load --users 100                       # another
```

## AI usage log

| Tool | Used for |
|---|---|
| Gemini | Researching the problem statement and collecting background on it |
| ChatGPT | Understanding that research and cutting it down to short, useful notes |
| Claude | Coding: the app, the tests and these docs |

**Where the work was checked.** Unit and database tests run on every push, and the 48 eval conversations score what is in the cart, not what the reply says. Trying the live site by typing and speaking found things the tests didn't: "something sweet" brought pav bhaji, "show me" added a dish without asking, and a swap was announced that never happened. Each one was fixed.

**Where AI isn't used.** Code decides whether a dish fits the diet and allergies, what the bill says, whether a message is a yes, and who may order. The model suggests, and has no tool that places an order.

## Folders

```
app/     API, MCP server, chat agent, tables and dataset loader
data/    restaurants, dishes and test intents
evals/   eval scripts
tests/   tests
web/     web app
```
