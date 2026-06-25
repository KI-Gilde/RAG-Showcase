"""Chunking-Strategien fuer den Showcase.

Vier Strategien (fixed, recursive, structural, semantic) liefern dasselbe
Chunk-Dict-Schema, damit das Frontend sie einheitlich darstellen kann.
Embeddings fuer die semantische Strategie werden ausserhalb berechnet und
hereingereicht (dieses Modul bleibt frei von async/LLM-Abhaengigkeiten).
"""
from __future__ import annotations

import math
import re

from . import tokens


def chunk_fixed(
    text: str,
    chunk_size: int = 220,
    overlap: int = 40,
) -> list[dict]:
    """Teilt Text in sich ueberlappende Chunks (Groessen in Tokens)."""
    text = text or ""
    token_ids = tokens.encode(text)
    total = len(token_ids)
    if total == 0:
        return []

    chunk_size = max(20, chunk_size)
    overlap = max(0, min(overlap, chunk_size - 10))
    step = chunk_size - overlap

    chunks: list[dict] = []
    start = 0
    idx = 0
    while start < total:
        end = min(start + chunk_size, total)
        piece_ids = token_ids[start:end]
        piece_text = tokens.decode(piece_ids)

        # Naeherungsweise Zeichen-Offsets ueber Praefix-Dekodierung
        char_start = len(tokens.decode(token_ids[:start]))
        char_end = char_start + len(piece_text)

        # Ueberlappung mit vorigem Chunk (in Tokens), 0 beim ersten
        overlap_with_prev = overlap if idx > 0 else 0

        chunks.append(
            {
                "index": idx,
                "text": piece_text,
                "token_count": len(piece_ids),
                "token_start": start,
                "token_end": end,
                "char_start": char_start,
                "char_end": char_end,
                "overlap_tokens": overlap_with_prev,
            }
        )
        if end >= total:
            break
        start += step
        idx += 1

    return chunks


# Abwaertskompatibler Alias (bestehende Routen nutzen chunk_text weiter).
chunk_text = chunk_fixed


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
