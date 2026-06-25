"""Qdrant-Anbindung: Collection verwalten, Chunks speichern und suchen."""
from __future__ import annotations

import uuid

from qdrant_client import AsyncQdrantClient
from qdrant_client.http import models as qm

from .config import settings

_client: AsyncQdrantClient | None = None


def client() -> AsyncQdrantClient:
    global _client
    if _client is None:
        _client = AsyncQdrantClient(url=settings.qdrant_url, timeout=30)
    return _client


async def ensure_collection() -> None:
    c = client()
    existing = await c.get_collections()
    names = {col.name for col in existing.collections}
    if settings.qdrant_collection not in names:
        await c.create_collection(
            collection_name=settings.qdrant_collection,
            vectors_config=qm.VectorParams(
                size=settings.embed_dim, distance=qm.Distance.COSINE
            ),
        )


async def upsert_chunks(points: list[dict]) -> None:
    """points: Liste von {id?, vector, payload}."""
    c = client()
    qpoints = [
        qm.PointStruct(
            id=p.get("id") or str(uuid.uuid4()),
            vector=p["vector"],
            payload=p["payload"],
        )
        for p in points
    ]
    await c.upsert(collection_name=settings.qdrant_collection, points=qpoints)


async def search(vector: list[float], top_k: int = 4, source: str | None = None) -> list[dict]:
    c = client()
    flt = None
    if source:
        flt = qm.Filter(must=[qm.FieldCondition(key="source", match=qm.MatchValue(value=source))])
    res = await c.query_points(
        collection_name=settings.qdrant_collection,
        query=vector,
        limit=top_k,
        with_payload=True,
        query_filter=flt,
    )
    out = []
    for pt in res.points:
        out.append({"id": str(pt.id), "score": pt.score, "payload": pt.payload})
    return out


async def stats() -> dict:
    c = client()
    try:
        info = await c.get_collection(settings.qdrant_collection)
        count = await c.count(settings.qdrant_collection)
        return {
            "exists": True,
            "points": count.count,
            "vector_size": settings.embed_dim,
            "distance": "Cosine",
        }
    except Exception:
        return {"exists": False, "points": 0}


async def list_sources() -> list[str]:
    """Liste der bereits gespeicherten Dokument-Quellen (eindeutig)."""
    c = client()
    sources: set[str] = set()
    next_page = None
    try:
        while True:
            points, next_page = await c.scroll(
                collection_name=settings.qdrant_collection,
                limit=256,
                offset=next_page,
                with_payload=True,
                with_vectors=False,
            )
            for p in points:
                src = (p.payload or {}).get("source")
                if src:
                    sources.add(src)
            if next_page is None:
                break
    except Exception:
        pass
    return sorted(sources)


async def list_points(limit: int = 400) -> list[dict]:
    """Liest echte gespeicherte Punkte (Payload + Vektor) aus Qdrant – fuer den Inspector."""
    c = client()
    out: list[dict] = []
    next_page = None
    try:
        while len(out) < limit:
            points, next_page = await c.scroll(
                collection_name=settings.qdrant_collection,
                limit=min(128, limit - len(out)),
                offset=next_page,
                with_payload=True,
                with_vectors=True,
            )
            for p in points:
                out.append({"id": str(p.id), "payload": p.payload or {}, "vector": p.vector})
            if next_page is None:
                break
    except Exception:
        pass
    return out


async def reset() -> None:
    c = client()
    try:
        await c.delete_collection(settings.qdrant_collection)
    except Exception:
        pass
    await ensure_collection()
