from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .api import router
from .db import Rule

app = FastAPI(title="Twiggy Commerce API")
app.include_router(router)


@app.exception_handler(Rule)
def refuse(request: Request, rule: Rule):
    code = {"NOT_FOUND": 404, "BAD_LOGIN": 401, "NOT_ALLOWED": 403}.get(rule.code, 409)
    return JSONResponse({"code": rule.code, "message": rule.message, **rule.data}, code)


@app.get("/health")
def health():
    # No database call here, so keep-alive pings don't stop Neon from sleeping.
    return {"status": "ok"}


# The built web app is served by the same service. Keep this last: it matches everything.
web = Path(__file__).parent.parent / "web" / "dist"
if web.is_dir():
    app.mount("/assets", StaticFiles(directory=web / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def page(path: str):
        if path.split("/")[0] in ("api", "mcp", "mcp-oauth", "oauth", ".well-known"):
            return JSONResponse({"code": "NOT_FOUND", "message": "No such address."}, 404)
        return FileResponse(web / "index.html")
