CREATE TABLE IF NOT EXISTS restaurants (
    id          text PRIMARY KEY,
    name        text NOT NULL,
    city        text NOT NULL,
    cuisine     text NOT NULL,
    description text NOT NULL,
    lat         double precision NOT NULL,
    lng         double precision NOT NULL,
    rating      numeric(2, 1) NOT NULL CHECK (rating BETWEEN 0 AND 5),
    open_hours  text NOT NULL,
    is_open     boolean NOT NULL,
    price_band  smallint NOT NULL CHECK (price_band BETWEEN 1 AND 3)
);

CREATE TABLE IF NOT EXISTS dishes (
    id            text PRIMARY KEY,
    restaurant_id text NOT NULL REFERENCES restaurants (id),
    name          text NOT NULL,
    veg_type      text NOT NULL CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
    jain_friendly boolean NOT NULL,
    spice_level   smallint NOT NULL CHECK (spice_level BETWEEN 0 AND 5),
    allergens     text[] NOT NULL,
    price         integer NOT NULL CHECK (price > 0), -- rupees
    prep_minutes  smallint NOT NULL CHECK (prep_minutes > 0),
    rating        numeric(2, 1) NOT NULL CHECK (rating BETWEEN 0 AND 5)
);

CREATE INDEX IF NOT EXISTS restaurants_city ON restaurants (city);
CREATE INDEX IF NOT EXISTS dishes_restaurant ON dishes (restaurant_id);

CREATE TABLE IF NOT EXISTS users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email         text UNIQUE, -- NULL for eval users, who have no login
    password_hash text,
    name          text NOT NULL,
    diet          text NOT NULL CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
    allergens     text[] NOT NULL DEFAULT '{}',
    city          text NOT NULL,
    address       text NOT NULL,
    lat           double precision NOT NULL,
    lng           double precision NOT NULL,
    budget        integer NOT NULL CHECK (budget > 0),
    created_at    timestamptz NOT NULL DEFAULT now()
);

-- CREATE TABLE skips a table that exists, so later columns are added here.
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub text UNIQUE; -- Google's id for the person
-- false until someone who came through Google has told us their diet and allergies
ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_done boolean NOT NULL DEFAULT true;

-- Only the SHA-256 of a token is stored, so a leaked table can't be used to log in.
CREATE TABLE IF NOT EXISTS tokens (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hash       text NOT NULL UNIQUE,
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    label      text NOT NULL,
    kind       text NOT NULL CHECK (kind IN ('session', 'assistant')),
    permission text NOT NULL CHECK (permission IN ('cart', 'tap', 'auto')),
    auto_limit integer CHECK (auto_limit > 0), -- rupees per day, NULL means no limit
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz,
    revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS tokens_user ON tokens (user_id);

CREATE TABLE IF NOT EXISTS group_orders (
    code         text PRIMARY KEY,
    host_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at   timestamptz NOT NULL DEFAULT now(),
    closed_at    timestamptz
);
CREATE INDEX IF NOT EXISTS group_orders_host ON group_orders (host_id);

CREATE TABLE IF NOT EXISTS group_members (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code       text NOT NULL REFERENCES group_orders (code) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE,
    name       text NOT NULL,
    diet       text NOT NULL CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
    allergens  text[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS carts (
    user_id       uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    restaurant_id text REFERENCES restaurants (id)
);

CREATE TABLE IF NOT EXISTS cart_items (
    user_id   uuid NOT NULL REFERENCES carts (user_id) ON DELETE CASCADE,
    dish_id   text NOT NULL REFERENCES dishes (id),
    member_id uuid REFERENCES group_members (id) ON DELETE CASCADE, -- who eats it, NULL is the user
    quantity  integer NOT NULL CHECK (quantity BETWEEN 1 AND 50),
    UNIQUE NULLS NOT DISTINCT (user_id, dish_id, member_id)
);

CREATE TABLE IF NOT EXISTS quotes (
    id          text PRIMARY KEY, -- the confirmation id
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    snapshot    jsonb NOT NULL,
    total       integer NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    expires_at  timestamptz NOT NULL,
    confirms    text UNIQUE REFERENCES quotes (id) ON DELETE CASCADE, -- set on the second id of a large order
    approved_at timestamptz,
    evidence    text CHECK (evidence IN ('client_prompted', 'human_tapped'))
);

CREATE TABLE IF NOT EXISTS orders (
    id            text PRIMARY KEY,
    user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    quote_id      text NOT NULL UNIQUE REFERENCES quotes (id),
    restaurant_id text NOT NULL REFERENCES restaurants (id),
    token_id      uuid REFERENCES tokens (id) ON DELETE SET NULL,
    snapshot      jsonb NOT NULL,
    receipt       jsonb NOT NULL,
    total         integer NOT NULL,
    placed_at     timestamptz NOT NULL DEFAULT now(),
    cancelled_at  timestamptz
);
CREATE INDEX IF NOT EXISTS orders_user ON orders (user_id, placed_at DESC);
CREATE INDEX IF NOT EXISTS orders_token ON orders (token_id, placed_at); -- the daily limit

-- Online payments with the test bank. An order can have several attempts, one open and one paid.
CREATE TABLE IF NOT EXISTS payments (
    id         text PRIMARY KEY,
    order_id   text NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    amount     integer NOT NULL CHECK (amount > 0),
    status     text NOT NULL DEFAULT 'created'
               CHECK (status IN ('created', 'paid', 'failed', 'refunded')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_order ON payments (order_id);
CREATE UNIQUE INDEX IF NOT EXISTS payments_one_open ON payments (order_id) WHERE status = 'created';
CREATE UNIQUE INDEX IF NOT EXISTS payments_one_paid ON payments (order_id) WHERE status = 'paid';

-- Append only. Searches older than 90 days are cleared when the app starts.
CREATE TABLE IF NOT EXISTS events (
    id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at      timestamptz NOT NULL DEFAULT now(),
    user_id uuid,
    source  text NOT NULL,
    kind    text NOT NULL,
    data    jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS events_kind ON events (kind, at);

CREATE TABLE IF NOT EXISTS oauth_clients (
    client_id text PRIMARY KEY,
    data      jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_grants (
    hash       text PRIMARY KEY, -- of a pending request, a code or a refresh token
    kind       text NOT NULL CHECK (kind IN ('request', 'code', 'refresh')),
    client_id  text NOT NULL REFERENCES oauth_clients (client_id) ON DELETE CASCADE,
    user_id    uuid REFERENCES users (id) ON DELETE CASCADE,
    token_id   uuid REFERENCES tokens (id) ON DELETE CASCADE,
    data       jsonb NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS oauth_grants_token ON oauth_grants (token_id);

-- One Genie conversation per user.
CREATE TABLE IF NOT EXISTS chats (
    user_id  uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    messages jsonb NOT NULL DEFAULT '[]',
    pending  text -- the confirmation id waiting for a yes
);
