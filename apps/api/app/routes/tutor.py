from fastapi import APIRouter, Depends, HTTPException, Request

from app.core.config import settings
from app.core.practice_input import PracticeInputError, input_error_detail
from app.schemas.tutor import TutorRequest, TutorResponse
from app.services.tutor import TutorError, TutorService

router = APIRouter(tags=["tutor"])


def get_tutor_service(request: Request) -> TutorService:
    http_client = getattr(request.app.state, "http_client", None)
    return TutorService(settings.sarvam_api_key, settings.sarvam_tutor_timeout_seconds, http_client=http_client)


@router.post("/tutor", response_model=TutorResponse, summary="Review one English text practice turn")
async def review_text(
    request: TutorRequest, service: TutorService = Depends(get_tutor_service)
) -> TutorResponse:
    try:
        return await service.review(request)
    except PracticeInputError as error:
        raise HTTPException(422, input_error_detail(error.code, error.language)) from None
    except TutorError as error:
        raise HTTPException(error.status_code, error.detail) from None
