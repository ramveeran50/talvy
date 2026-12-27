"""Validated schemas for Sarvam Document AI parsing."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class DocumentParseResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_id: str
    status: Literal["completed", "partially_completed"]
    page_count: int = Field(ge=1)
    extracted_text: str = Field(min_length=1)
    segments: list[str] = Field(min_length=1)


class DocumentJobStatusResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_id: str
    status: Literal["pending", "running", "completed", "partially_completed", "failed", "rejected"]
    page_count: int | None = None
    extracted_text: str | None = None
    segments: list[str] = Field(default_factory=list)
