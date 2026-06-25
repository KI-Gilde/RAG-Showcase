import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { Banner, Spinner, Reasoning } from "../components.jsx";

function Hit({ h, i, max }) {
  const score = h.rerank_score ?? h.score ?? 0;
  const w = max ? Math.max(6, (score / max) * 100) : 50;
  return (
    <div className="hit">
      <div className="htop">
        <span className="src">[{i + 1}] {h.source} · Abschnitt {h.chunk_index}</span>
        <span className="score">{score.toFixed(4)}{h.rerank_score != null ? " (rerank)" : ""}</span>
      </div>
      <div className="score-bar"><i style={{ width: `${w}%` }} /></div>
      <div className="htext">{h.text}</div>
    </div>
  );
}

export default function RetrievalTab({ config, goTo }) {
  const [stats, setStats] = useState(null);
  const [query, setQuery] = useState("");
  const [topK, setTopK] = useState(4);
  const [busy, setBusy] = useState(false);
  const [resp, setResp] = useState(null);
  const [err, setErr] = useState(null);

  const refresh = () => api.qdrantStats().then(setStats).catch(() => {});
  useEffect(() => { refresh(); }, []);

  async function ask() {
    if (!query.trim() || busy) return;
    setErr(null); setBusy(true); setResp(null);
    try {
      const r = await api.ragChat({ query: query.trim(), top_k: topK, rerank: false, embed_model: config.embed_model });
      setResp(r);
    } catch (e) { setErr(String(e)); }
    finally { setBusy(false); }
  }

  const empty = stats && !stats.points;
  const maxScore = resp ? Math.max(...resp.retrieval.results.map((h) => h.rerank_score ?? h.score ?? 0), 0.0001) : 1;

  return (
    <div>
      <div className="section-head">
        <div className="kicker">TEIL 04</div>
        <h2>Retrieval – nur das Relevante kommt in den Kontext</h2>
        <p>
          Jetzt fragen wir wieder per Chat. Aber statt alle Dokumente mitzuschicken, sucht das
          System zuerst die <b>passendsten Chunks</b> in Qdrant und gibt nur diese dem Modell.
          Rechts siehst du genau, <b>was zurückkommt</b> und was ins Prompt eingefügt wird.
        </p>
      </div>

      {stats && (
        <Banner kind="info">
          {empty ? (
            <span>Die Wissensbasis ist leer – der Chat antwortet <b>generisch ohne Quellen</b>. Für quellenbasierte Antworten in <a onClick={() => goTo(1)} style={{ cursor: "pointer" }}>Teil 02</a> Dokumente hinzufügen.</span>
          ) : (
            <span>Wissensbasis: <b>{stats.points}</b> Chunks aus {stats.sources?.length || 0} Dokument(en): {stats.sources?.join(", ")}</span>
          )}
        </Banner>
      )}

      <div className="card">
        <h3>Frage stellen</h3>
        <div className="row" style={{ marginBottom: 10 }}>
          <div style={{ width: 150 }}>
            <label className="field">Anzahl Chunks (Top-K): {topK}</label>
            <input type="range" min="1" max="8" value={topK} onChange={(e) => setTopK(+e.target.value)} style={{ width: "100%" }} />
          </div>
        </div>
        <div className="row">
          <textarea rows={2} style={{ flex: 1 }} placeholder="z. B. Wie lange ist Sturmflut-Kaffee haltbar?"
            value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); } }} />
          <button className="btn" onClick={ask} disabled={busy || !query.trim()}>Fragen</button>
        </div>
        {err && <Banner kind="error">{err}</Banner>}
      </div>

      {busy && <div className="card" style={{ marginTop: 18 }}><Spinner />Suche relevante Chunks und frage das Modell…</div>}

      {resp && (
        <div className="grid two" style={{ marginTop: 18 }}>
          <div className="card">
            <h3>Antwort des Modells</h3>
            <div className="msg assistant" style={{ maxWidth: "100%" }}>
              {resp.answer || "(leer)"}
              <Reasoning text={resp.reasoning} />
            </div>
            <p className="muted" style={{ marginTop: 10 }}>
              {resp.no_context ? (
                <>Generische Antwort aus dem Allgemeinwissen des Modells – es wurde <b>keine</b> Wissensbasis durchsucht.</>
              ) : (
                <>Nur ~{resp.prompt_tokens.toLocaleString("de-DE")} Tokens gingen an das Modell
                (Kontextfenster: {resp.context_window.toLocaleString("de-DE")}). Statt des ganzen
                Dokumentenbergs reichten {resp.retrieval.results.length} gezielte Abschnitte.</>
              )}
            </p>
          </div>
          <div className="card">
            <h3>🔎 Aus dem RAG zurückgeliefert</h3>
            {resp.no_context ? (
              <Banner kind="info">
                Keine Dokumente in der Wissensbasis – daher kamen keine Chunks zurück. Die Antwort
                stammt allein aus dem Modell. Lade in <a onClick={() => goTo(1)} style={{ cursor: "pointer" }}>Teil 02</a> Dokumente, um den Unterschied zu sehen.
              </Banner>
            ) : (
              <>
                <p className="hint">Die ähnlichsten Chunks (Cosine-Similarity), absteigend sortiert.</p>
                {resp.retrieval.results.map((h, i) => <Hit key={h.id} h={h} i={i} max={maxScore} />)}
                <details className="reasoning" style={{ marginTop: 8 }}>
                  <summary>Exakter Kontext, der ins Prompt eingefügt wurde</summary>
                  <div className="body">{resp.context_used}</div>
                </details>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
