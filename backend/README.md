# GapSens AI Backend

FastAPI foundation for GapSens AI. It exposes `GET /api/v1/health` and contains no Phase 2 business features.

## Run

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload
```
