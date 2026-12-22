# Twiggy Genie

Order food in six Indian cities from any AI assistant over MCP, or from the Genie web chat.

## Stack

| Part | Built with |
|---|---|
| API and MCP server | Python, FastAPI |
| Database | Postgres |
| Web app | React, TypeScript, Vite |

## Run it

You need [uv](https://docs.astral.sh/uv/), Node 24 and a Postgres database.

```bash
cp .env.example .env                               # fill in DATABASE_URL
uv run --env-file .env python -m app.ingest        # create tables and load the menu
uv run --env-file .env uvicorn app.main:app --reload
```

In a second terminal:

```bash
cd web
npm install
npm run dev
```

## Tests

```bash
uv run pytest
```

## Folders

```
app/     API, tables and dataset loader
data/    restaurants, dishes and test intents
tests/   tests
web/     chat web app
```
