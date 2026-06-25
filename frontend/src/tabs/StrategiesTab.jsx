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
