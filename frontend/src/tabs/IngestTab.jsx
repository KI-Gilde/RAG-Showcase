import React, { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { Banner, Spinner, ChunkCard } from "../components.jsx";

export default function IngestTab({ config }) {
  const [samples, setSamples] = useState([]);
  const [pdfs, setPdfs] = useState([]);
  const [chunkSize, setChunkSize] = useState(config.default_chunk_size);
  const [overlap, setOverlap] = useState(config.default_chunk_overlap);
  const [embedModel, setEmbedModel] = useState(config.embed_model);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(0);
  const [err, setErr] = useState(null);
  const fileRef = useRef();

  useEffect(() => {
    api.samples().then((d) => setSamples(d.samples)).catch(() => {});
    api.listSamplePdfs().then((d) => setPdfs(d.pdfs)).catch(() => {});
  }, []);

  async function run(promise) {
    setErr(null); setBusy(true); setResult(null); setStage(1);
    const tick = setInterval(() => setStage((s) => Math.min(s + 1, 4)), 600);
    try {
      const r = await promise;
      clearInterval(tick); setStage(5); setResult(r);
    } catch (e) { clearInterval(tick); setStage(0); setErr(String(e)); }
    finally { setBusy(false); }
  }

  function ingestSample(s) {
    run(api.ingestSample(s.id, chunkSize, overlap, embedModel));
  }
  function ingestPdf(fn) {
    run(api.ingestSamplePdf(fn, chunkSize, overlap, embedModel));
  }
  function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    run(api.ingestFile(file, chunkSize, overlap, embedModel));
    if (fileRef.current) fileRef.current.value = "";
  }

  const steps = ["Hochladen", "Extrahieren (docling)", "Chunking", "Embedding", "Qdrant speichern"];

  return (
    <div>
      <div className="section-head">
        <div className="kicker">TEIL 02</div>
        <h2>Was passiert mit meinem Dokument?</h2>
        <p>
          Statt das ganze Dokument in den Chat zu legen, zerlegen wir es in kleine Häppchen
          (<b>Chunks</b>), berechnen für jedes eine Zahlenrepräsentation (<b>Vektor / Embedding</b>)
          und speichern alles in der Vektordatenbank <b>Qdrant</b>. Hier wird jeder Schritt sichtbar.
        </p>
      </div>

      <div className="card">
        <h3>Einstellungen & Dokument wählen</h3>
        <div className="row" style={{ marginBottom: 14, alignItems: "flex-end" }}>
          <div style={{ width: 160 }}>
            <label className="field">Chunk-Größe (Tokens): {chunkSize}</label>
            <input type="range" min="60" max="500" step="20" value={chunkSize}
              onChange={(e) => setChunkSize(+e.target.value)} style={{ width: "100%" }} />
          </div>
          <div style={{ width: 160 }}>
            <label className="field">Überlappung (Tokens): {overlap}</label>
            <input type="range" min="0" max="120" step="10" value={overlap}
              onChange={(e) => setOverlap(+e.target.value)} style={{ width: "100%" }} />
          </div>
          <div style={{ width: 220 }}>
            <label className="field">Embedding-Modell</label>
            <select value={embedModel} onChange={(e) => setEmbedModel(e.target.value)}>
              <option value={config.embed_model}>{config.embed_model}</option>
              <option value={config.embed_model_alt}>{config.embed_model_alt}</option>
            </select>
          </div>
        </div>
        <div className="row">
          {samples.map((s) => (
            <button key={s.id} className="btn ghost small" disabled={busy} onClick={() => ingestSample(s)}>
              + {s.title}
            </button>
          ))}
          <input ref={fileRef} type="file" accept=".txt,.md,.pdf" onChange={onFile} style={{ display: "none" }} />
          <button className="btn small" disabled={busy} onClick={() => fileRef.current?.click()}>
            ↑ Eigene Datei (Text / PDF)
          </button>
        </div>

        {pdfs.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <label className="field" style={{ marginBottom: 8 }}>
              📄 Beispiel-PDFs — werden durch <b>docling</b> (PDF → Markdown) verarbeitet:
            </label>
            <div className="row">
              {pdfs.map((fn) => (
                <button key={fn} className="btn small" disabled={busy} onClick={() => ingestPdf(fn)}
                  style={{ background: "transparent", color: "var(--gold)", border: "1px solid var(--gold)" }}>
                  📄 {fn}{fn.includes("Pro") ? " (mit Tabellen)" : ""}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flow" style={{ marginTop: 16 }}>
          {steps.map((s, i) => (
            <React.Fragment key={s}>
              <span className={`step ${stage > i ? "done" : ""}`}>
                {stage === i + 1 && busy ? <Spinner /> : ""}{i + 1}. {s}
              </span>
              {i < steps.length - 1 && <span className="arrow">→</span>}
            </React.Fragment>
          ))}
        </div>
        {err && <Banner kind="error">{err}</Banner>}
      </div>

      {result && (
        <>
          <div className="grid two" style={{ marginTop: 18 }}>
            <div className="card">
              <h3>① Extrahierter Inhalt</h3>
              <p className="hint">Methode: <b>{result.method}</b> · {result.char_count.toLocaleString("de-DE")} Zeichen · {result.token_count.toLocaleString("de-DE")} Tokens</p>
              <div style={{ maxHeight: 280, overflow: "auto", fontSize: 13, whiteSpace: "pre-wrap",
                background: "rgba(10,19,37,0.6)", padding: 12, borderRadius: 10 }}>
                {result.text_preview}{result.full_text.length > result.text_preview.length ? "\n\n…" : ""}
              </div>
            </div>
            <div className="card">
              <h3>② In Qdrant gespeichert</h3>
              <Banner kind="ok">
                <span>
                  <b>{result.chunks.length} Chunks</b> aus „{result.source}" gespeichert.
                  Sammlung enthält jetzt <b>{result.qdrant.points}</b> Vektoren
                  ({result.qdrant.vector_size} Dimensionen, Distanz {result.qdrant.distance}).
                </span>
              </Banner>
              <div className="cmeta" style={{ padding: 0, marginTop: 4 }}>
                <span><b>Embedding-Modell:</b> {result.embed_model}</span>
                <span><b>Chunk-Größe:</b> {result.chunk_size} T</span>
                <span><b>Überlappung:</b> {result.chunk_overlap} T</span>
              </div>
              <p className="muted" style={{ marginTop: 10 }}>
                Jeder Chunk wird zu einem Punkt im {result.qdrant.vector_size}-dimensionalen Raum.
                Ähnliche Inhalte liegen dort nah beieinander – das nutzt Teil 03 fürs Retrieval.
              </p>
            </div>
          </div>

          <div className="card" style={{ marginTop: 18 }}>
            <h3>③ Die Chunks mit Metadaten & Vektor</h3>
            <p className="hint">
              Goldene Markierung = Überlappung mit dem vorigen Chunk (sorgt dafür, dass kein
              Zusammenhang an den Grenzen verloren geht). Klicke „Vektor-Repräsentation" für die Zahlen.
            </p>
            {result.chunks.map((c) => <ChunkCard key={c.index} c={c} />)}
          </div>
        </>
      )}
    </div>
  );
}
