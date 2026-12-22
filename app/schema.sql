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
