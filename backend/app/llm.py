"""Client fuer das OpenAI-kompatible LLM-Backend (Chat, Embeddings, Reranking)."""
from __future__ import annotations

import httpx

from .config import settings


def _headers() -> dict:
    return {
        "Authorization": f"Bearer {settings.llm_api_key}",
        "Content-Type": "application/json",
    }


async def chat(
    messages: list[dict],
    model: str | None = None,
    max_tokens: int = 1024,
    temperature: float = 0.3,
    enable_thinking: bool = False,
) -> dict:
    """Ruft eine Chat-Completion ab.

    Gibt ein dict mit content, reasoning (optional) und usage zurueck.
    qwen3.6 ist ein Reasoning-Modell; standardmaessig schalten wir das Denken ab
    (enable_thinking=False), damit zuverlaessig eine Antwort statt nur Reasoning kommt.
    """
    payload = {
        "model": model or settings.llm_model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
        "chat_template_kwargs": {"enable_thinking": enable_thinking},
    }
    async with httpx.AsyncClient(timeout=settings.request_timeout) as client:
        resp = await client.post(
            f"{settings.llm_base_url}/chat/completions",
            headers=_headers(),
            json=payload,
        )
        resp.raise_for_status()
        data = resp.json()

    choice = data["choices"][0]["message"]
    reasoning = choice.get("reasoning_content")
    if not reasoning:
        psf = choice.get("provider_specific_fields") or {}
        reasoning = psf.get("reasoning_content") or psf.get("reasoning")
    return {
        "content": choice.get("content") or "",
        "reasoning": reasoning,
        "usage": data.get("usage", {}),
        "model": data.get("model"),
    }


async def embed(texts: list[str], model: str | None = None) -> list[list[float]]:
    """Erzeugt Embeddings fuer eine Liste von Texten."""
    payload = {"model": model or settings.embed_model, "input": texts}
    async with httpx.AsyncClient(timeout=settings.request_timeout) as client:
        resp = await client.post(
            f"{settings.llm_base_url}/embeddings",
            headers=_headers(),
            json=payload,
        )
        resp.raise_for_status()
        data = resp.json()
    # Reihenfolge nach index sicherstellen
    items = sorted(data["data"], key=lambda d: d["index"])
    return [item["embedding"] for item in items]


async def rerank(query: str, documents: list[str], model: str | None = None) -> list[dict]:
    """Reranking ueber den bge-reranker. Gibt Liste {index, score} zurueck.

    Faellt bei Fehlern auf die urspruengliche Reihenfolge zurueck (Score=None).
    """
    payload = {
        "model": model or settings.rerank_model,
        "query": query,
        "documents": documents,
    }
    try:
        async with httpx.AsyncClient(timeout=settings.request_timeout) as client:
            resp = await client.post(
                f"{settings.llm_base_url}/rerank",
                headers=_headers(),
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
        results = data.get("results", [])
        out = [
            {"index": r["index"], "score": r.get("relevance_score", r.get("score"))}
            for r in results
        ]
        out.sort(key=lambda r: (r["score"] is not None, r["score"]), reverse=True)
        return out
    except Exception:
        return [{"index": i, "score": None} for i in range(len(documents))]
