# RAG-Showcase — Vom Kontextfenster zum Retrieval

Eine verständliche Demo-Anwendung, die in **vier Schritten** zeigt, warum ein
Sprachmodell nicht „einfach alle Dokumente lesen" kann und wie ein
**RAG-System** (Retrieval-Augmented Generation) dieses Problem löst.

Design & Konzept angelehnt an [building-agents.dev](https://building-agents.dev/de/tutorials/rag).

## Die vier Teile

| # | Titel | Was man sieht |
|---|-------|---------------|
| 01 | **Das Kontextfenster** | Dokumente (Text/PDF) in den Chat laden und live beobachten, wie der Token-Zähler das Kontextfenster füllt — bis es überläuft. Inhalte per Overlay einsehbar. |
| 02 | **Dokument → Vektor** | Die Pipeline sichtbar gemacht: docling-Extraktion → Chunking (mit Überlappung) → Metadaten → Embedding-Vektor (1024D, als Heatmap) → Speicherung in Qdrant. |
| 03 | **RAG-Inspector** | Die tatsächlich in Qdrant gespeicherten Datenpunkte: Inhalt, Metadaten und Vektor — direkt aus der Datenbank gelesen, gruppiert nach Dokument. |
| 04 | **Retrieval-Chat** | Wieder ein Chat — aber man sieht genau, welche Chunks mit welchem Ähnlichkeits-Score zurückkommen und was ins Prompt eingefügt wird. |
| 05 | **Über die Box hinaus** | Echte A/B-Experimente auf den eigenen Daten, jeweils mit **live generierter Antwort** des Modells: Reranking, Query-Rewriting, Metadaten-Filter, Embedding-Vergleich. Plus ein **Gesamtvergleich**, der alle Strategien gleichzeitig ausführt und die Antworten nebeneinanderstellt. |

Ein **„Alles zurücksetzen"-Button** oben rechts leert die Vektordatenbank komplett.

## Architektur (Docker-Stack)

```
frontend (React/Vite + nginx)  ──/api──►  backend (FastAPI)
                                              │
                  ┌───────────────┬───────────┴───────────┐
                  ▼               ▼                        ▼
             qdrant          docling-serve         llm.ki-gilde.de
          (Vektor-DB)        (PDF→Text)          (LLM + Embeddings + Reranker)
```

- **frontend** — die Web-Oberfläche (Port **8080**)
- **backend** — orchestriert Chat, Chunking, Embeddings, Retrieval (Port 8000)
- **qdrant** — Vektordatenbank, Dashboard unter http://localhost:6333/dashboard
- **docling** — Sidecar zur PDF-Extraktion, UI unter http://localhost:5001
- Das LLM-Backend (`llm.ki-gilde.de`) wird als externer Endpunkt genutzt.

## Starten

```bash
cp .env.example .env     # optional anpassen (z. B. CONTEXT_WINDOW kleiner setzen)
docker compose up --build
```

Dann im Browser öffnen: **http://localhost:8088**

> Tipp für den Showcase: Setze in `.env` `CONTEXT_WINDOW=6000`, damit das
> Kontextfenster in Teil 1 schon mit wenigen Dokumenten überläuft.

## Modelle (euer Backend)

- LLM: `qwen3.6-35b` (Reasoning-Modell; der Denkprozess wird einklappbar angezeigt)
- Embeddings: `bge-m3` und `mxbai-embed-large-v1` (je 1024 Dimensionen)
- Reranker: `bge-reranker-v2-m3`

## Fragen für den Termin

Erprobte Showcase-Fragen mit echten Antworten und den überraschendsten „Wow"-Momenten
(z. B. erfundenes Tee-Sortiment ohne RAG vs. ehrliche Antwort mit RAG) sind in
[`Showcase-Fragen-und-Wow-Momente.md`](Showcase-Fragen-und-Wow-Momente.md) dokumentiert.
Reproduzierbar über `scripts/run_battery.py`.

## Beispieldaten

Im Ordner `sample-files/` liegt ein Beispiel-PDF zum Hochladen. Zusätzlich sind
drei deutsche Beispiel-Dokumente (fiktive „Nordwind Kaffeerösterei") direkt per
Knopfdruck in der App ladbar.
