"""Dokument-Extraktion: PDF ueber den docling-Sidecar, Text direkt.

Liefert sauberen Text/Markdown plus Angaben darueber, welche Methode genutzt
wurde (fuer die Sichtbarkeit in Teil 2). Faellt bei docling-Fehlern auf pypdf
zurueck, damit die Demo robust bleibt.
"""
from __future__ import annotations

import io

import httpx

from .config import settings

# Reihenfolge der zu versuchenden docling-serve Endpunkte (Versions-tolerant)
_DOCLING_ENDPOINTS = ["/v1/convert/file", "/v1alpha/convert/file"]


async def _docling_convert(filename: str, content: bytes) -> str | None:
    files = {"files": (filename, content, "application/pdf")}
    data = {"to_formats": "md", "do_ocr": "false"}
    async with httpx.AsyncClient(timeout=settings.request_timeout) as client:
        for ep in _DOCLING_ENDPOINTS:
            try:
                resp = await client.post(
                    f"{settings.docling_url}{ep}", files=files, data=data
                )
                if resp.status_code >= 400:
                    continue
                payload = resp.json()
                doc = payload.get("document") or payload
                md = (
                    doc.get("md_content")
                    or doc.get("text_content")
                    or doc.get("markdown")
                )
                if md:
                    return md
            except Exception:
                continue
    return None


def _pypdf_extract(content: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(content))
    parts = []
    for page in reader.pages:
        parts.append(page.extract_text() or "")
    return "\n\n".join(parts)


async def extract_document(filename: str, content: bytes) -> dict:
    """Extrahiert Text aus einer hochgeladenen Datei.

    Rueckgabe: {text, method, content_type}
    """
    lower = filename.lower()

    if lower.endswith((".txt", ".md", ".markdown")):
        try:
            text = content.decode("utf-8")
        except UnicodeDecodeError:
            text = content.decode("latin-1", errors="replace")
        return {"text": text, "method": "Direkt (Textdatei)", "content_type": "text"}

    if lower.endswith(".pdf"):
        md = await _docling_convert(filename, content)
        if md and md.strip():
            return {"text": md, "method": "docling (PDF → Markdown)", "content_type": "pdf"}
        # Fallback
        try:
            text = _pypdf_extract(content)
            if text.strip():
                return {
                    "text": text,
                    "method": "pypdf (Fallback, docling nicht erreichbar)",
                    "content_type": "pdf",
                }
        except Exception:
            pass
        raise ValueError("PDF konnte nicht extrahiert werden.")

    # Unbekannt: als Text versuchen
    try:
        text = content.decode("utf-8")
        return {"text": text, "method": "Direkt (als Text interpretiert)", "content_type": "text"}
    except UnicodeDecodeError:
        raise ValueError(f"Dateityp wird nicht unterstuetzt: {filename}")
