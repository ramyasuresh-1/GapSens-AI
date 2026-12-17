from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.api.router import api_router
from app.core.config import settings
from app.core.cors import configure_cors
from app.core.logging import configure_logging

configure_logging()
app = FastAPI(title=settings.app_name, version="1.0.0")
configure_cors(app)
app.mount("/uploads", StaticFiles(directory=Path(__file__).resolve().parents[1] / "uploads"), name="uploads")
app.include_router(api_router, prefix=settings.api_v1_prefix)


@app.get("/", tags=["system"])
def root() -> dict[str, str]:
    return {"service": "gapsens-backend", "docs": "/docs"}
