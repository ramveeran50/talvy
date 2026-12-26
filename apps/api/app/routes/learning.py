from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.core.config import settings
from app.schemas.learning import SpeechRequest, TranslationRequest, TranslationResponse
from app.services.learning import LearningError, LearningService

router = APIRouter(tags=["learning"])


def get_learning_service(request: Request) -> LearningService:
    http_client = getattr(request.app.state, "http_client", None)
    return LearningService(settings.sarvam_api_key, settings.sarvam_learning_timeout_seconds, http_client=http_client)


@router.post("/speech", response_class=Response, responses={200: {"content": {"audio/wav": {}}}},
             summary="Listen to corrected English with Bulbul")
async def speak(request: SpeechRequest, service: LearningService = Depends(get_learning_service)) -> Response:
    try:
        audio = await service.speak(request.text)
        return Response(content=audio, media_type="audio/wav", headers={"Cache-Control": "no-store"})
    except LearningError as error:
        raise HTTPException(error.status_code, error.detail) from None


@router.post("/translations", response_model=TranslationResponse,
             summary="Understand an English sentence in your language with Mayura")
async def translate(request: TranslationRequest, response: Response,
                    service: LearningService = Depends(get_learning_service)) -> TranslationResponse:
    response.headers["Cache-Control"] = "no-store"
    try:
        return await service.translate(request)
    except LearningError as error:
        raise HTTPException(error.status_code, error.detail) from None
