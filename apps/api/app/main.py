from contextlib import asynccontextmanager
import re
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.http import create_shared_client, request_id_var
from app.core.practice_input import InputCode, input_error_detail
from app.schemas.language import LanguageId
from app.routes.languages import router as languages_router
from app.routes.documents import router as documents_router
from app.routes.transcriptions import router as transcriptions_router
from app.routes.tutor import router as tutor_router
from app.routes.learning import router as learning_router

_SAFE_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


@asynccontextmanager
async def lifespan(app: FastAPI):
    client = create_shared_client()
    app.state.http_client = client
    try:
        yield
    finally:
        await client.aclose()


app = FastAPI(title="TALVY API", version="0.1.0", lifespan=lifespan)


@app.middleware("http")
async def attach_request_id(request: Request, call_next):
    incoming = request.headers.get("X-Request-ID", "")
    request_id = incoming if _SAFE_REQUEST_ID_RE.fullmatch(incoming) else uuid4().hex
    token = request_id_var.set(request_id)
    try:
        response = await call_next(request)
    finally:
        request_id_var.reset(token)
    response.headers["X-Request-ID"] = request_id
    return response


@app.exception_handler(RequestValidationError)
async def invalid_request(_request: Request, _error: RequestValidationError) -> JSONResponse:
    # FastAPI's default includes rejected input values and arbitrary field names.
    # Keep the documented 422 shape without echoing potentially sensitive data.
    if _request.url.path == "/api/tutor":
        for issue in _error.errors():
            if issue["loc"] == ("body", "text") and issue["type"] in {code.value for code in InputCode}:
                body = _error.body if isinstance(_error.body, dict) else {}
                try:
                    language = LanguageId(body.get("explanation_language"))
                except (ValueError, TypeError):
                    language = None
                return JSONResponse(status_code=422, content={"detail": input_error_detail(InputCode(issue["type"]), language)})
    detail = {
        "loc": ["body"], "msg": "Invalid request. Check your input and try again.",
        "type": "value_error",
    }
    if _request.url.path == "/api/tutor":
        detail["code"] = "invalid_request"
    return JSONResponse(status_code=422, content={"detail": [detail]})


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Request-ID"],
    expose_headers=["X-Request-ID"],
)

app.include_router(transcriptions_router, prefix="/api")
app.include_router(documents_router, prefix="/api")
app.include_router(languages_router, prefix="/api")
app.include_router(tutor_router, prefix="/api")
app.include_router(learning_router, prefix="/api")


@app.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    """Confirm that the backend process is running."""
    return {"status": "ok"}
