import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { Banner, Spinner, VectorView, Modal } from "../components.jsx";

function PointRow({ p, onOpen }) {
  const [open, setOpen] = useState(false);
  const pl = p.payload || {};
  return (
    <div className="chunk">
      <div className="chead">
        <span className="ci">Abschnitt #{pl.chunk_index}</span>
        <span>{pl.token_count} Tokens · ID {p.id.slice(0, 8)}…</span>
      </div>
      <div className="ctext" style={{ cursor: "pointer" }} onClick={() => onOpen(p)} title="Vollständig ansehen">
        {(pl.text || "").slice(0, 220)}{(pl.text || "").length > 220 ? " …" : ""}
      </div>
      <div className="cmeta">
        <span><b>Quelle:</b> {pl.source}</span>
        <span><b>Zeichen:</b> {pl.char_start}–{pl.char_end}</span>
        <span><b>Embedding:</b> {pl.embed_model}</span>
        {pl.overlap_tokens > 0 && <span><b>↩ Überlappung:</b> {pl.overlap_tokens} T</span>}
        <span style={{ cursor: "pointer", color: "var(--gold)" }} onClick={() => setOpen((v) => !v)}>
          {open ? "▼" : "▶"} Vektor
        </span>
        <span style={{ cursor: "pointer", color: "var(--gold)" }} onClick={() => onOpen(p)}>👁 Details</span>
      </div>
      {open && p.vector_preview && <VectorView preview={p.vector_preview} full={p.vector_head} />}
    </div>
  );
}

export default function InspectorTab({ config, goTo }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [detail, setDetail] = useState(null);

  function load() {
    setBusy(true); setErr(null);
    api.qdrantPoints().then(setData).catch((e) => setErr(String(e))).finally(() => setBusy(false));
  }
  useEffect(() => { load(); }, []);

  const points = data?.points || [];
  const stats = data?.stats;
  const empty = stats && !stats.points;

  // nach Quelle gruppieren
  const groups = {};
  for (const p of points) {
    const s = p.payload?.source || "(ohne Quelle)";
    (groups[s] = groups[s] || []).push(p);
  }

  return (
    <div>
      <div className="section-head">
        <div className="kicker">TEIL 03</div>
        <h2>RAG-Inspector – die echten Daten in der Vektordatenbank</h2>
        <p>
          Was du in Teil 2 hinzugefügt hast, liegt jetzt <b>wirklich</b> in Qdrant.
          Hier siehst du die tatsächlich gespeicherten Datenpunkte: Inhalt, Metadaten und
          den Vektor – direkt aus der Datenbank gelesen, nichts ist erfunden.
        </p>
      </div>

      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <h3 style={{ margin: 0 }}>Sammlung „{data?.collection || config.qdrant?.collection || "rag_showcase"}"</h3>
          <button className="btn ghost small" onClick={load} disabled={busy}>{busy ? <Spinner /> : "↻ "}Aktualisieren</button>
        </div>
        {stats && (
          <div className="meta" style={{ marginTop: 12 }}>
            <span className="chip">Gespeicherte Punkte <b>{stats.points}</b></span>
            <span className="chip">Dimensionen <b>{stats.vector_size}</b></span>
            <span className="chip">Distanz <b>{stats.distance}</b></span>
            <span className="chip">Dokumente <b>{stats.sources?.length || 0}</b></span>
          </div>
        )}
        {err && <Banner kind="error">{err}</Banner>}
        {empty && (
          <Banner kind="error">
            Die Vektordatenbank ist leer. Füge zuerst in{" "}
            <a onClick={() => goTo(1)} style={{ cursor: "pointer" }}>Teil 02</a> Dokumente hinzu.
          </Banner>
        )}
      </div>

      {!empty && Object.entries(groups).map(([source, pts]) => (
        <div className="card" style={{ marginTop: 18 }} key={source}>
          <h3>📄 {source} <span className="muted mono" style={{ fontWeight: 400 }}>· {pts.length} Punkt(e)</span></h3>
          {pts.map((p) => <PointRow key={p.id} p={p} onOpen={setDetail} />)}
        </div>
      ))}

      {detail && (
        <Modal
          title={`${detail.payload.source} · Abschnitt #${detail.payload.chunk_index}`}
          subtitle={`Punkt-ID ${detail.id} · ${detail.payload.token_count} Tokens`}
          onClose={() => setDetail(null)}
        >
          <div style={{ marginBottom: 16 }}>
            <div className="muted mono" style={{ marginBottom: 6 }}>INHALT</div>
            {detail.payload.text}
          </div>
          <div style={{ marginBottom: 16 }}>
            <div className="muted mono" style={{ marginBottom: 6 }}>METADATEN</div>
            <pre style={{ margin: 0, fontFamily: "var(--mono)", fontSize: 12, whiteSpace: "pre-wrap" }}>
{JSON.stringify({ ...detail.payload, text: detail.payload.text.slice(0, 60) + "…" }, null, 2)}
            </pre>
          </div>
          {detail.vector_preview && (
            <div>
              <div className="muted mono" style={{ marginBottom: 6 }}>VEKTOR ({detail.vector_preview.dim} DIMENSIONEN)</div>
              <VectorView preview={detail.vector_preview} full={detail.vector_head} />
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
