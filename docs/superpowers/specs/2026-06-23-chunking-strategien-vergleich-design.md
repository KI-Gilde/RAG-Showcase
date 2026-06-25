# Design: Chunking-Strategien-Vergleich

**Datum:** 2026-06-23
**Projekt:** RAG-Showcase (didaktisches 5-Teile-Tool, deutsch)
**Status:** Entwurf zur Umsetzung

## Ziel

Der Showcase zeigt Chunking bisher nur als **Token-feste Aufteilung mit Überlappung**
(`backend/app/chunking.py`, zwei Slider im IngestTab). Diese Erweiterung macht **vier
Chunking-Strategien nebeneinander erlebbar**: derselbe Text, vier völlig unterschiedliche
Zerlegungen. Didaktischer Fokus — der Wow-Moment ist „so unterschiedlich sieht das aus".

## Anforderungen (aus Brainstorming)

- **Darstellung:** Vergleichend, aber **nicht** als enge Spalten nebeneinander, sondern
  **untereinander einzeln aufklappbar** (Akkordeon). Jede Strategie ein Panel.
- **Platzierung:** Eigene Station/Tab direkt hinter Teil 02 („Dokument → Vektor").
- **Funktion:** Vorschau-Modus, der die Chunks jeder Strategie zeigt, **plus** pro Strategie
  ein Button „Diese Strategie übernehmen", der diese Aufteilung real einbettet und in Qdrant
  speichert.
- **Semantik-Vorschau:** Embeddet **immer das ganze Dokument** (volle Genauigkeit, auch bei PDFs).

## Die vier Strategien

| Strategie | Lehrpunkt | Grenze setzt an … | Überlappung |
|---|---|---|---|
| **Token-fix + Overlap** (Baseline, vorhanden) | einfach, schneidet Sätze durch | alle N Tokens | ja (Tokens) |
| **Satz-/Absatz-rekursiv** | respektiert natürliche Grenzen | Absätze → Sätze, bis Zielgröße | 0 |
| **Struktur-/Markdown** | nutzt Dokumentstruktur (docling liefert Markdown) | Überschriften / Abschnitte | 0 |
| **Semantisch (Embedding)** | Grenzen bei Themenwechsel — der Wow-Moment | wo Satz-zu-Satz-Ähnlichkeit einbricht | 0 |

## Architektur

### Backend

**`backend/app/chunking.py`** wird modular ausgebaut. Alle Strategien liefern **dasselbe
Chunk-Dict** wie heute, damit das Frontend einheitlich darstellen kann:

```python
{
  "index": int,
  "text": str,
  "token_count": int,
  "token_start": int,   # für Token-fix exakt; sonst best-effort/0
  "token_end": int,
  "char_start": int,
  "char_end": int,
  "overlap_tokens": int,  # 0 bei rekursiv/struktur/semantisch
}
```

Funktionen:
- `chunk_fixed(text, chunk_size, overlap)` — die bestehende `chunk_text`, umbenannt
  (Alias `chunk_text` bleibt für Abwärtskompatibilität bestehender Routen erhalten).
- `chunk_recursive(text, target_size)` — splittet hierarchisch: erst an Doppel-Zeilenumbrüchen
  (Absätze), dann an Satzgrenzen, packt Stücke bis `target_size` Tokens zusammen. Char-Offsets
  werden über `str.find` im Originaltext bestimmt.
- `chunk_structural(text, max_size)` — erkennt Markdown-Überschriften (`#`, `##`, …) als
  Schnittgrenzen; jeder Abschnitt wird ein Chunk, zu große Abschnitte werden per `chunk_recursive`
  nachgeteilt. Greift auf den docling-Markdown-Output zurück; bei reinem Text ohne Überschriften
  fällt es sinnvoll auf Absätze zurück.
- `split_sentences(text)` — einfache, robuste Satz-Segmentierung (Regex auf `.!?` + Zeilenumbrüche).
- `chunk_semantic_from_embeddings(sentences, embeddings, threshold, max_size)` — **rein synchron,
  deterministisch, kein LLM-Import**: berechnet Cosine-Ähnlichkeit aufeinanderfolgender Sätze,
  setzt eine Chunk-Grenze, wo die Ähnlichkeit unter `threshold` fällt (oder `max_size` erreicht ist).
- `chunk(text, strategy, params)` — Dispatch-Funktion über die obigen (für `semantic` erwartet sie
  vorab berechnete Embeddings in `params`, da das Embedding async im `main.py` orchestriert wird).

Begründung der Trennung: `chunking.py` bleibt frei von async/LLM-Abhängigkeiten und damit
unit-testbar. Die eine async-Embedding-Runde der Semantik-Strategie liegt in `main.py`.

**`backend/app/main.py`** — neue Route + Verallgemeinerung:

- `POST /api/chunk-preview` — Body `{doc_id? | filename? | text?, target_size, overlap, threshold}`.
  Lädt/extrahiert den Text (gleiche Quellen-Logik wie Teil 02), segmentiert Sätze, **embeddet alle
  Sätze einmal** (für die Semantik-Strategie), und gibt für **alle vier** Strategien die Chunk-Listen
  + Kennzahlen zurück. **Speichert nichts.** Antwortform:
  ```json
  {
    "source": "…", "method": "…", "token_count": 1234,
    "strategies": [
      {"key": "fixed", "label": "Token-fix + Overlap", "description": "…",
       "chunks": [ …chunk-dicts… ],
       "stats": {"count": 12, "avg_tokens": 198, "min_tokens": 60, "max_tokens": 220}},
      … (recursive, structural, semantic)
    ]
  }
  ```
- `_ingest_text(...)` wird um `strategy: str` + `strategy_params: dict` erweitert und ruft intern
  `chunking.chunk(...)` statt direkt `chunk_text`. Default `strategy="fixed"` mit den bisherigen
  Parametern → **bestehende Teil-02-Routen bleiben unverändert**.
- `POST /api/chunk-ingest` — „Diese Strategie übernehmen": `{doc_id|filename|text, strategy, params}`
  → extrahiert, chunkt mit gewählter Strategie, embeddet, speichert in Qdrant. Gibt dieselbe Struktur
  wie `/api/ingest` zurück (damit das Frontend ein konsistentes Ergebnis anzeigen kann).

### Frontend

**`frontend/src/api.js`** — zwei neue Methoden: `chunkPreview(body)`, `chunkIngest(body)`.

**`frontend/src/App.jsx`** — neue Tab-Registrierung. Reihenfolge der Tabs wird neu nummeriert:
01 Kontextfenster · **02 Dokument → Vektor** · **03 Chunking-Strategien (neu)** · 04 RAG-Inspector ·
05 Retrieval-Chat · 06 Über die Box hinaus. (Nummern in `TABS` anpassen.)

**`frontend/src/tabs/StrategiesTab.jsx`** (neu):
- Kopf-Sektion mit Kicker „TEIL 03" + didaktischer Einleitung („Derselbe Text, vier Zerlegungen —
  achte auf die Chunk-Grenzen").
- Einstellungs-/Auswahlzeile: Dokumentauswahl wie im IngestTab (Beispiel-Texte, eigene Datei,
  Beispiel-PDFs), gemeinsamer Slider **„Zielgröße (Tokens)"**, plus kontextabhängige Feinregler
  (Overlap nur für Token-fix, Schwellwert nur für Semantik).
- Button „Vergleich berechnen" → `api.chunkPreview(...)`.
- Vier `<details>`-Akkordeon-Panels untereinander. Panel-Kopf: Strategie-Name + Kennzahlen-Chips
  (Chunk-Anzahl · Ø/min/max Tokens). Aufgeklappt: 2–3 Sätze Didaktik + Liste von **`ChunkCard`**
  (aus IngestTab in `components.jsx` herausgezogen und wiederverwendet) + Button „Diese Strategie
  übernehmen" → `api.chunkIngest(...)`, danach Erfolgs-Banner + Hinweis „jetzt in Teil 04 sichtbar".

**Refactor:** `ChunkCard` wandert von `IngestTab.jsx` nach `frontend/src/components.jsx`, damit beide
Tabs sie teilen. In der Strategie-Vorschau wird der `vector_preview`/`full_vector`-Teil ausgeblendet
(in der Vorschau gibt es keine gespeicherten Vektoren) — `ChunkCard` bekommt ein Flag `showVector`.

## Datenfluss

```
Dokumentauswahl ─▶ POST /api/chunk-preview
                     ├─ extract/sample text
                     ├─ split_sentences + llm.embed(alle Sätze)   ← eine Embedding-Runde
                     └─ für jede Strategie: chunking.chunk(...)
                   ◀─ { strategies: [ {chunks, stats}, … ] }
                   ─▶ 4 Akkordeon-Panels rendern

„Übernehmen" ─▶ POST /api/chunk-ingest { strategy }
                  └─ chunk + embed + Qdrant upsert
                ◀─ Ingest-Ergebnis  ─▶ Erfolgs-Banner
```

## Fehlerbehandlung

- Leerer/zu kurzer Text → 400 mit klarer Meldung (wie bestehende Ingest-Routen).
- Struktur-Strategie ohne Überschriften → Fallback auf Absatz-/rekursives Chunking (kein Fehler,
  Hinweistext im Panel: „keine Markdown-Struktur erkannt → Absatz-Fallback").
- Embedding-Backend-Fehler → 502 mit Meldung (Muster aus bestehenden Routen).
- Dateigröße-Limit (20 MB) wie bei `/api/ingest`.

## Tests

- **`chunking.py`** ist rein synchron → Unit-Tests:
  - `chunk_recursive` schneidet nie mitten im Satz; Stücke ≤ `target_size` (außer einzelner
    Übergroß-Satz).
  - `chunk_structural` erzeugt pro Überschrift einen Abschnitt; Fallback bei strukturlosem Text.
  - `chunk_semantic_from_embeddings` setzt Grenze bei künstlich gesetztem Ähnlichkeits-Einbruch;
    Char-Offsets monoton steigend.
  - Alle Strategien liefern das vollständige Chunk-Dict-Schema.
- **Manuell/Showcase:** Beispiel-Text + Beispiel-PDF (mit Tabellen) durch den Vergleich schicken,
  prüfen dass alle vier Panels plausible Chunks zeigen und „Übernehmen" in Teil 04 sichtbar wird.

## Bewusst draußen (YAGNI)

- Kein Sentence-Window (im Brainstorming abgewählt).
- Keine Persistenz der Vorschau-Ergebnisse.
- Kein Mehrfach-Embedding-Modell-Vergleich (macht bereits Teil „Über die Box hinaus").
- Keine konfigurierbaren Tokenizer — `tiktoken cl100k_base` wie im restlichen Projekt.
```
