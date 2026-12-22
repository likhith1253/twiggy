from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

app = FastAPI(title="Twiggy Commerce API")


@app.get("/health")
def health():
    # No database call here, so keep-alive pings don't stop Neon from sleeping.
    return {"status": "ok"}


# The built web app is served by the same service. Keep this last: "/" matches everything.
web = Path(__file__).parent.parent / "web" / "dist"
if web.is_dir():
    app.mount("/", StaticFiles(directory=web, html=True), name="web")
