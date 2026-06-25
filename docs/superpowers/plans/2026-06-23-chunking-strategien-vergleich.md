# Chunking-Strategien-Vergleich Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Den RAG-Showcase um eine neue Station erweitern, die vier Chunking-Strategien (Token-fix, rekursiv, strukturell, semantisch) auf demselben Dokument vergleichbar macht und die gewählte Aufteilung real in Qdrant speichern kann.

**Architecture:** `chunking.py` wird modular ausgebaut — alle Strategien liefern dasselbe Chunk-Dict-Schema. Eine neue Vorschau-Route berechnet alle vier Aufteilungen ohne zu speichern (eine Embedding-Runde für die semantische Strategie). Eine Ingest-Route übernimmt eine gewählte Strategie real. Das Frontend zeigt vier untereinander aufklappbare Akkordeon-Panels.

**Tech Stack:** Python/FastAPI (Backend), React (Frontend, kein Build-Test-Harness), tiktoken (`cl100k_base`), pytest (neu, nur für `chunking.py`).

## Global Constraints

- Sprache durchgehend Deutsch (UI-Texte, Kommentare). Umlaute in Code-Kommentaren werden im Bestand als `ue/ae/oe` geschrieben (z.B. „Ueberlappung") — diesem Stil folgen.
- Tokenizer: `tiktoken cl100k_base` über `backend/app/tokens.py` (`count_tokens`, `encode`, `decode`). Keine anderen Tokenizer.
- Alle Chunk-Strategien liefern exakt dieses Dict-Schema:
  `{index, text, token_count, token_start, token_end, char_start, char_end, overlap_tokens}`.
  `token_start`/`token_end` sind nur bei `fixed` gesetzt, sonst `None`. `overlap_tokens` ist nur bei `fixed` > 0.
- `chunking.py` bleibt frei von async/LLM-Imports (nur `re`, `math`, `from . import tokens`). Embeddings werden in `main.py` orchestriert und als Parameter übergeben.
- Bestehende Routen (`/api/ingest`, `/api/samples/ingest`, `/api/samples/ingest-pdf`) müssen unverändert funktionieren (Default-Strategie `fixed`).
- Default-Werte aus `config.py`: `default_chunk_size=220`, `default_chunk_overlap=40`.
- Embedding-Client: `await llm.embed(texts: list[str], model: str | None = None) -> list[list[float]]`.

---

## File Structure

- `backend/app/chunking.py` — **Modify**: modularer Ausbau (neue Funktionen + Dispatch).
- `backend/requirements-dev.txt` — **Create**: pytest.
- `backend/tests/__init__.py` — **Create**: leer (Test-Package).
- `backend/tests/test_chunking.py` — **Create**: Unit-Tests für `chunking.py`.
- `backend/app/main.py` — **Modify**: `_embed_and_store` extrahieren, `_resolve_source`, `/api/chunk-preview`, `/api/chunk-ingest`.
- `frontend/src/api.js` — **Modify**: `chunkPreview`, `chunkIngest`.
- `frontend/src/components.jsx` — **Modify**: `ChunkCard` hierher (mit `showVector`-Flag).
- `frontend/src/tabs/IngestTab.jsx` — **Modify**: lokale `ChunkCard` entfernen, Import nutzen.
- `frontend/src/tabs/StrategiesTab.jsx` — **Create**: neue Vergleichs-Station.
- `frontend/src/App.jsx` — **Modify**: Tab-Registrierung + Umnummerierung.

---

### Task 1: pytest-Setup + `chunk_fixed` (Rename mit Alias)

**Files:**
- Create: `backend/requirements-dev.txt`
- Create: `backend/tests/__init__.py`
- Create: `backend/tests/test_chunking.py`
- Modify: `backend/app/chunking.py`

**Interfaces:**
- Produces: `chunk_fixed(text: str, chunk_size: int = 220, overlap: int = 40) -> list[dict]` (= bisherige `chunk_text`); `chunk_text` bleibt als Alias erhalten.

- [ ] **Step 1: Dev-Abhängigkeit anlegen**

Create `backend/requirements-dev.txt`:
```
pytest==8.3.4
```

Install: `cd backend && pip install -r requirements-dev.txt`

- [ ] **Step 2: Test-Package anlegen**

Create `backend/tests/__init__.py` (leer).

- [ ] **Step 3: Failing test für `chunk_fixed`-Alias schreiben**

Create `backend/tests/test_chunking.py`:
```python
"""Unit-Tests fuer die Chunking-Strategien (rein synchron, deterministisch)."""
from app import chunking

SCHEMA_KEYS = {
    "index", "text", "token_count", "token_start", "token_end",
    "char_start", "char_end", "overlap_tokens",
}


def test_chunk_fixed_is_alias_of_chunk_text():
    text = "Hallo Welt. " * 100
    assert chunking.chunk_fixed(text, 60, 10) == chunking.chunk_text(text, 60, 10)


def test_chunk_fixed_schema_complete():
    chunks = chunking.chunk_fixed("Ein kurzer Beispieltext zum Testen.", 20, 0)
    assert chunks
    for c in chunks:
        assert SCHEMA_KEYS.issubset(c.keys())
```

- [ ] **Step 4: Test ausführen (muss fehlschlagen)**

Run: `cd backend && python -m pytest tests/test_chunking.py -v`
Expected: FAIL — `AttributeError: module 'app.chunking' has no attribute 'chunk_fixed'`

- [ ] **Step 5: `chunk_text` zu `chunk_fixed` umbenennen, Alias setzen**

In `backend/app/chunking.py`: Den Funktionsnamen `def chunk_text(` zu `def chunk_fixed(` ändern (Body unverändert). Direkt nach der Funktion ergänzen:
```python


# Abwaertskompatibler Alias (bestehende Routen nutzen chunk_text weiter).
chunk_text = chunk_fixed
```

Außerdem den Modul-Docstring oben erweitern (erste Zeile ersetzen):
```python
"""Chunking-Strategien fuer den Showcase.

Vier Strategien (fixed, recursive, structural, semantic) liefern dasselbe
Chunk-Dict-Schema, damit das Frontend sie einheitlich darstellen kann.
Embeddings fuer die semantische Strategie werden ausserhalb berechnet und
hereingereicht (dieses Modul bleibt frei von async/LLM-Abhaengigkeiten).
"""
```

- [ ] **Step 6: Test ausführen (muss bestehen)**

Run: `cd backend && python -m pytest tests/test_chunking.py -v`
Expected: PASS (2 Tests)

- [ ] **Step 7: Commit**

```bash
git add backend/requirements-dev.txt backend/tests/__init__.py backend/tests/test_chunking.py backend/app/chunking.py
git commit -m "refactor: chunk_text zu chunk_fixed mit Alias + pytest-Setup"
```
> Falls kein git-Repo: `git init` zuvor, oder diesen Step überspringen.

---

### Task 2: `split_sentences` + `chunk_recursive`

**Files:**
- Modify: `backend/app/chunking.py`
- Test: `backend/tests/test_chunking.py`

**Interfaces:**
- Produces:
  - `split_sentences(text: str) -> list[dict]` — Liste von `{"text": str, "start": int, "end": int}` (Zeichen-Offsets im Originaltext, getrimmt).
  - `chunk_recursive(text: str, target_size: int = 220) -> list[dict]` — Chunk-Dicts, schneidet nie mitten im Satz; `token_start/token_end=None`, `overlap_tokens=0`.

- [ ] **Step 1: Failing tests schreiben**

In `backend/tests/test_chunking.py` ergänzen:
```python
def test_split_sentences_offsets_match_text():
    text = "Erster Satz. Zweiter Satz! Dritter?"
    sents = chunking.split_sentences(text)
    assert [s["text"] for s in sents] == ["Erster Satz.", "Zweiter Satz!", "Dritter?"]
    for s in sents:
        assert text[s["start"]:s["end"]] == s["text"]


def test_chunk_recursive_never_splits_sentence():
    text = "Satz eins ist hier. Satz zwei ist da. Satz drei ist dort. Satz vier endet."
    chunks = chunking.chunk_recursive(text, target_size=8)
    # Jeder Chunk endet auf ein Satzzeichen (kein abgeschnittener Satz)
    for c in chunks:
        assert c["text"].rstrip()[-1] in ".!?"
        assert c["overlap_tokens"] == 0
        assert c["token_start"] is None


def test_chunk_recursive_large_target_single_chunk():
    text = "Satz eins. Satz zwei. Satz drei."
    chunks = chunking.chunk_recursive(text, target_size=500)
    assert len(chunks) == 1
    assert chunks[0]["char_start"] == 0
```

- [ ] **Step 2: Tests ausführen (müssen fehlschlagen)**

Run: `cd backend && python -m pytest tests/test_chunking.py -k "split_sentences or recursive" -v`
Expected: FAIL — `AttributeError: ... 'split_sentences'`

- [ ] **Step 3: Implementierung ergänzen**

In `backend/app/chunking.py` oben ergänzen: `import re`. Dann nach `chunk_text = chunk_fixed` einfügen:
```python


_BOUNDARY = re.compile(r"(?<=[.!?])\s+|\n{2,}")


def split_sentences(text: str) -> list[dict]:
    """Einfache, robuste Satz-Segmentierung mit Zeichen-Offsets.

    Grenzen: nach .!? gefolgt von Whitespace, oder doppelter Zeilenumbruch.
    Gibt getrimmte Saetze mit Offsets im Originaltext zurueck.
    """
    text = text or ""
    sents: list[dict] = []
    pos = 0

    def _add(seg: str, base: int) -> None:
        stripped = seg.strip()
        if not stripped:
            return
        lead = len(seg) - len(seg.lstrip())
        start = base + lead
        sents.append({"text": stripped, "start": start, "end": start + len(stripped)})

    for m in _BOUNDARY.finditer(text):
        _add(text[pos:m.start()], pos)
        pos = m.end()
    _add(text[pos:], pos)
    return sents


def _emit(text: str, group: list[dict], index: int) -> dict:
    """Baut aus einer Gruppe aufeinanderfolgender Saetze ein Chunk-Dict."""
    start = group[0]["start"]
    end = group[-1]["end"]
    piece = text[start:end]
    return {
        "index": index,
        "text": piece,
        "token_count": tokens.count_tokens(piece),
        "token_start": None,
        "token_end": None,
        "char_start": start,
        "char_end": end,
        "overlap_tokens": 0,
    }


def chunk_recursive(text: str, target_size: int = 220) -> list[dict]:
    """Packt ganze Saetze zusammen, bis die Zielgroesse (Tokens) erreicht ist.

    Schneidet nie mitten im Satz. Ein einzelner uebergrosser Satz bildet einen
    eigenen Chunk (auch wenn er die Zielgroesse ueberschreitet).
    """
    text = text or ""
    sents = split_sentences(text)
    if not sents:
        return []
    target_size = max(20, target_size)

    chunks: list[dict] = []
    group: list[dict] = []
    group_tokens = 0
    for s in sents:
        st = tokens.count_tokens(s["text"])
        if group and group_tokens + st > target_size:
            chunks.append(_emit(text, group, len(chunks)))
            group, group_tokens = [], 0
        group.append(s)
        group_tokens += st
    if group:
        chunks.append(_emit(text, group, len(chunks)))
    return chunks
```

- [ ] **Step 4: Tests ausführen (müssen bestehen)**

Run: `cd backend && python -m pytest tests/test_chunking.py -k "split_sentences or recursive" -v`
Expected: PASS (3 Tests)

- [ ] **Step 5: Commit**

```bash
git add backend/app/chunking.py backend/tests/test_chunking.py
git commit -m "feat: split_sentences + chunk_recursive (satz-/absatzbasiert)"
```

---

### Task 3: `chunk_structural` (Markdown-/Überschriften-basiert)

**Files:**
- Modify: `backend/app/chunking.py`
- Test: `backend/tests/test_chunking.py`

**Interfaces:**
- Consumes: `chunk_recursive`, `_emit`, `tokens.count_tokens`.
- Produces: `chunk_structural(text: str, max_size: int = 220) -> list[dict]` — pro Markdown-Abschnitt (Überschrift) ein Chunk; zu große Abschnitte werden per `chunk_recursive` nachgeteilt; ohne Überschriften Fallback auf `chunk_recursive`.

- [ ] **Step 1: Failing tests schreiben**

In `backend/tests/test_chunking.py` ergänzen:
```python
def test_chunk_structural_splits_on_headings():
    text = "# Titel\nEinleitung hier.\n\n## Abschnitt A\nInhalt A.\n\n## Abschnitt B\nInhalt B."
    chunks = chunking.chunk_structural(text, max_size=500)
    # Drei Abschnitte: Titel-Block, Abschnitt A, Abschnitt B
    assert len(chunks) == 3
    assert chunks[1]["text"].startswith("## Abschnitt A")
    assert all(c["overlap_tokens"] == 0 for c in chunks)


def test_chunk_structural_fallback_without_headings():
    text = "Nur Fliesstext ohne jede Ueberschrift. Noch ein Satz hier."
    chunks = chunking.chunk_structural(text, max_size=500)
    assert chunks
    assert chunks[0]["char_start"] == 0
```

- [ ] **Step 2: Tests ausführen (müssen fehlschlagen)**

Run: `cd backend && python -m pytest tests/test_chunking.py -k structural -v`
Expected: FAIL — `AttributeError: ... 'chunk_structural'`

- [ ] **Step 3: Implementierung ergänzen**

In `backend/app/chunking.py` nach `chunk_recursive` einfügen:
```python


_HEADING = re.compile(r"^#{1,6}\s+.+$", re.M)


def chunk_structural(text: str, max_size: int = 220) -> list[dict]:
    """Nutzt Markdown-Ueberschriften als Schnittgrenzen (docling liefert Markdown).

    Jeder Abschnitt zwischen zwei Ueberschriften wird ein Chunk. Zu grosse
    Abschnitte werden per chunk_recursive nachgeteilt. Ohne Ueberschriften wird
    auf chunk_recursive zurueckgefallen.
    """
    text = text or ""
    if not text.strip():
        return []

    starts = [m.start() for m in _HEADING.finditer(text)]
    if not starts:
        return chunk_recursive(text, max_size)

    # Abschnittsgrenzen: optionaler Vorspann + je Ueberschrift bis zur naechsten
    bounds: list[tuple[int, int]] = []
    if starts[0] > 0:
        bounds.append((0, starts[0]))
    for i, s in enumerate(starts):
        e = starts[i + 1] if i + 1 < len(starts) else len(text)
        bounds.append((s, e))

    chunks: list[dict] = []
    for (s, e) in bounds:
        seg_full = text[s:e]
        if not seg_full.strip():
            continue
        if tokens.count_tokens(seg_full) > max_size:
            # Grossen Abschnitt rekursiv teilen, Offsets in den Originaltext mappen
            for sub in chunk_recursive(seg_full, max_size):
                chunks.append({
                    **sub,
                    "index": len(chunks),
                    "char_start": s + sub["char_start"],
                    "char_end": s + sub["char_end"],
                })
        else:
            lead = len(seg_full) - len(seg_full.lstrip())
            cs = s + lead
            stripped = seg_full.strip()
            chunks.append({
                "index": len(chunks),
                "text": stripped,
                "token_count": tokens.count_tokens(stripped),
                "token_start": None,
                "token_end": None,
                "char_start": cs,
                "char_end": cs + len(stripped),
                "overlap_tokens": 0,
            })
    return chunks
```

- [ ] **Step 4: Tests ausführen (müssen bestehen)**

Run: `cd backend && python -m pytest tests/test_chunking.py -k structural -v`
Expected: PASS (2 Tests)

- [ ] **Step 5: Commit**

```bash
git add backend/app/chunking.py backend/tests/test_chunking.py
git commit -m "feat: chunk_structural (markdown-/ueberschriftenbasiert)"
```

---

### Task 4: `chunk_semantic_from_embeddings`

**Files:**
- Modify: `backend/app/chunking.py`
- Test: `backend/tests/test_chunking.py`

**Interfaces:**
- Consumes: `_emit`, `tokens.count_tokens`.
- Produces: `chunk_semantic_from_embeddings(text: str, sentences: list[dict], embeddings: list[list[float]], threshold: float = 0.5, max_size: int = 300) -> list[dict]` — setzt eine Chunk-Grenze, wo die Cosine-Ähnlichkeit aufeinanderfolgender Sätze unter `threshold` fällt oder `max_size` erreicht ist. `sentences` muss aus `split_sentences(text)` stammen; `embeddings` ist parallel dazu (gleiche Länge).

- [ ] **Step 1: Failing test schreiben**

In `backend/tests/test_chunking.py` ergänzen:
```python
def test_chunk_semantic_breaks_on_similarity_drop():
    text = "A eins. A zwei. B eins. B zwei."
    sents = chunking.split_sentences(text)
    # Kuenstliche Embeddings: erste zwei Saetze Richtung x, letzte zwei Richtung y
    embeddings = [[1.0, 0.0], [1.0, 0.0], [0.0, 1.0], [0.0, 1.0]]
    chunks = chunking.chunk_semantic_from_embeddings(
        text, sents, embeddings, threshold=0.5, max_size=500
    )
    assert len(chunks) == 2
    assert chunks[0]["text"] == "A eins. A zwei."
    assert chunks[1]["text"] == "B eins. B zwei."
    # Offsets monoton steigend
    assert chunks[0]["char_end"] <= chunks[1]["char_start"]


def test_chunk_semantic_empty():
    assert chunking.chunk_semantic_from_embeddings("", [], []) == []
```

- [ ] **Step 2: Test ausführen (muss fehlschlagen)**

Run: `cd backend && python -m pytest tests/test_chunking.py -k semantic -v`
Expected: FAIL — `AttributeError: ... 'chunk_semantic_from_embeddings'`

- [ ] **Step 3: Implementierung ergänzen**

In `backend/app/chunking.py` oben ergänzen: `import math`. Dann nach `chunk_structural` einfügen:
```python


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1e-9
    nb = math.sqrt(sum(y * y for y in b)) or 1e-9
    return dot / (na * nb)


def chunk_semantic_from_embeddings(
    text: str,
    sentences: list[dict],
    embeddings: list[list[float]],
    threshold: float = 0.5,
    max_size: int = 300,
) -> list[dict]:
    """Setzt Chunk-Grenzen bei thematischen Spruengen (Embedding-Distanz).

    Eine neue Grenze entsteht, wenn die Cosine-Aehnlichkeit zweier
    aufeinanderfolgender Saetze unter threshold faellt oder max_size (Tokens)
    erreicht ist. sentences/embeddings muessen gleich lang und parallel sein.
    """
    if not sentences:
        return []
    max_size = max(20, max_size)

    chunks: list[dict] = []
    group = [sentences[0]]
    group_tokens = tokens.count_tokens(sentences[0]["text"])
    for i in range(1, len(sentences)):
        st = tokens.count_tokens(sentences[i]["text"])
        sim = _cosine(embeddings[i - 1], embeddings[i])
        if sim < threshold or group_tokens + st > max_size:
            chunks.append(_emit(text, group, len(chunks)))
            group, group_tokens = [sentences[i]], st
        else:
            group.append(sentences[i])
            group_tokens += st
    chunks.append(_emit(text, group, len(chunks)))
    return chunks
```

- [ ] **Step 4: Tests ausführen (müssen bestehen)**

Run: `cd backend && python -m pytest tests/test_chunking.py -k semantic -v`
Expected: PASS (2 Tests)

- [ ] **Step 5: Commit**

```bash
git add backend/app/chunking.py backend/tests/test_chunking.py
git commit -m "feat: chunk_semantic_from_embeddings (embedding-basiert)"
```

---

### Task 5: `chunk()`-Dispatch

**Files:**
- Modify: `backend/app/chunking.py`
- Test: `backend/tests/test_chunking.py`

**Interfaces:**
- Consumes: alle vier Strategie-Funktionen.
- Produces: `chunk(text: str, strategy: str = "fixed", params: dict | None = None) -> list[dict]`. Erkannte Strategien: `"fixed"` (`chunk_size`, `overlap`), `"recursive"` (`target_size`), `"structural"` (`max_size` oder `target_size`), `"semantic"` (`sentences`, `embeddings`, `threshold`, `max_size`/`target_size`). Unbekannt → `ValueError`.

- [ ] **Step 1: Failing tests schreiben**

In `backend/tests/test_chunking.py` ergänzen:
```python
import pytest


def test_chunk_dispatch_fixed_matches_direct():
    text = "Beispieltext zum Testen des Dispatchers. " * 10
    assert chunking.chunk(text, "fixed", {"chunk_size": 40, "overlap": 5}) == \
        chunking.chunk_fixed(text, 40, 5)


def test_chunk_dispatch_recursive():
    text = "Satz eins. Satz zwei. Satz drei."
    assert chunking.chunk(text, "recursive", {"target_size": 500}) == \
        chunking.chunk_recursive(text, 500)


def test_chunk_dispatch_semantic_uses_params():
    text = "A eins. B eins."
    sents = chunking.split_sentences(text)
    embs = [[1.0, 0.0], [0.0, 1.0]]
    out = chunking.chunk(text, "semantic",
                         {"sentences": sents, "embeddings": embs, "threshold": 0.5})
    assert len(out) == 2


def test_chunk_dispatch_unknown_raises():
    with pytest.raises(ValueError):
        chunking.chunk("x", "voodoo", {})
```

- [ ] **Step 2: Tests ausführen (müssen fehlschlagen)**

Run: `cd backend && python -m pytest tests/test_chunking.py -k dispatch -v`
Expected: FAIL — `AttributeError: ... 'chunk'`

- [ ] **Step 3: Implementierung ergänzen**

In `backend/app/chunking.py` ans Ende einfügen:
```python


def chunk(text: str, strategy: str = "fixed", params: dict | None = None) -> list[dict]:
    """Dispatch ueber die vier Strategien. Fuer 'semantic' muessen sentences und
    embeddings in params stehen (Embeddings werden ausserhalb berechnet)."""
    p = params or {}
    if strategy == "fixed":
        return chunk_fixed(text, p.get("chunk_size", 220), p.get("overlap", 40))
    if strategy == "recursive":
        return chunk_recursive(text, p.get("target_size", 220))
    if strategy == "structural":
        return chunk_structural(text, p.get("max_size", p.get("target_size", 220)))
    if strategy == "semantic":
        return chunk_semantic_from_embeddings(
            text, p["sentences"], p["embeddings"],
            p.get("threshold", 0.5), p.get("max_size", p.get("target_size", 300)),
        )
    raise ValueError(f"Unbekannte Strategie: {strategy}")
```

- [ ] **Step 4: Alle Tests ausführen (müssen bestehen)**

Run: `cd backend && python -m pytest tests/test_chunking.py -v`
Expected: PASS (alle Tests grün)

- [ ] **Step 5: Commit**

```bash
git add backend/app/chunking.py backend/tests/test_chunking.py
git commit -m "feat: chunk() dispatch ueber alle vier strategien"
```

---

### Task 6: Backend-Routen — Vorschau & Übernehmen

**Files:**
- Modify: `backend/app/main.py`
- Test: manuell (curl, siehe unten) — async-Routen, kein Mocking-Harness im Projekt.

**Interfaces:**
- Consumes: `chunking.chunk`, `chunking.split_sentences`, `llm.embed`, `extract.extract_document`, `SAMPLE_DOCS`, `store`.
- Produces (Frontend-Verträge):
  - `POST /api/chunk-preview` Body `{doc_id?: str, filename?: str, text?: str, target_size: int, overlap: int, threshold: float}` → `{source, method, token_count, strategies: [{key, label, description, chunks, stats}]}` mit `stats = {count, avg_tokens, min_tokens, max_tokens}`.
  - `POST /api/chunk-ingest` Body `{doc_id?, filename?, text?, strategy: str, target_size: int, overlap: int, threshold: float, embed_model: str}` → identische Struktur wie `/api/ingest`.

- [ ] **Step 1: `_ingest_text` in `_embed_and_store` + `_ingest_text` aufteilen**

In `backend/app/main.py` die bestehende Funktion `_ingest_text` (Zeilen ~151–191) **ersetzen** durch:
```python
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
```
> Damit bleiben alle bestehenden Ingest-Routen identisch (gleiche Rückgabe-Keys inkl. `chunk_size`/`chunk_overlap`).

- [ ] **Step 2: Quellen-Auflösung + Strategie-Metadaten + Chunk-Stats ergänzen**

In `backend/app/main.py` direkt vor der Zeile `@app.post("/api/ingest")` einfügen:
```python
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
```
> `os`, `extract`, `SAMPLE_DOCS`, `SAMPLE_PDF_DIR` sind in `main.py` bereits importiert/definiert. `SAMPLE_PDF_DIR` wird allerdings erst weiter unten definiert (Zeile ~243) — **`SAMPLE_PDF_DIR`-Definition an den Dateianfang verschieben** (direkt nach den Importen), damit `_resolve_source` sie sieht. Den späteren Definitions-Block entfernen.

- [ ] **Step 3: Vorschau- und Ingest-Route ergänzen**

Am Ende von `backend/app/main.py` (vor den `qdrant`-Routen oder am Dateiende) einfügen:
```python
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
```

- [ ] **Step 4: Backend starten & manuell verifizieren**

Run (Backend muss laufen, z.B. via `docker-compose up` oder lokal `uvicorn app.main:app`):
```bash
curl -s -X POST localhost:8000/api/chunk-preview \
  -H 'Content-Type: application/json' \
  -d '{"doc_id":"handbuch","target_size":120,"overlap":20,"threshold":0.5}' \
  | python -m json.tool | head -40
```
Expected: JSON mit `"strategies"` (4 Einträge), jede mit `chunks` und `stats` (`count`/`avg_tokens`/…). Keine 500er.

- [ ] **Step 5: Bestehende Ingest-Route auf Regression prüfen**

```bash
curl -s -X POST localhost:8000/api/samples/ingest \
  -H 'Content-Type: application/json' \
  -d '{"doc_id":"faq"}' | python -m json.tool | grep -E '"chunk_size"|"chunk_overlap"|"chunks"' | head
```
Expected: enthält weiterhin `chunk_size`, `chunk_overlap`, `chunks` (keine Regression).

- [ ] **Step 6: Commit**

```bash
git add backend/app/main.py
git commit -m "feat: /api/chunk-preview und /api/chunk-ingest (strategie-vergleich)"
```

---

### Task 7: Frontend-API-Methoden

**Files:**
- Modify: `frontend/src/api.js`

**Interfaces:**
- Produces: `api.chunkPreview(body)`, `api.chunkIngest(body)` (POST via bestehendes `jpost`).

- [ ] **Step 1: Methoden ergänzen**

In `frontend/src/api.js` im `api`-Objekt nach der `ingestSamplePdf`-Zeile (oder vor `retrieve`) einfügen:
```javascript
  chunkPreview: (body) => jpost("/chunk-preview", body),
  chunkIngest: (body) => jpost("/chunk-ingest", body),
```

- [ ] **Step 2: Build-Check (Syntax)**

Run: `cd frontend && npm run build`
Expected: Build ohne Fehler (oder zumindest kein Syntaxfehler in `api.js`).
> Falls kein `build`-Script: `npx vite build`. Dieser Schritt prüft nur, dass nichts kaputt ist.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/api.js
git commit -m "feat: api.chunkPreview + api.chunkIngest"
```

---

### Task 8: `ChunkCard` nach `components.jsx` ziehen (mit `showVector`-Flag)

**Files:**
- Modify: `frontend/src/components.jsx`
- Modify: `frontend/src/tabs/IngestTab.jsx`

**Interfaces:**
- Produces: exportierte Komponente `ChunkCard({ c, showVector = true })` in `components.jsx`. Wenn `showVector=false`, wird der Vektor-Toggle/`VectorView`-Block nicht gerendert. Position-Zeile „Token X–Y" nur wenn `c.token_end != null`.
- Consumes (IngestTab): `ChunkCard` per Import statt lokaler Definition.

- [ ] **Step 1: `ChunkCard` in `components.jsx` ergänzen**

In `frontend/src/components.jsx` ans Ende einfügen (`useState` ist via `import React from "react"` nicht verfügbar — Import-Zeile oben anpassen zu `import React, { useState } from "react";`):
```javascript
export function ChunkCard({ c, showVector = true }) {
  const [showVec, setShowVec] = useState(false);
  // Ueberlappung am Anfang des Chunks visuell markieren
  const ratio = c.token_count ? c.overlap_tokens / c.token_count : 0;
  const splitAt = Math.round(c.text.length * Math.min(ratio, 0.5));
  const ovText = splitAt > 0 ? c.text.slice(0, splitAt) : "";
  const rest = c.text.slice(splitAt);

  return (
    <div className="chunk">
      <div className="chead">
        <span className="ci">Chunk #{c.index}</span>
        <span>{c.token_count} Tokens · Zeichen {c.char_start}–{c.char_end}</span>
      </div>
      <div className="ctext">
        {ovText && <span className="ov" title="Überlappung mit vorigem Chunk">{ovText}</span>}
        {rest}
      </div>
      <div className="cmeta">
        {c.token_end != null && (
          <span><b>Position:</b> Token {c.token_start}–{c.token_end}</span>
        )}
        {c.overlap_tokens > 0 && (
          <span><b>↩ Überlappung:</b> {c.overlap_tokens} Tokens mit Chunk #{c.index - 1}</span>
        )}
        {showVector && c.vector_preview && (
          <span style={{ cursor: "pointer", color: "var(--gold)" }} onClick={() => setShowVec((v) => !v)}>
            {showVec ? "▼" : "▶"} Vektor-Repräsentation
          </span>
        )}
      </div>
      {showVector && showVec && c.vector_preview && (
        <VectorView preview={c.vector_preview} full={c.full_vector} />
      )}
    </div>
  );
}
```

- [ ] **Step 2: Lokale `ChunkCard` aus `IngestTab.jsx` entfernen und importieren**

In `frontend/src/tabs/IngestTab.jsx`:
- Die lokale Funktion `function ChunkCard({ c }) { … }` (Zeilen 5–33) **löschen**.
- Import-Zeile anpassen:
```javascript
import { Banner, Spinner, VectorView, ChunkCard } from "../components.jsx";
```
> `VectorView` wird in IngestTab sonst nicht mehr direkt genutzt — falls ein Lint „unused" meldet, `VectorView` aus diesem Import entfernen.

- [ ] **Step 3: Build & visuelle Verifikation**

Run: `cd frontend && npm run build`
Expected: Build erfolgreich.

Dann App öffnen (Frontend auf Port 8088), Teil 02 „Dokument → Vektor", ein Beispiel ingesten: Die Chunk-Karten inkl. „Vektor-Repräsentation"-Toggle sehen unverändert aus.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/components.jsx frontend/src/tabs/IngestTab.jsx
git commit -m "refactor: ChunkCard nach components.jsx (mit showVector-flag)"
```

---

### Task 9: Neuer `StrategiesTab` + Tab-Registrierung

**Files:**
- Create: `frontend/src/tabs/StrategiesTab.jsx`
- Modify: `frontend/src/App.jsx`

**Interfaces:**
- Consumes: `api.chunkPreview`, `api.chunkIngest`, `ChunkCard`, `Banner`, `Spinner`, `config` (Props: `{ config, goTo }`).

- [ ] **Step 1: `StrategiesTab.jsx` erstellen**

Create `frontend/src/tabs/StrategiesTab.jsx`:
```javascript
import React, { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { Banner, Spinner, ChunkCard } from "../components.jsx";

function StrategyPanel({ s, onAdopt, adopting, adopted }) {
  return (
    <details className="card" style={{ marginTop: 14 }}>
      <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 12 }}>
        <span><b>{s.label}</b></span>
        <span className="muted">
          {s.stats.count} Chunks · Ø {s.stats.avg_tokens} · min {s.stats.min_tokens} · max {s.stats.max_tokens} Tokens
        </span>
      </summary>
      <p className="hint" style={{ marginTop: 10 }}>{s.description}</p>
      <div style={{ marginBottom: 12 }}>
        <button className="btn small" disabled={adopting}
          onClick={() => onAdopt(s.key)}>
          {adopting ? <Spinner /> : "✓ "}Diese Strategie übernehmen
        </button>
        {adopted && <Banner kind="ok">In Qdrant gespeichert — jetzt in Teil 04 (RAG-Inspector) sichtbar.</Banner>}
      </div>
      {s.chunks.map((c) => <ChunkCard key={c.index} c={c} showVector={false} />)}
    </details>
  );
}

export default function StrategiesTab({ config, goTo }) {
  const [samples, setSamples] = useState([]);
  const [pdfs, setPdfs] = useState([]);
  const [targetSize, setTargetSize] = useState(config.default_chunk_size);
  const [overlap, setOverlap] = useState(config.default_chunk_overlap);
  const [threshold, setThreshold] = useState(0.5);
  const [embedModel, setEmbedModel] = useState(config.embed_model);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adoptingKey, setAdoptingKey] = useState(null);
  const [adoptedKey, setAdoptedKey] = useState(null);
  const [err, setErr] = useState(null);
  const [source, setSource] = useState(null); // {doc_id} | {filename} | {text}
  const fileRef = useRef();

  useEffect(() => {
    api.samples().then((d) => setSamples(d.samples)).catch(() => {});
    api.listSamplePdfs().then((d) => setPdfs(d.pdfs)).catch(() => {});
  }, []);

  async function preview(src) {
    setErr(null); setBusy(true); setResult(null); setAdoptedKey(null); setSource(src);
    try {
      const r = await api.chunkPreview({ ...src, target_size: targetSize, overlap, threshold });
      setResult(r);
    } catch (e) { setErr(String(e)); }
    finally { setBusy(false); }
  }

  async function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null); setBusy(true); setResult(null); setAdoptedKey(null);
    try {
      const ex = await api.extractFile(file);
      const src = { text: ex.text };
      setSource(src);
      const r = await api.chunkPreview({ ...src, target_size: targetSize, overlap, threshold });
      setResult(r);
    } catch (e) { setErr(String(e)); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  async function adopt(strategy) {
    if (!source) return;
    setAdoptingKey(strategy); setErr(null);
    try {
      await api.chunkIngest({ ...source, strategy, target_size: targetSize, overlap, threshold, embed_model: embedModel });
      setAdoptedKey(strategy);
    } catch (e) { setErr(String(e)); }
    finally { setAdoptingKey(null); }
  }

  return (
    <div>
      <div className="section-head">
        <div className="kicker">TEIL 03</div>
        <h2>Vier Wege, ein Dokument zu zerlegen</h2>
        <p>
          Chunking ist nicht gleich Chunking. Derselbe Text, vier Strategien — achte auf die
          <b> Chunk-Grenzen</b>: Wo wird mitten im Satz geschnitten, wo entlang von Sinn und Struktur?
          Klappe jede Strategie auf und übernimm sie bei Bedarf direkt in die Vektor-DB.
        </p>
      </div>

      <div className="card">
        <h3>Einstellungen & Dokument wählen</h3>
        <div className="row" style={{ marginBottom: 14, alignItems: "flex-end" }}>
          <div style={{ width: 180 }}>
            <label className="field">Zielgröße (Tokens): {targetSize}</label>
            <input type="range" min="60" max="500" step="20" value={targetSize}
              onChange={(e) => setTargetSize(+e.target.value)} style={{ width: "100%" }} />
          </div>
          <div style={{ width: 180 }}>
            <label className="field">Überlappung (nur Token-fix): {overlap}</label>
            <input type="range" min="0" max="120" step="10" value={overlap}
              onChange={(e) => setOverlap(+e.target.value)} style={{ width: "100%" }} />
          </div>
          <div style={{ width: 200 }}>
            <label className="field">Semantik-Schwelle: {threshold.toFixed(2)}</label>
            <input type="range" min="0.2" max="0.9" step="0.05" value={threshold}
              onChange={(e) => setThreshold(+e.target.value)} style={{ width: "100%" }} />
          </div>
          <div style={{ width: 200 }}>
            <label className="field">Embedding-Modell (für „Übernehmen")</label>
            <select value={embedModel} onChange={(e) => setEmbedModel(e.target.value)}>
              <option value={config.embed_model}>{config.embed_model}</option>
              <option value={config.embed_model_alt}>{config.embed_model_alt}</option>
            </select>
          </div>
        </div>
        <div className="row">
          {samples.map((s) => (
            <button key={s.id} className="btn ghost small" disabled={busy}
              onClick={() => preview({ doc_id: s.id })}>+ {s.title}</button>
          ))}
          <input ref={fileRef} type="file" accept=".txt,.md,.pdf" onChange={onFile} style={{ display: "none" }} />
          <button className="btn small" disabled={busy} onClick={() => fileRef.current?.click()}>
            ↑ Eigene Datei (Text / PDF)
          </button>
        </div>
        {pdfs.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <label className="field" style={{ marginBottom: 8 }}>📄 Beispiel-PDFs (via docling):</label>
            <div className="row">
              {pdfs.map((fn) => (
                <button key={fn} className="btn small" disabled={busy}
                  onClick={() => preview({ filename: fn })}
                  style={{ background: "transparent", color: "var(--gold)", border: "1px solid var(--gold)" }}>
                  📄 {fn}
                </button>
              ))}
            </div>
          </div>
        )}
        {busy && <p className="hint" style={{ marginTop: 12 }}><Spinner /> Berechne alle vier Strategien (inkl. Embeddings für die semantische)…</p>}
        {err && <Banner kind="error">{err}</Banner>}
      </div>

      {result && (
        <div style={{ marginTop: 18 }}>
          <Banner kind="info">
            Quelle „{result.source}" · {result.method} · {result.token_count.toLocaleString("de-DE")} Tokens gesamt.
          </Banner>
          {result.strategies.map((s) => (
            <StrategyPanel key={s.key} s={s}
              onAdopt={adopt} adopting={adoptingKey === s.key} adopted={adoptedKey === s.key} />
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Tab in `App.jsx` registrieren & umnummerieren**

In `frontend/src/App.jsx`:
- Import ergänzen (nach den anderen Tab-Imports):
```javascript
import StrategiesTab from "./tabs/StrategiesTab.jsx";
```
- Das `TABS`-Array ersetzen durch:
```javascript
const TABS = [
  { id: 0, num: "01", title: "Das Kontextfenster", sub: "Wie es wächst – und überläuft", comp: ContextTab },
  { id: 1, num: "02", title: "Dokument → Vektor", sub: "Chunks, Metadaten, Embeddings", comp: IngestTab },
  { id: 2, num: "03", title: "Chunking-Strategien", sub: "Vier Wege, ein Dokument zu zerlegen", comp: StrategiesTab },
  { id: 3, num: "04", title: "RAG-Inspector", sub: "Echte Daten in der Vektor-DB", comp: InspectorTab },
  { id: 4, num: "05", title: "Retrieval-Chat", sub: "Was das RAG zurückliefert", comp: RetrievalTab },
  { id: 5, num: "06", title: "Über die Box hinaus", sub: "Reranking & mehr", comp: AdvancedTab },
];
```
> `tab`-State ist numerisch und referenziert `TABS[tab]`; da die `id`s fortlaufend 0–5 bleiben, funktioniert die Navigation unverändert.

- [ ] **Step 3: Build & End-to-End-Verifikation**

Run: `cd frontend && npm run build`
Expected: Build erfolgreich.

Dann App öffnen (Port 8088):
1. Reiter „03 · Chunking-Strategien" anklicken.
2. Ein Beispiel-Dokument (z.B. „Mitarbeiterhandbuch.md") wählen → vier Akkordeon-Panels erscheinen mit unterschiedlichen Chunk-Zahlen.
3. Panel „Struktur-/Markdown-basiert" aufklappen → Chunks beginnen an Überschriften.
4. „Zielgröße" und „Semantik-Schwelle" verändern, erneut wählen → Aufteilung ändert sich sichtbar.
5. Bei einer Strategie „Diese Strategie übernehmen" → Erfolgs-Banner; in Reiter „04 · RAG-Inspector" tauchen die Punkte auf.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/tabs/StrategiesTab.jsx frontend/src/App.jsx
git commit -m "feat: StrategiesTab (chunking-vergleich als teil 03)"
```

---

## Self-Review

**Spec-Abdeckung:**
- Vier Strategien (Token-fix, rekursiv, strukturell, semantisch) → Tasks 1–5. ✓
- Einheitliches Chunk-Dict-Schema → Global Constraints + Task 1 Schema-Test. ✓
- `chunking.py` frei von async/LLM → Tasks 2/4 (Embeddings als Parameter), Task 6 orchestriert. ✓
- Vorschau ohne Speichern, alle vier Strategien, eine Embedding-Runde → Task 6 `/api/chunk-preview`. ✓
- „Übernehmen" speichert real → Task 6 `/api/chunk-ingest` + Task 9 Button. ✓
- Semantik embeddet ganzes Dokument → Task 6 (keine Begrenzung). ✓
- Untereinander aufklappbares Akkordeon → Task 9 `<details>`-Panels. ✓
- Eigene Station als Teil 03, Umnummerierung 04–06 → Task 9. ✓
- `ChunkCard`-Refactor mit `showVector` → Task 8. ✓
- Struktur-Fallback ohne Überschriften → Task 3. ✓
- Bestehende Routen unverändert → Task 6 Step 1 + Step 5 Regressions-Check. ✓
- Tests für `chunking.py` → Tasks 1–5. ✓

**Platzhalter-Scan:** Keine TBD/TODO; alle Code-Schritte enthalten vollständigen Code. ✓

**Typ-Konsistenz:** `chunk(text, strategy, params)`, `chunk_semantic_from_embeddings(text, sentences, embeddings, threshold, max_size)`, `_embed_and_store(source, text, method, chunks, embed_model, extra)`, `_resolve_source(doc_id, filename, text)`, `_chunk_stats(chunks)`, `ChunkCard({c, showVector})` — über alle Tasks konsistent verwendet. ✓
