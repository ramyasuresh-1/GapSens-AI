"""Server-side handwritten mark-sheet extraction using Gemini vision."""

from __future__ import annotations

import base64
import json
import logging
from dataclasses import dataclass

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)


@dataclass
class OcrRawRowSchema:
    raw_name: str
    raw_roll_number: str
    raw_marks: str
    confidence: float | None

@dataclass
class OcrQuestionMarkSchema:
    question_number: str
    question_text: str | None
    extracted_answer: str | None
    marks_obtained: float | None
    max_marks: float | None
    confidence: float | None


@dataclass
class OcrResultSchema:
    rows: list[OcrRawRowSchema]
    question_marks: list[OcrQuestionMarkSchema] | None = None

    def __post_init__(self) -> None:
        if self.question_marks is None:
            self.question_marks = []
    provider: str = "gemini-vision"


class OcrNotConfiguredError(Exception):
    """Raised when the server-side vision credential is unavailable."""


class OcrExtractionError(Exception):
    """Raised when the vision provider cannot return valid structured data."""


_INSTRUCTION = """You are extracting student marks from a teacher's handwritten mark sheet.
Identify every student row. For each row extract registrationNumber, studentName, and mark.
When the document is an individual answer sheet rather than a class mark sheet, also
extract each visibly numbered question's text, student's answer, awarded mark and maximum
mark as questionMarks.
Ignore notebook ruling, page lines, headers, totals, and unrelated text. Read handwritten
numbers carefully. Do not invent missing values. If a field cannot be read confidently,
return null. Marks must be numeric. Do not infer a student's mark from another row.
Return only the required structured JSON. Never infer a question's concept; concepts are
mapped by the application from teacher-configured assessment questions."""

_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "rows": {
            "type": "ARRAY",
            "items": {"type": "OBJECT", "properties": {
                "registrationNumber": {"type": "STRING", "nullable": True},
                "studentName": {"type": "STRING", "nullable": True},
                "mark": {"type": "NUMBER", "nullable": True},
                "confidence": {"type": "NUMBER", "nullable": True},
                "issues": {"type": "ARRAY", "items": {"type": "STRING"}},
            }, "required": ["registrationNumber", "studentName", "mark", "confidence", "issues"]},
        },
        "questionMarks": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
            "questionNumber": {"type": "STRING"}, "questionText": {"type": "STRING", "nullable": True}, "extractedAnswer": {"type": "STRING", "nullable": True}, "marksObtained": {"type": "NUMBER", "nullable": True},
            "maxMarks": {"type": "NUMBER", "nullable": True}, "confidence": {"type": "NUMBER", "nullable": True},
        }, "required": ["questionNumber", "questionText", "extractedAnswer", "marksObtained", "maxMarks", "confidence"]}},
    },
    "required": ["rows"],
}


def _response_json(response: dict) -> dict:
    try:
        text = response["candidates"][0]["content"]["parts"][0]["text"]
        value = json.loads(text)
    except (KeyError, IndexError, TypeError, json.JSONDecodeError) as exc:
        raise OcrExtractionError("Gemini returned invalid structured OCR JSON.") from exc
    if not isinstance(value, dict) or not isinstance(value.get("rows"), list):
        raise OcrExtractionError("Gemini returned invalid structured OCR JSON.")
    return value


def _row(value: object) -> OcrRawRowSchema:
    if not isinstance(value, dict):
        raise OcrExtractionError("Gemini returned an invalid OCR row.")
    name, roll, mark, confidence = (value.get(key) for key in ("studentName", "registrationNumber", "mark", "confidence"))
    if name is not None and not isinstance(name, str):
        raise OcrExtractionError("Gemini returned an invalid student name.")
    if roll is not None and not isinstance(roll, str):
        raise OcrExtractionError("Gemini returned an invalid registration number.")
    if mark is not None and (isinstance(mark, bool) or not isinstance(mark, (int, float))):
        raise OcrExtractionError("Gemini returned an invalid mark.")
    if confidence is not None and (isinstance(confidence, bool) or not isinstance(confidence, (int, float))):
        raise OcrExtractionError("Gemini returned an invalid confidence.")
    return OcrRawRowSchema(name or "", roll or "", "" if mark is None else str(mark), float(confidence) if confidence is not None else None)

def _question_mark(value: object) -> OcrQuestionMarkSchema:
    if not isinstance(value, dict) or not isinstance(value.get("questionNumber"), str):
        raise OcrExtractionError("Gemini returned an invalid OCR question mark.")
    question_text = value.get("questionText")
    if question_text is not None and not isinstance(question_text, str):
        raise OcrExtractionError("Gemini returned an invalid OCR question text.")
    extracted_answer = value.get("extractedAnswer")
    if extracted_answer is not None and not isinstance(extracted_answer, str):
        raise OcrExtractionError("Gemini returned an invalid OCR answer.")
    values = [value.get(key) for key in ("marksObtained", "maxMarks", "confidence")]
    if any(item is not None and (isinstance(item, bool) or not isinstance(item, (int, float))) for item in values):
        raise OcrExtractionError("Gemini returned an invalid OCR question mark.")
    return OcrQuestionMarkSchema(value["questionNumber"], question_text, extracted_answer, *[float(item) if item is not None else None for item in values])


def extract_marks_from_image(file_bytes: bytes, content_type: str) -> OcrResultSchema:
    """Send the complete image or PDF to Gemini and return validated raw rows."""
    if not settings.ocr_configured:
        raise OcrNotConfiguredError("OCR is unavailable. Configure GEMINI_API_KEY on the backend or use manual entry.")
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_ocr_model}:generateContent"
    payload = {"contents": [{"parts": [{"text": _INSTRUCTION}, {"inline_data": {"mime_type": content_type, "data": base64.b64encode(file_bytes).decode("ascii")}}]}], "generationConfig": {"responseMimeType": "application/json", "responseSchema": _SCHEMA}}
    try:
        response = httpx.post(endpoint, params={"key": settings.gemini_api_key}, json=payload, timeout=120.0)
        try:
            response.raise_for_status()
        except httpx.HTTPStatusError as exc:
            provider_detail = response.text[:500]
            logger.error("Gemini OCR request failed with HTTP %s: %s", response.status_code, provider_detail)
            raise OcrExtractionError(
                f"Gemini OCR request failed with HTTP {response.status_code}. "
                "Check the backend API key, enabled Gemini API, and configured model."
            ) from exc
        data = _response_json(response.json())
        return OcrResultSchema([_row(item) for item in data["rows"]], [_question_mark(item) for item in data.get("questionMarks", [])])
    except OcrExtractionError:
        raise
    except (httpx.HTTPError, ValueError, TypeError) as exc:
        raise OcrExtractionError("Unable to process this mark sheet. Please try again or use manual entry.") from exc
