from fastapi import APIRouter

from app.api.routes.health import router as health_router
from app.api.routes.ocr import router as ocr_router
from app.api.routes.learning_materials import router as learning_materials_router

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(ocr_router)
api_router.include_router(learning_materials_router)
