from pathlib import Path

from fastapi.testclient import TestClient

from app.api.routes import learning_materials
from app.main import app


def test_upload_learning_material_pdf_returns_local_url_and_metadata(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(learning_materials, "UPLOAD_ROOT", tmp_path)
    response = TestClient(app).post(
        "/api/v1/learning-materials/upload",
        files={"file": ("ML guide.pdf", b"%PDF-1.7 test", "application/pdf")},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["file_name"] == "ML guide.pdf"
    assert body["mime_type"] == "application/pdf"
    assert body["file_size"] == len(b"%PDF-1.7 test")
    assert body["storage_path"].startswith("uploads/learning-materials/")
    assert (tmp_path / body["storage_path"].split("/")[-1]).exists()


def test_upload_learning_material_rejects_non_material_type() -> None:
    response = TestClient(app).post(
        "/api/v1/learning-materials/upload",
        files={"file": ("guide.exe", b"not allowed", "application/octet-stream")},
    )
    assert response.status_code == 415