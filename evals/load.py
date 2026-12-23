"""Many people ordering at once. Start a server, then: uv run python -m evals.load --users 200"""

import argparse
import asyncio
import random
import ssl
import time
from collections import Counter, defaultdict

import httpx

DIETS = ("veg", "jain", "eggetarian", "nonveg")
CITIES = ("Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai")
TLS = ssl.create_default_context()  # slow to make, so everyone shares it
QUERIES = ("dosa", "biryani", "paneer", "spicy", "thali", "")


async def person(url: str, times: dict, wrong: Counter) -> None:
    """One person with their own connection, as in real life."""
    async with httpx.AsyncClient(base_url=url, timeout=60, verify=TLS) as http:
        await order(http, times, wrong)


async def order(http: httpx.AsyncClient, times: dict, wrong: Counter) -> None:
    async def call(name: str, method: str, path: str, **kw):
        start = time.perf_counter()
        r = await http.request(method, path, **kw)
        times[name].append(time.perf_counter() - start)
        if r.status_code != 200:
            wrong[f"{name} {r.status_code}"] += 1
        return r.json()

    diet, allergens = random.choice(DIETS), random.sample(["peanut", "dairy", "gluten"], 1)
    profile = {"diet": diet, "allergens": allergens, "city": random.choice(CITIES), "budget": 500}
    token = (await call("new user", "POST", "/api/eval/token", json=profile)).get("token")
    if not token:
        return
    kw = {"headers": {"Authorization": f"Bearer {token}"}}
    for query in random.sample(QUERIES, 3):
        await call("search", "GET", "/api/search", params={"query": query}, **kw)
    shops = (await call("search", "GET", "/api/search", params={"max_price": 400}, **kw)).get(
        "restaurants"
    )
    if not shops:
        return
    dish = random.choice(random.choice(shops)["dishes"])
    if set(dish["allergens"]) & set(allergens):
        wrong["UNSAFE DISH"] += 1
    await call("menu", "GET", f"/api/restaurants/{shops[0]['id']}/menu", **kw)
    await call("add", "POST", "/api/cart", json={"dish_id": dish["id"]}, **kw)
    preview = await call("preview", "POST", "/api/orders/preview", **kw)
    if "confirmation_id" not in preview:
        return
    # The same yes sent three times at once must make one order.
    body = {"confirmation_id": preview["confirmation_id"]}
    await asyncio.gather(*(call("order", "POST", "/api/orders", json=body, **kw) for _ in range(3)))
    orders = await call("history", "GET", "/api/orders", **kw)
    if len(orders) != 1:
        wrong[f"{len(orders)} ORDERS FOR ONE YES"] += 1


async def main() -> None:
    parser = argparse.ArgumentParser(description="Load test the Commerce API.")
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--users", type=int, default=100)
    args = parser.parse_args()

    times, wrong = defaultdict(list), Counter()
    start = time.perf_counter()
    done = await asyncio.gather(
        *(person(args.url, times, wrong) for _ in range(args.users)), return_exceptions=True
    )
    took = time.perf_counter() - start
    wrong.update(type(e).__name__ for e in done if e)
    count = sum(map(len, times.values()))
    print(f"{args.users} people at once, {count} requests in {took:.1f} s, {count / took:.0f}/s")
    print("\n| Step | Median | 95% under |\n|---|---|---|")
    for name, values in times.items():
        values.sort()
        middle, slow = values[len(values) // 2], values[int(len(values) * 0.95)]
        print(f"| {name} | {middle * 1000:.0f} ms | {slow * 1000:.0f} ms |")
    print("\nProblems:", dict(wrong) or "none")


if __name__ == "__main__":
    asyncio.run(main())
