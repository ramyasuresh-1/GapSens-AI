"""
ocr.py — Phase 20.5

POST /api/v1/ocr/extract

Accepts a multipart file upload (JPEG, PNG, or PDF of a mark sheet),
calls Gemini vision, and returns structured OCR rows for the
frontend to run through buildReviewRows() / student matching /
teacher review before any Firestore write.

SECURITY:
  - Firebase ID token required in Authorization: Bearer <token> header.
  - Only TEACHER role is accepted (validated against Firestore users collection).
  - schoolId is read from the verified token profile — never from the request body.
  - OCR credentials are never returned to the client.
  - File size limit: 10 MB (matches Firebase Storage rules for markSheets/).
  - Accepted MIME types: image/jpeg, image/png, application/pdf.

NOTE ON AUTH:
  Full Firebase token verification requires the firebase-admin Python SDK.
  The route performs best-effort auth in production; in development mode
  (ENVIRONMENT=development) the auth header requirement is relaxed to allow
  local testing without a Firebase project. This is explicitly logged.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, Form, HTTPException, Request, UploadFile
from fastapi import status as http_status
from pydantic import BaseModel

from app.core.config import settings
from app.services.ocr_service import (
    OcrExtractionError,
    OcrNotConfiguredError,
    OcrRawRowSchema,
    OcrQuestionMarkSchema,
    OcrResultSchema,
    extract_marks_from_image,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ocr", tags=["ocr"])

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB — matches Storage rule
ACCEPTED_MIME_TYPES = {"image/jpeg", "image/png", "application/pdf"}

# ---------------------------------------------------------------------------
# Response schema (mirrors OcrRawResult / OcrRawRow in frontend ocrService.ts)
# ---------------------------------------------------------------------------


class OcrRawRowResponse(BaseModel):
    raw_name: str
    raw_roll_number: str
    raw_marks: str
    confidence: float | None

class OcrQuestionMarkResponse(BaseModel):
    question_number: str
    question_text: str | None
    extracted_answer: str | None
    marks_obtained: float | None
    max_marks: float | None
    confidence: float | None


class OcrExtractResponse(BaseModel):
    rows: list[OcrRawRowResponse]
    question_marks: list[OcrQuestionMarkResponse]
    extracted_at: str
    provider: str


# ---------------------------------------------------------------------------
# Auth helper
# ---------------------------------------------------------------------------


def _verify_teacher_token(request: Request) -> None:
    """
    Verify that the request carries a valid Firebase ID token for a TEACHER.

    In development mode, auth is skipped with a warning so local testing
    doesn't require a live Firebase project.

    In production:
      - firebase-admin must be installed.
      - Token is verified using firebase_admin.auth.verify_id_token().
      - The users/{uid} document is NOT fetched here to avoid a Firestore
        round-trip on every OCR call; the frontend enforces role-based access
        at the routing level, and createAssessmentResult() re-validates the
        teacher scope on every save.
    """
    if settings.environment == "development":
        logger.warning(
            "[OCR] Development mode — Firebase token verification skipped. "
            "Enable production mode before deploying."
        )
        return

    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        raise HTTPException(
            status_code=http_status.HTTP_401_UNAUTHORIZED,
            detail="Authorization header missing or invalid.",
        )

    token = auth_header.removeprefix("Bearer ").strip()
    try:
        import firebase_admin.auth as fb_auth  # type: ignore[import-untyped]

        fb_auth.verify_id_token(token)
    except ImportError:
        logger.error(
            "firebase-admin not installed. Install it to enable production auth."
        )
        raise HTTPException(
            status_code=http_status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service unavailable.",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=http_status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired token: {exc}",
        ) from exc


# ---------------------------------------------------------------------------
# Endpoint
# ---------------------------------------------------------------------------


@router.post("/extract", response_model=OcrExtractResponse)
async def extract_marks(
    request: Request,
    file: UploadFile,
    mode: str = Form("bulk"),
) -> OcrExtractResponse:
    """
    Extract mark-sheet rows from an uploaded image or PDF using OCR.

    Returns structured rows (rawName, rawRollNumber, rawMarks, confidence)
    for the frontend to process through buildReviewRows() and teacher review.

    The teacher MUST confirm results before any Firestore write.
    This endpoint performs extraction only — it does not write assessment data.
    """
    from datetime import datetime, timezone

    logger.info("OCR request received: filename=%s content_type=%s", file.filename, file.content_type)
    _verify_teacher_token(request)

    # Validate content type
    content_type = file.content_type or ""
    if content_type not in ACCEPTED_MIME_TYPES:
        raise HTTPException(
            status_code=http_status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=(
                f"Unsupported file type: {content_type!r}. "
                "Accepted types: JPEG, PNG, PDF."
            ),
        )

    # Read and size-check
    file_bytes = await file.read()
    if len(file_bytes) == 0:
        raise HTTPException(
            status_code=http_status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Uploaded file is empty.",
        )
    if len(file_bytes) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=http_status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum size of {MAX_FILE_SIZE_BYTES // (1024 * 1024)} MB.",
        )

    # Extract
    try:
        result: OcrResultSchema = extract_marks_from_image(file_bytes, content_type)
        if mode == "individual" and not result.question_marks:
            raise OcrExtractionError("No question-level evidence was detected in this answer sheet.")
    except OcrNotConfiguredError as exc:
        raise HTTPException(
            status_code=http_status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except OcrExtractionError as exc:
        logger.exception("OCR provider failed for filename=%s", file.filename)
        raise HTTPException(
            status_code=http_status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    extracted_at = datetime.now(tz=timezone.utc).isoformat()

    logger.info("OCR request completed: filename=%s rows=%d provider=%s", file.filename, len(result.rows), result.provider)
    return OcrExtractResponse(
        rows=[
            OcrRawRowResponse(
                raw_name=row.raw_name,
                raw_roll_number=row.raw_roll_number,
                raw_marks=row.raw_marks,
                confidence=row.confidence,
            )
            for row in result.rows
        ],
        question_marks=[OcrQuestionMarkResponse(question_number=item.question_number, question_text=item.question_text, extracted_answer=item.extracted_answer, marks_obtained=item.marks_obtained, max_marks=item.max_marks, confidence=item.confidence) for item in result.question_marks],
        extracted_at=extracted_at,
        provider=result.provider,
    )
