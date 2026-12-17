from __future__ import annotations

import re
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, UploadFile
from fastapi import status as http_status
from pydantic import BaseModel

from app.api.routes.ocr import MAX_FILE_SIZE_BYTES, _verify_teacher_token

router = APIRouter(prefix="/learning-materials", tags=["learning-materials"])
UPLOAD_ROOT = Path(__file__).resolve().parents[3] / "uploads" / "learning-materials"
ACCEPTED_MATERIAL_TYPES = {"application/pdf", "video/mp4", "text/plain", "image/png", "image/jpeg"}


class LearningMaterialUploadResponse(BaseModel):
    file_url: str
    file_name: str
    file_size: int
    mime_type: str
    storage_path: str


def _safe_filename(filename: str | None, mime_type: str) -> str:
    source = Path(filename or "learning-material")
    stem = source.stem
    suffix = ".pdf" if mime_type == "application/pdf" else source.suffix.lower()
    safe_stem = re.sub(r"[^A-Za-z0-9._-]+", "-", stem).strip(".-") or "learning-material"
    return f"{safe_stem}-{uuid4().hex}{suffix}"


@router.post("/upload", response_model=LearningMaterialUploadResponse)
async def upload_learning_material(request: Request, file: UploadFile) -> LearningMaterialUploadResponse:
    _verify_teacher_token(request)
    if file.content_type not in ACCEPTED_MATERIAL_TYPES:
        raise HTTPException(http_status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Unsupported learning-material file type.")
    content = await file.read(MAX_FILE_SIZE_BYTES + 1)
    if not content:
        raise HTTPException(http_status.HTTP_422_UNPROCESSABLE_ENTITY, "The uploaded PDF is empty.")
    if len(content) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(http_status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "The PDF exceeds the 10 MB limit.")
    UPLOAD_ROOT.mkdir(parents=True, exist_ok=True)
    filename = _safe_filename(file.filename, file.content_type)
    target = UPLOAD_ROOT / filename
    target.write_bytes(content)
    storage_path = f"uploads/learning-materials/{filename}"
    return LearningMaterialUploadResponse(
        file_url=str(request.base_url).rstrip("/") + f"/{storage_path}",
        file_name=file.filename or filename,
        file_size=len(content),
        mime_type=file.content_type,
        storage_path=storage_path,
    )


@router.delete("/upload")
async def delete_learning_material(request: Request, storage_path: str) -> dict[str, bool]:
    _verify_teacher_token(request)
    if not storage_path.startswith("uploads/learning-materials/") or ".." in Path(storage_path).parts:
        raise HTTPException(http_status.HTTP_400_BAD_REQUEST, "Invalid learning-material path.")
    target = Path(__file__).resolve().parents[3] / storage_path
    if target.exists():
        target.unlink()
    return {"deleted": True}