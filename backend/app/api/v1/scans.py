from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status

from app.core.security import AuthenticatedUser, get_app_settings, get_current_user
from app.db.supabase_rest import SupabaseRestClient
from app.schemas.scan import ConfirmIngredientsRequest, ScanListResponse, ScanResponse
from app.services.image_utils import MAX_IMAGE_BYTES
from app.services.scan_service import ScanService
from app.services.vision import GroqVisionService

router = APIRouter(prefix="/scans", tags=["scans"])


def get_scan_service(request: Request) -> ScanService:
    """Resolve ScanService using app-configured or default store and Groq vision."""
    settings = get_app_settings(request)
    store = getattr(request.app.state, "supabase_store", None) or SupabaseRestClient(settings)
    vision = getattr(request.app.state, "vision_service", None) or GroqVisionService(settings)
    return ScanService(store=store, vision_service=vision)


CurrentUserDep = Annotated[AuthenticatedUser, Depends(get_current_user)]
ScanServiceDep = Annotated[ScanService, Depends(get_scan_service)]


@router.post(
    "",
    response_model=ScanResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload ingredient photo and detect ingredients",
)
async def upload_and_detect_scan(
    file: Annotated[UploadFile, File(...)],
    current_user: CurrentUserDep,
    service: ScanServiceDep,
) -> ScanResponse:
    """Validate, store, and analyze a kitchen ingredient photo using Groq Vision."""
    if file.size is not None and file.size > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image exceeds the 10 MB maximum file size limit.",
        )

    chunks: list[bytes] = []
    total = 0
    while chunk := await file.read(1024 * 1024):
        total += len(chunk)
        if total > MAX_IMAGE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Image exceeds the 10 MB maximum file size limit.",
            )
        chunks.append(chunk)

    return await service.create_scan(current_user, b"".join(chunks))


@router.post(
    "/manual",
    response_model=ScanResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Save manually entered ingredients without a photo",
)
async def create_manual_scan(
    payload: ConfirmIngredientsRequest,
    current_user: CurrentUserDep,
    service: ScanServiceDep,
) -> ScanResponse:
    """Create a confirmed ingredient scan record from manual user entry."""
    return await service.create_manual_scan(current_user, payload)


@router.get("", response_model=ScanListResponse, summary="List recent ingredient scans")
async def list_my_scans(
    current_user: CurrentUserDep,
    service: ScanServiceDep,
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
) -> ScanListResponse:
    """List recent ingredient scans owned by the authenticated user."""
    return await service.list_scans(current_user, limit=limit)


@router.get("/{scan_id}", response_model=ScanResponse, summary="Get an ingredient scan")
async def get_my_scan(
    scan_id: UUID,
    current_user: CurrentUserDep,
    service: ScanServiceDep,
) -> ScanResponse:
    """Return a single ingredient scan owned by the authenticated user."""
    return await service.get_scan(current_user, scan_id)


@router.patch(
    "/{scan_id}/ingredients",
    response_model=ScanResponse,
    summary="Confirm or edit detected ingredients",
)
async def confirm_scan_ingredients(
    scan_id: UUID,
    payload: ConfirmIngredientsRequest,
    current_user: CurrentUserDep,
    service: ScanServiceDep,
) -> ScanResponse:
    """Save user-edited ingredients and mark the scan as confirmed."""
    return await service.confirm_ingredients(current_user, scan_id, payload)
