import React, { useState } from "react";

export function Banner({ kind = "info", children }) {
  return <div className={`banner ${kind}`}>{children}</div>;
}

export function Spinner() {
  return <span className="spinner" />;
}

export function TokenBar({ used, total, label }) {
  const ratio = total ? used / total : 0;
  const pct = Math.min(100, ratio * 100);
  const cls = ratio > 1 ? "over" : ratio > 0.85 ? "warn" : "";
  return (
    <div className="tokenbar-wrap">
      <div className="tokenbar">
        <div className={`fill ${cls}`} style={{ width: `${pct}%` }} />
        <div className="label">{label || `${used} / ${total} Tokens`}</div>
      </div>
      <div className="token-legend">
        <span>0</span>
        <span>{Math.round(ratio * 100)}% des Kontextfensters</span>
        <span>{total}</span>
      </div>
    </div>
  );
}

// Farbskala fuer Vektorwerte: negativ = blau, positiv = gold
function heatColor(v) {
  const clamped = Math.max(-0.6, Math.min(0.6, v));
  const t = (clamped + 0.6) / 1.2; // 0..1
  if (t < 0.5) {
    const k = t / 0.5;
    return `rgb(${Math.round(31 + k * 60)}, ${Math.round(54 + k * 40)}, ${Math.round(124 + k * 30)})`;
  }
  const k = (t - 0.5) / 0.5;
  return `rgb(${Math.round(91 + k * 164)}, ${Math.round(94 + k * 95)}, ${Math.round(154 - k * 65)})`;
}

export function VectorView({ preview, full }) {
  const cells = (full || preview.head).slice(0, 96);
  return (
    <div className="vec">
      <div className="cap">
        Vektor · {preview.dim} Dimensionen · Norm {preview.norm} · Bereich [{preview.min}, {preview.max}]
      </div>
      <div className="heat">
        {cells.map((v, i) => (
          <div key={i} className="cell" title={v.toFixed(4)} style={{ background: heatColor(v) }} />
        ))}
      </div>
      <div className="nums">[{preview.head.map((v) => v.toFixed(3)).join(", ")}, … ]</div>
    </div>
  );
}

export function Modal({ title, subtitle, onClose, children }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3 style={{ margin: 0 }}>{title}</h3>
            {subtitle && <div className="muted mono" style={{ marginTop: 4 }}>{subtitle}</div>}
          </div>
          <button className="btn ghost small" onClick={onClose}>✕ Schließen</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Reasoning({ text }) {
  if (!text) return null;
  return (
    <details className="reasoning">
      <summary>Denkprozess des Modells anzeigen</summary>
      <div className="body">{text}</div>
    </details>
  );
}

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
