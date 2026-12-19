from fastapi import APIRouter

from app.api.v1.health import router as health_router
from app.api.v1.profile import router as profile_router
from app.api.v1.recipes import router as recipes_router
from app.api.v1.scans import router as scans_router

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(profile_router)
api_router.include_router(scans_router)
api_router.include_router(recipes_router)
