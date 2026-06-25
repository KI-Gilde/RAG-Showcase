"""Unit-Tests fuer die Chunking-Strategien (rein synchron, deterministisch)."""
import pytest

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
