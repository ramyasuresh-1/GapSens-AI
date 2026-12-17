from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.ocr_service import (
    OcrExtractionError,
    OcrNotConfiguredError,
    OcrRawRowSchema,
    OcrQuestionMarkSchema,
    OcrResultSchema,
    _response_json,
    extract_marks_from_image,
)

client = TestClient(app)


def test_route_rejects_unsupported_type() -> None:
    response = client.post("/api/v1/ocr/extract", files={"file": ("sheet.gif", b"GIF", "image/gif")})
    assert response.status_code == 415


def test_route_rejects_oversized_file() -> None:
    response = client.post("/api/v1/ocr/extract", files={"file": ("sheet.jpg", b"x" * (11 * 1024 * 1024), "image/jpeg")})
    assert response.status_code == 413


def test_route_returns_structured_rows() -> None:
    result = OcrResultSchema([OcrRawRowSchema("Ramya", "XII2608", "82", 0.96)])
    with patch("app.api.routes.ocr.extract_marks_from_image", return_value=result):
        response = client.post("/api/v1/ocr/extract", files={"file": ("sheet.jpg", b"image", "image/jpeg")})
    assert response.status_code == 200
    assert response.json()["rows"] == [{"raw_name": "Ramya", "raw_roll_number": "XII2608", "raw_marks": "82", "confidence": 0.96}]
    assert response.json()["provider"] == "gemini-vision"


def test_route_returns_question_level_evidence() -> None:
    result = OcrResultSchema(
        [OcrRawRowSchema("Ramya", "XII2608", "8", 0.96)],
        [OcrQuestionMarkSchema("1", "Calculate 3/4 + 5/8", "7/8", 0, 2, 0.82)],
    )
    with patch("app.api.routes.ocr.extract_marks_from_image", return_value=result):
        response = client.post("/api/v1/ocr/extract", files={"file": ("sheet.jpg", b"image", "image/jpeg")})
    assert response.status_code == 200
    assert response.json()["question_marks"] == [{
        "question_number": "1",
        "question_text": "Calculate 3/4 + 5/8",
        "extracted_answer": "7/8",
        "marks_obtained": 0.0,
        "max_marks": 2.0,
        "confidence": 0.82,
    }]


def test_route_maps_provider_failure_to_502() -> None:
    with patch("app.api.routes.ocr.extract_marks_from_image", side_effect=OcrExtractionError("provider failed")):
        response = client.post("/api/v1/ocr/extract", files={"file": ("sheet.jpg", b"image", "image/jpeg")})
    assert response.status_code == 502


def test_unconfigured_provider_is_honest() -> None:
    with patch("app.services.ocr_service.settings") as configured:
        configured.ocr_configured = False
        with pytest.raises(OcrNotConfiguredError, match="GEMINI_API_KEY"):
            extract_marks_from_image(b"image", "image/jpeg")


def test_invalid_structured_json_is_rejected() -> None:
    with pytest.raises(OcrExtractionError, match="invalid structured"):
        _response_json({"candidates": [{"content": {"parts": [{"text": "not json"}]}}]})


def test_gemini_request_uses_server_key_and_strict_schema() -> None:
    provider_response = {"candidates": [{"content": {"parts": [{"text": '{"rows":[{"registrationNumber":"XII2608","studentName":"Ramya","mark":82,"confidence":0.96,"issues":[]}]}' }]}}]}
    response = MagicMock()
    response.json.return_value = provider_response
    with patch("app.services.ocr_service.settings") as configured, patch("app.services.ocr_service.httpx.post", return_value=response) as post:
        configured.ocr_configured = True
        configured.gemini_api_key = "server-secret"
        configured.gemini_ocr_model = "gemini-test"
        result = extract_marks_from_image(b"image", "image/jpeg")
    assert result.rows[0].raw_roll_number == "XII2608"
    assert result.rows[0].raw_marks == "82"
    assert post.call_args.kwargs["params"] == {"key": "server-secret"}
    payload = post.call_args.kwargs["json"]
    assert payload["generationConfig"]["responseMimeType"] == "application/json"
    assert payload["contents"][0]["parts"][1]["inline_data"]["mime_type"] == "image/jpeg"


def test_missing_mark_is_preserved_as_empty_raw_mark() -> None:
    provider_response = {"candidates": [{"content": {"parts": [{"text": '{"rows":[{"registrationNumber":"XII2610","studentName":"Kavya","mark":null,"confidence":0.4,"issues":["mark_unclear"]}]}' }]}}]}
    response = MagicMock()
    response.json.return_value = provider_response
    with patch("app.services.ocr_service.settings") as configured, patch("app.services.ocr_service.httpx.post", return_value=response):
        configured.ocr_configured = True
        configured.gemini_api_key = "key"
        configured.gemini_ocr_model = "gemini-test"
        result = extract_marks_from_image(b"%PDF", "application/pdf")
    assert result.rows[0].raw_marks == ""
