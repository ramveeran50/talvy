"""Document upload and Sarvam Document AI parsing routes."""

from pathlib import Path
import re

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile

from app.core.config import settings
from app.schemas.documents import DocumentJobStatusResponse, DocumentParseResponse
from app.services.document_ai import DocumentAIError, DocumentAIService

router = APIRouter(tags=["documents"])

CONTENT_TYPES = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
}
_PDF_MAGIC = b"%PDF-"
_PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
_JPEG_MAGIC = b"\xff\xd8\xff"
_PDF_PAGE_RE = re.compile(rb"/Type\s*/Page(?![a-zA-Z])")
_PDF_PAGES_COUNT_RE = re.compile(rb"/Type\s*/Pages\b[^>]*?/Count\s+(\d+)", re.DOTALL)


def _count_pdf_pages(content: bytes) -> int:
    """Count PDF pages conservatively without external PDF dependencies."""
    if b"/Encrypt" in content:
        raise HTTPException(422, "Encrypted PDFs are not supported. Upload an unencrypted PDF.")
    leaf_pages = len(_PDF_PAGE_RE.findall(content))
    if leaf_pages > 0:
        return leaf_pages
    counts = [int(match) for match in _PDF_PAGES_COUNT_RE.findall(content)]
    if counts:
        return max(counts)
    raise HTTPException(422, "Could not verify PDF pages. Upload a valid PDF up to 5 pages.")


def _validate_magic_bytes(extension: str, content: bytes) -> None:
    if extension == ".pdf":
        if not content.startswith(_PDF_MAGIC):
            raise HTTPException(422, "Invalid PDF file. Upload a genuine PDF document.")
        return
    if extension == ".png":
        if not content.startswith(_PNG_MAGIC):
            raise HTTPException(422, "Invalid PNG file. Upload a genuine PNG image.")
        return
    if extension in {".jpg", ".jpeg"}:
        if not content.startswith(_JPEG_MAGIC):
            raise HTTPException(422, "Invalid JPEG file. Upload a genuine JPG or JPEG image.")


def get_document_ai_service(request: Request) -> DocumentAIService:
    http_client = getattr(request.app.state, "http_client", None)
    return DocumentAIService(
        settings.sarvam_api_key,
        settings.sarvam_doc_timeout_seconds,
        http_client=http_client,
    )


@router.post(
    "/documents",
    response_model=DocumentParseResponse,
    summary="Extract English text from a PDF or image with Sarvam Document AI",
    description="Upload a PDF, JPG, JPEG, or PNG up to 10 MB and 5 PDF pages. Files are kept in memory only.",
)
async def parse_document(
    file: UploadFile,
    service: DocumentAIService = Depends(get_document_ai_service),
) -> DocumentParseResponse:
    try:
        extension = Path(file.filename or "").suffix.lower()
        if extension not in CONTENT_TYPES:
            raise HTTPException(415, "Unsupported file type. Upload a PDF, JPG, JPEG, or PNG.")

        mime_type = (file.content_type or "").split(";", 1)[0].strip().lower()
        expected_mime = CONTENT_TYPES[extension]
        if mime_type not in {expected_mime, "application/octet-stream"}:
            raise HTTPException(415, "Upload a valid PDF, JPG, JPEG, or PNG content type.")

        max_bytes = settings.sarvam_doc_max_bytes
        content = await file.read(max_bytes + 1)
        if not content:
            raise HTTPException(400, "The uploaded document is empty.")
        if len(content) > max_bytes:
            raise HTTPException(413, "The document is too large. Maximum size is 10 MB.")

        _validate_magic_bytes(extension, content)
        if extension == ".pdf":
            page_count = _count_pdf_pages(content)
            if page_count > settings.sarvam_doc_max_pages:
                raise HTTPException(
                    422,
                    f"PDF has {page_count} pages. Maximum supported is {settings.sarvam_doc_max_pages} pages.",
                )

        try:
            return await service.parse_document(content, extension, expected_mime)
        except DocumentAIError as error:
            raise HTTPException(error.status_code, error.detail) from None
    finally:
        await file.close()


@router.get(
    "/documents/{job_id}",
    response_model=DocumentJobStatusResponse,
    summary="Check Sarvam Document AI job status and retrieve extracted text when complete",
)
async def get_document_job(
    job_id: str,
    service: DocumentAIService = Depends(get_document_ai_service),
) -> DocumentJobStatusResponse:
    try:
        return await service.get_job_status(job_id)
    except DocumentAIError as error:
        raise HTTPException(error.status_code, error.detail) from None
