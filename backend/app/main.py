"""FastAPI-App: API fuer den RAG-Showcase (4 Teile)."""
from __future__ import annotations

import math
import os

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from . import chunking, extract, llm, store, tokens
from .config import settings
from .samples import SAMPLE_DOCS

SAMPLE_PDF_DIR = os.path.join(os.path.dirname(__file__), "..", "sample_files")

app = FastAPI(title="RAG-Showcase API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def _startup() -> None:
    try:
        await store.ensure_collection()
    except Exception:
        # Qdrant evtl. noch nicht bereit – wird bei erster Nutzung erneut versucht.
        pass


# --------------------------------------------------------------------------- #
#  Allgemein / Konfiguration
# --------------------------------------------------------------------------- #
@app.get("/api/health")
async def health() -> dict:
    return {"status": "ok"}


@app.get("/api/config")
async def get_config() -> dict:
    qstats = await store.stats()
    return {
        "llm_model": settings.llm_model,
        "embed_model": settings.embed_model,
        "embed_model_alt": settings.embed_model_alt,
        "rerank_model": settings.rerank_model,
        "embed_dim": settings.embed_dim,
        "context_window": settings.context_window,
        "default_chunk_size": settings.default_chunk_size,
        "default_chunk_overlap": settings.default_chunk_overlap,
        "qdrant": qstats,
        "tutorial_url": "https://building-agents.dev/de/tutorials/rag",
    }


# --------------------------------------------------------------------------- #
#  Teil 1: Kontextfenster
# --------------------------------------------------------------------------- #
class CountReq(BaseModel):
    texts: list[str] = []


@app.post("/api/count-tokens")
async def count_tokens(req: CountReq) -> dict:
    per = [tokens.count_tokens(t) for t in req.texts]
    total = sum(per)
    return {
        "per_item": per,
        "total": total,
        "context_window": settings.context_window,
        "ratio": total / settings.context_window if settings.context_window else 0,
        "overflow": total > settings.context_window,
    }


@app.post("/api/extract")
async def extract_only(file: UploadFile = File(...)) -> dict:
    """Extrahiert Text aus einer Datei (ohne Speichern) – fuer Teil 1 (Kontext fuellen)."""
    content = await file.read()
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(413, "Datei zu gross (max. 20 MB).")
    try:
        extracted = await extract.extract_document(file.filename, content)
    except ValueError as e:
        raise HTTPException(400, str(e))
    text = extracted["text"]
    return {
        "filename": file.filename,
        "method": extracted["method"],
        "text": text,
        "token_count": tokens.count_tokens(text),
        "char_count": len(text),
    }


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatReq(BaseModel):
    messages: list[ChatMessage]
    max_tokens: int = 800


@app.post("/api/chat")
async def chat(req: ChatReq) -> dict:
    msgs = [m.model_dump() for m in req.messages]
    prompt_tokens = sum(tokens.count_tokens(m["content"]) for m in msgs)
    overflow = prompt_tokens > settings.context_window
    if overflow:
        return {
            "overflow": True,
            "prompt_tokens": prompt_tokens,
            "context_window": settings.context_window,
            "content": None,
            "message": (
                f"Der zusammengesetzte Kontext umfasst ~{prompt_tokens} Tokens und "
                f"sprengt das Kontextfenster von {settings.context_window} Tokens. "
                "Das Modell kann nicht alle Dokumente gleichzeitig lesen – genau hier setzt RAG an."
            ),
        }
    try:
        result = await llm.chat(msgs, max_tokens=req.max_tokens)
    except Exception as e:  # pragma: no cover
        raise HTTPException(502, f"LLM-Backend-Fehler: {e}")
    result["overflow"] = False
    result["prompt_tokens"] = prompt_tokens
    result["context_window"] = settings.context_window
    return result


# --------------------------------------------------------------------------- #
#  Teil 2: Dokument-Pipeline (Extraktion -> Chunking -> Embedding -> Qdrant)
# --------------------------------------------------------------------------- #
def _vector_preview(vec: list[float], n: int = 16) -> dict:
    head = vec[:n]
    norm = math.sqrt(sum(v * v for v in vec))
    return {
        "head": [round(v, 4) for v in head],
        "dim": len(vec),
        "norm": round(norm, 4),
        "min": round(min(vec), 4),
        "max": round(max(vec), 4),
    }


async def _embed_and_store(source: str, text: str, method: str, chunks: list[dict],
                           embed_model: str, extra: dict) -> dict:
    """Bettet vorab berechnete Chunks ein und speichert sie in Qdrant."""
    await store.ensure_collection()
    if not chunks:
        raise HTTPException(400, "Kein Textinhalt zum Verarbeiten gefunden.")

    vectors = await llm.embed([c["text"] for c in chunks], model=embed_model)

    points = []
    out_chunks = []
    for c, vec in zip(chunks, vectors):
        payload = {
            "text": c["text"],
            "source": source,
            "chunk_index": c["index"],
            "token_count": c["token_count"],
            "char_start": c["char_start"],
            "char_end": c["char_end"],
            "overlap_tokens": c["overlap_tokens"],
            "embed_model": embed_model,
        }
        points.append({"vector": vec, "payload": payload})
        out_chunks.append({**c, "vector_preview": _vector_preview(vec), "full_vector": vec})

    await store.upsert_chunks(points)
    qstats = await store.stats()

    return {
        "source": source,
        "method": method,
        "char_count": len(text),
        "token_count": tokens.count_tokens(text),
        "text_preview": text[:1200],
        "full_text": text,
        "embed_model": embed_model,
        "chunks": out_chunks,
        "qdrant": qstats,
        **extra,
    }


async def _ingest_text(source: str, text: str, method: str,
                       chunk_size: int, overlap: int, embed_model: str) -> dict:
    chunks = chunking.chunk_fixed(text, chunk_size, overlap)
    return await _embed_and_store(
        source, text, method, chunks, embed_model,
        {"chunk_size": chunk_size, "chunk_overlap": overlap},
    )


STRATEGY_META = [
    {"key": "fixed", "label": "Token-fix + Ueberlappung",
     "description": "Schneidet alle N Tokens — einfach, aber zerteilt Saetze mitten im Satz."},
    {"key": "recursive", "label": "Satz-/Absatz-basiert (rekursiv)",
     "description": "Packt ganze Saetze zusammen, bis die Zielgroesse passt — respektiert natuerliche Grenzen."},
    {"key": "structural", "label": "Struktur-/Markdown-basiert",
     "description": "Nutzt Ueberschriften als Grenzen (docling liefert Markdown). Ohne Struktur: Absatz-Fallback."},
    {"key": "semantic", "label": "Semantisch (Embedding-basiert)",
     "description": "Setzt Grenzen dort, wo der Inhalt thematisch springt (Embedding-Distanz zwischen Saetzen)."},
]


async def _resolve_source(doc_id: str | None, filename: str | None,
                          text: str | None) -> tuple[str, str, str]:
    """Liefert (source, text, method) fuer Beispiel-Doc, Beispiel-PDF oder Rohtext."""
    if doc_id:
        doc = next((d for d in SAMPLE_DOCS if d["id"] == doc_id), None)
        if not doc:
            raise HTTPException(404, "Beispiel-Dokument nicht gefunden.")
        return doc["title"], doc["text"], "Beispiel-Dokument (eingebaut)"
    if filename:
        safe = os.path.basename(filename)
        path = os.path.join(SAMPLE_PDF_DIR, safe)
        if not os.path.isfile(path):
            raise HTTPException(404, "Beispiel-PDF nicht gefunden.")
        with open(path, "rb") as f:
            content = f.read()
        extracted = await extract.extract_document(safe, content)
        return safe, extracted["text"], extracted["method"]
    if text and text.strip():
        return "Eigener Text", text, "Direkt eingegeben"
    raise HTTPException(400, "Keine Quelle angegeben (doc_id, filename oder text).")


def _chunk_stats(chunks: list[dict]) -> dict:
    if not chunks:
        return {"count": 0, "avg_tokens": 0, "min_tokens": 0, "max_tokens": 0}
    counts = [c["token_count"] for c in chunks]
    return {
        "count": len(chunks),
        "avg_tokens": round(sum(counts) / len(counts)),
        "min_tokens": min(counts),
        "max_tokens": max(counts),
    }


@app.post("/api/ingest")
async def ingest(
    file: UploadFile = File(...),
    chunk_size: int = settings.default_chunk_size,
    chunk_overlap: int = settings.default_chunk_overlap,
    embed_model: str = settings.embed_model,
) -> dict:
    content = await file.read()
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(413, "Datei zu gross (max. 20 MB).")
    try:
        extracted = await extract.extract_document(file.filename, content)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return await _ingest_text(
        file.filename, extracted["text"], extracted["method"],
        chunk_size, chunk_overlap, embed_model,
    )


class SampleReq(BaseModel):
    doc_id: str
    chunk_size: int = settings.default_chunk_size
    chunk_overlap: int = settings.default_chunk_overlap
    embed_model: str = settings.embed_model


@app.get("/api/samples")
async def list_samples() -> dict:
    return {
        "samples": [
            {"id": d["id"], "title": d["title"], "type": d["type"],
             "tokens": tokens.count_tokens(d["text"]), "chars": len(d["text"])}
            for d in SAMPLE_DOCS
        ]
    }


@app.post("/api/samples/ingest")
async def ingest_sample(req: SampleReq) -> dict:
    doc = next((d for d in SAMPLE_DOCS if d["id"] == req.doc_id), None)
    if not doc:
        raise HTTPException(404, "Beispiel-Dokument nicht gefunden.")
    return await _ingest_text(
        doc["title"], doc["text"], "Beispiel-Dokument (eingebaut)",
        req.chunk_size, req.chunk_overlap, req.embed_model,
    )


@app.get("/api/samples/pdf")
async def list_sample_pdfs() -> dict:
    """Listet die mitgelieferten Beispiel-PDFs (werden ueber docling extrahiert)."""
    pdfs = []
    if os.path.isdir(SAMPLE_PDF_DIR):
        for fn in sorted(os.listdir(SAMPLE_PDF_DIR)):
            if fn.lower().endswith(".pdf"):
                pdfs.append(fn)
    return {"pdfs": pdfs}


class SamplePdfReq(BaseModel):
    filename: str
    chunk_size: int = settings.default_chunk_size
    chunk_overlap: int = settings.default_chunk_overlap
    embed_model: str = settings.embed_model


@app.post("/api/samples/ingest-pdf")
async def ingest_sample_pdf(req: SamplePdfReq) -> dict:
    """Schickt ein mitgeliefertes Beispiel-PDF durch docling und in die Vektor-DB."""
    safe = os.path.basename(req.filename)
    path = os.path.join(SAMPLE_PDF_DIR, safe)
    if not os.path.isfile(path):
        raise HTTPException(404, "Beispiel-PDF nicht gefunden.")
    with open(path, "rb") as f:
        content = f.read()
    extracted = await extract.extract_document(safe, content)
    return await _ingest_text(
        safe, extracted["text"], extracted["method"],
        req.chunk_size, req.chunk_overlap, req.embed_model,
    )


class SampleTextReq(BaseModel):
    doc_id: str


@app.post("/api/samples/text")
async def sample_text(req: SampleTextReq) -> dict:
    doc = next((d for d in SAMPLE_DOCS if d["id"] == req.doc_id), None)
    if not doc:
        raise HTTPException(404, "Beispiel-Dokument nicht gefunden.")
    return {"id": doc["id"], "title": doc["title"], "text": doc["text"]}


# --------------------------------------------------------------------------- #
#  Teil 3 + 4: Retrieval (+ optional Reranking) und RAG-Chat
# --------------------------------------------------------------------------- #
class RetrieveReq(BaseModel):
    query: str
    top_k: int = 4
    rerank: bool = False
    embed_model: str = settings.embed_model
    candidate_k: int = 10  # wie viele Kandidaten vor dem Rerank gezogen werden
    source_filter: str | None = None  # nur in diesem Dokument suchen


async def _retrieve(req: RetrieveReq) -> dict:
    qstats = await store.stats()
    if not qstats.get("points"):
        raise HTTPException(400, "Die Wissensbasis ist leer. Bitte zuerst in Teil 2 ein Dokument hinzufuegen.")

    qvec = (await llm.embed([req.query], model=req.embed_model))[0]
    pull = max(req.top_k, req.candidate_k) if req.rerank else req.top_k
    hits = await store.search(qvec, top_k=pull, source=req.source_filter)

    reranked = False
    if req.rerank and hits:
        docs = [h["payload"]["text"] for h in hits]
        order = await llm.rerank(req.query, docs)
        if order and order[0]["score"] is not None:
            reranked = True
            new_hits = []
            for o in order:
                h = dict(hits[o["index"]])
                h["rerank_score"] = o["score"]
                h["vector_score"] = h["score"]
                new_hits.append(h)
            hits = new_hits

    hits = hits[: req.top_k]
    results = []
    for h in hits:
        p = h["payload"]
        results.append({
            "id": h["id"],
            "score": h.get("score"),
            "rerank_score": h.get("rerank_score"),
            "text": p["text"],
            "source": p.get("source"),
            "chunk_index": p.get("chunk_index"),
            "token_count": p.get("token_count"),
        })
    return {
        "query": req.query,
        "results": results,
        "reranked": reranked,
        "embed_model": req.embed_model,
        "query_vector_preview": _vector_preview(qvec),
    }


@app.post("/api/retrieve")
async def retrieve(req: RetrieveReq) -> dict:
    return await _retrieve(req)


class RagChatReq(BaseModel):
    query: str
    top_k: int = 4
    rerank: bool = False
    embed_model: str = settings.embed_model
    source_filter: str | None = None
    max_tokens: int = 800


@app.post("/api/rag-chat")
async def rag_chat(req: RagChatReq) -> dict:
    qstats = await store.stats()
    has_docs = bool(qstats.get("points"))

    retrieval = {"query": req.query, "results": [], "reranked": False,
                 "embed_model": req.embed_model}
    results = []
    if has_docs:
        retrieval = await _retrieve(RetrieveReq(
            query=req.query, top_k=req.top_k, rerank=req.rerank,
            embed_model=req.embed_model, source_filter=req.source_filter,
        ))
        results = retrieval["results"]

    if results:
        # Quellenbasierte Antwort
        context_blocks = []
        for i, r in enumerate(results, 1):
            context_blocks.append(f"[Quelle {i}: {r['source']} · Abschnitt {r['chunk_index']}]\n{r['text']}")
        context = "\n\n".join(context_blocks)
        system = (
            "Du bist ein praeziser Assistent. Beantworte die Frage AUSSCHLIESSLICH auf Basis "
            "der bereitgestellten Quellen. Wenn die Antwort nicht in den Quellen steht, sage das ehrlich. "
            "Verweise in deiner Antwort mit [Quelle N] auf die genutzten Abschnitte. Antworte auf Deutsch."
        )
        user = f"Quellen:\n{context}\n\nFrage: {req.query}"
        no_context = False
    else:
        # Keine Dokumente -> generische Antwort aus dem Allgemeinwissen des Modells
        context = ""
        system = (
            "Du bist ein hilfreicher Assistent. Es stehen aktuell KEINE Dokumente aus einer "
            "Wissensbasis zur Verfuegung. Beantworte die Frage so gut es mit deinem Allgemeinwissen "
            "geht und weise am Ende kurz darauf hin, dass keine eigenen Dokumente durchsucht wurden. "
            "Antworte auf Deutsch."
        )
        user = req.query
        no_context = True

    prompt_tokens = tokens.count_tokens(system) + tokens.count_tokens(user)

    try:
        answer = await llm.chat(
            [{"role": "system", "content": system}, {"role": "user", "content": user}],
            max_tokens=req.max_tokens,
        )
    except Exception as e:
        raise HTTPException(502, f"LLM-Backend-Fehler: {e}")

    return {
        "answer": answer["content"],
        "reasoning": answer.get("reasoning"),
        "usage": answer.get("usage"),
        "retrieval": retrieval,
        "context_used": context,
        "no_context": no_context,
        "prompt_tokens": prompt_tokens,
        "context_window": settings.context_window,
    }


class RewriteReq(BaseModel):
    query: str


@app.post("/api/rewrite-query")
async def rewrite_query(req: RewriteReq) -> dict:
    """Laesst das LLM die Suchanfrage suchfreundlicher umformulieren (Query Rewriting)."""
    system = (
        "Du hilfst bei einer Dokumentensuche. Formuliere die Nutzerfrage in EINE praezise, "
        "suchfreundliche Anfrage um: ergaenze relevante Schluesselbegriffe und loese Mehrdeutigkeiten auf. "
        "Gib NUR die umformulierte Anfrage zurueck, ohne Erklaerung, ohne Anfuehrungszeichen."
    )
    try:
        out = await llm.chat(
            [{"role": "system", "content": system}, {"role": "user", "content": req.query}],
            max_tokens=80, temperature=0.2,
        )
    except Exception as e:
        raise HTTPException(502, f"LLM-Backend-Fehler: {e}")
    rewritten = (out.get("content") or "").strip().strip('"').split("\n")[0]
    return {"original": req.query, "rewritten": rewritten or req.query}


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1e-9
    nb = math.sqrt(sum(y * y for y in b)) or 1e-9
    return dot / (na * nb)


class CompareEmbedReq(BaseModel):
    query: str
    candidate_k: int = 6


@app.post("/api/compare-embeddings")
async def compare_embeddings(req: CompareEmbedReq) -> dict:
    """Vergleicht ehrlich zwei Embedding-Modelle auf DENSELBEN Kandidaten-Chunks:
    Frage + Chunk-Texte werden mit beiden Modellen frisch eingebettet und neu gereiht."""
    qstats = await store.stats()
    if not qstats.get("points"):
        raise HTTPException(400, "Die Wissensbasis ist leer. Bitte zuerst in Teil 2 Dokumente hinzufuegen.")

    # Kandidaten-Set mit dem Standardmodell ziehen
    base_q = (await llm.embed([req.query], model=settings.embed_model))[0]
    hits = await store.search(base_q, top_k=req.candidate_k)
    cands = [{"text": h["payload"]["text"], "source": h["payload"].get("source"),
              "chunk_index": h["payload"].get("chunk_index")} for h in hits]
    if not cands:
        raise HTTPException(400, "Keine Kandidaten gefunden.")
    texts = [c["text"] for c in cands]

    models = [settings.embed_model, settings.embed_model_alt]
    result = {}
    for model in models:
        qv = (await llm.embed([req.query], model=model))[0]
        tvs = await llm.embed(texts, model=model)
        scored = []
        for c, tv in zip(cands, tvs):
            scored.append({**c, "score": round(_cosine(qv, tv), 4)})
        scored.sort(key=lambda x: x["score"], reverse=True)
        result[model] = scored
    return {"query": req.query, "candidate_k": len(cands), "models": models, "rankings": result}


# --------------------------------------------------------------------------- #
#  Teil 03: Chunking-Strategien im Vergleich
# --------------------------------------------------------------------------- #
class ChunkPreviewReq(BaseModel):
    doc_id: str | None = None
    filename: str | None = None
    text: str | None = None
    target_size: int = settings.default_chunk_size
    overlap: int = settings.default_chunk_overlap
    threshold: float = 0.5


@app.post("/api/chunk-preview")
async def chunk_preview(req: ChunkPreviewReq) -> dict:
    """Berechnet alle vier Strategien auf demselben Text — ohne zu speichern."""
    source, text, method = await _resolve_source(req.doc_id, req.filename, req.text)
    if not text.strip():
        raise HTTPException(400, "Kein Textinhalt gefunden.")

    # Eine Embedding-Runde ueber alle Saetze (nur fuer die semantische Strategie)
    sentences = chunking.split_sentences(text)
    sent_embeddings: list[list[float]] = []
    if sentences:
        try:
            sent_embeddings = await llm.embed([s["text"] for s in sentences])
        except Exception as e:
            raise HTTPException(502, f"Embedding-Backend-Fehler: {e}")

    params_by_key = {
        "fixed": {"chunk_size": req.target_size, "overlap": req.overlap},
        "recursive": {"target_size": req.target_size},
        "structural": {"max_size": req.target_size},
        "semantic": {"sentences": sentences, "embeddings": sent_embeddings,
                     "threshold": req.threshold, "max_size": req.target_size},
    }

    strategies = []
    for meta in STRATEGY_META:
        chunks = chunking.chunk(text, meta["key"], params_by_key[meta["key"]])
        strategies.append({**meta, "chunks": chunks, "stats": _chunk_stats(chunks)})

    return {
        "source": source,
        "method": method,
        "token_count": tokens.count_tokens(text),
        "strategies": strategies,
    }


class ChunkIngestReq(BaseModel):
    doc_id: str | None = None
    filename: str | None = None
    text: str | None = None
    strategy: str = "fixed"
    target_size: int = settings.default_chunk_size
    overlap: int = settings.default_chunk_overlap
    threshold: float = 0.5
    embed_model: str = settings.embed_model


@app.post("/api/chunk-ingest")
async def chunk_ingest(req: ChunkIngestReq) -> dict:
    """Uebernimmt eine gewaehlte Strategie real in die Vektor-DB."""
    source, text, method = await _resolve_source(req.doc_id, req.filename, req.text)
    if not text.strip():
        raise HTTPException(400, "Kein Textinhalt gefunden.")

    if req.strategy == "semantic":
        sentences = chunking.split_sentences(text)
        embeddings = await llm.embed([s["text"] for s in sentences]) if sentences else []
        params = {"sentences": sentences, "embeddings": embeddings,
                  "threshold": req.threshold, "max_size": req.target_size}
    else:
        params = {"chunk_size": req.target_size, "overlap": req.overlap,
                  "target_size": req.target_size, "max_size": req.target_size}

    try:
        chunks = chunking.chunk(text, req.strategy, params)
    except ValueError as e:
        raise HTTPException(400, str(e))

    return await _embed_and_store(
        source, text, method, chunks, req.embed_model,
        {"chunk_size": req.target_size, "chunk_overlap": req.overlap,
         "strategy": req.strategy},
    )


@app.get("/api/qdrant/stats")
async def qdrant_stats() -> dict:
    s = await store.stats()
    s["sources"] = await store.list_sources()
    return s


@app.get("/api/qdrant/points")
async def qdrant_points(limit: int = 400) -> dict:
    """Liefert die echten gespeicherten Punkte (gruppiert nach Quelle) fuer den Inspector."""
    raw = await store.list_points(limit)
    points = []
    for p in raw:
        vec = p["vector"] or []
        points.append({
            "id": p["id"],
            "payload": p["payload"],
            "vector_preview": _vector_preview(vec) if vec else None,
            "vector_head": [round(v, 5) for v in vec[:96]] if vec else [],
        })
    # nach Quelle und Chunk-Index sortieren
    points.sort(key=lambda x: (x["payload"].get("source") or "", x["payload"].get("chunk_index", 0)))
    stats = await store.stats()
    stats["sources"] = await store.list_sources()
    return {"points": points, "stats": stats, "collection": settings.qdrant_collection}


@app.post("/api/qdrant/reset")
async def qdrant_reset() -> dict:
    await store.reset()
    return {"status": "reset"}
