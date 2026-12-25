from pydantic import BaseModel, ConfigDict, StrictStr


class TranscriptionResponse(BaseModel):
    """Only the provider fields TALVY deliberately exposes."""

    model_config = ConfigDict(extra="ignore")

    transcript: StrictStr
    language_code: StrictStr | None = None
    request_id: StrictStr | None = None
