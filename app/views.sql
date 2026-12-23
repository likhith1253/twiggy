-- Totals for the insights page. None of these return who did something.

CREATE OR REPLACE VIEW orders_by_evidence AS
SELECT receipt->>'evidence' AS evidence, count(*) AS orders, sum(total) AS total
FROM orders -- cancelled ones count too: they were approved the same way
GROUP BY 1;

CREATE OR REPLACE VIEW blocked_actions AS
SELECT data->>'code' AS code, count(*) AS times
FROM events
WHERE kind = 'refused'
GROUP BY 1;

-- People can type anything into search, so a term shows only after 3 different users tried it.
CREATE OR REPLACE VIEW unmet_demand AS
SELECT city, looking_for, count(*) AS searches
FROM (
    SELECT user_id, data->>'city' AS city,
           lower(coalesce(nullif(trim(data->>'cuisine'), ''), nullif(trim(data->>'query'), '')))
               AS looking_for
    FROM events
    WHERE kind = 'search' AND (data->>'found')::int = 0
) AS empty_searches
WHERE looking_for !~ '[./:@<>]' AND length(looking_for) <= 40
GROUP BY city, looking_for
HAVING count(DISTINCT user_id) >= 3;

CREATE OR REPLACE VIEW funnel AS
SELECT count(*) FILTER (WHERE kind = 'search') AS searches,
       count(*) FILTER (WHERE kind = 'previewed') AS previews,
       count(*) FILTER (WHERE kind = 'ordered') AS orders
FROM events
WHERE kind IN ('search', 'previewed', 'ordered');
