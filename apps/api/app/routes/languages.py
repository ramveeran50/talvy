from fastapi import APIRouter

from app.core.languages import LANGUAGES
from app.schemas.language import LanguageResponse

router = APIRouter(tags=["languages"])


@router.get(
    "/languages",
    response_model=list[LanguageResponse],
    summary="List supported explanation languages",
    description=(
        "Returns TALVY's ten Indian explanation languages. Capabilities describe "
        "documented Sarvam provider support; they do not mean those features "
        "are implemented, enabled, or live-tested in TALVY. "
        "No credentials or external API requests are required."
    ),
)
async def list_languages() -> list[LanguageResponse]:
    return [language.public_metadata() for language in LANGUAGES.values()]
