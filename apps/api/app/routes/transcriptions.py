import io
from pathlib import Path
import wave

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile

from app.core.config import settings
from app.schemas.transcription import TranscriptionResponse
from app.services.saaras import SaarasError, SaarasService

router = APIRouter(tags=["transcriptions"])
MAX_AUDIO_BYTES = 10 * 1024 * 1024
MAX_AUDIO_SECONDS = 30
CONTENT_TYPES = {
    ".wav": "audio/wav",
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".webm": "audio/webm",
    ".ogg": "audio/ogg",
    ".flac": "audio/flac",
    ".aac": "audio/aac",
}


def get_saaras_service(request: Request) -> SaarasService:
    http_client = getattr(request.app.state, "http_client", None)
    return SaarasService(settings.sarvam_api_key, settings.sarvam_stt_timeout_seconds, http_client=http_client)


@router.post(
    "/transcriptions",
    response_model=TranscriptionResponse,
    summary="Transcribe a short audio recording with Saaras",
    description="Upload WAV, MP3, M4A, WebM, OGG, FLAC, or AAC, up to 10 MB and 30 seconds. No audio is permanently saved.",
)
async def transcribe_audio(
    file: UploadFile,
    service: SaarasService = Depends(get_saaras_service),
) -> TranscriptionResponse:
    try:
        extension = Path(file.filename or "").suffix.lower()
        if extension not in CONTENT_TYPES:
            raise HTTPException(415, "Unsupported file extension. Use WAV, MP3, M4A, WebM, OGG, FLAC, or AAC.")
        mime_type = (file.content_type or "").split(";", 1)[0].strip().lower()
        if not (mime_type.startswith("audio/") or mime_type in {
            "application/octet-stream", "video/webm", "video/mp4"
        }):
            raise HTTPException(415, "Upload an audio file with an audio content type.")

        audio = await file.read(MAX_AUDIO_BYTES + 1)
        if not audio:
            raise HTTPException(400, "The audio file is empty.")
        if len(audio) > MAX_AUDIO_BYTES:
            raise HTTPException(413, "The audio file is too large. Maximum size is 10 MB.")

        if extension == ".wav":
            try:
                with wave.open(io.BytesIO(audio), "rb") as recording:
                    frames = recording.getnframes()
                    duration = frames / recording.getframerate()
                    expected_size = frames * recording.getnchannels() * recording.getsampwidth()
                    if duration <= 0 or len(recording.readframes(frames)) != expected_size:
                        raise ValueError("Empty or truncated WAV")
            except (wave.Error, EOFError, ValueError, ZeroDivisionError):
                raise HTTPException(400, "Invalid WAV audio. Use a playable PCM WAV recording.") from None
            if duration > MAX_AUDIO_SECONDS:
                raise HTTPException(400, "Audio must be no longer than 30 seconds.")

        # For compressed formats, Sarvam validates codec integrity and duration.
        try:
            return await service.transcribe(audio, extension, CONTENT_TYPES[extension])
        except SaarasError as error:
            raise HTTPException(error.status_code, error.detail) from None
    finally:
        await file.close()
