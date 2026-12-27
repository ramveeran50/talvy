from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    sarvam_api_key: SecretStr | None = Field(
        default=None, validation_alias="SARVAM_API_KEY"
    )
    sarvam_stt_timeout_seconds: float = Field(default=45, gt=0, le=120)
    sarvam_tutor_timeout_seconds: float = Field(default=45, gt=0, le=120)
    sarvam_learning_timeout_seconds: float = Field(default=45, gt=0, le=120)
    sarvam_doc_timeout_seconds: float = Field(default=60, gt=0, le=120)
    sarvam_doc_max_pages: int = Field(default=5, ge=1, le=20)
    sarvam_doc_max_bytes: int = Field(default=10 * 1024 * 1024, ge=1, le=10 * 1024 * 1024)

    cors_origins: list[str] = [
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    ]

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[2] / ".env",
        env_file_encoding="utf-8",
        env_prefix="TALVY_",
        extra="ignore",
    )


settings = Settings()
