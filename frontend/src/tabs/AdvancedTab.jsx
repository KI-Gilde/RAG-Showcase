import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { Banner, Spinner } from "../components.jsx";

// Spalte mit Live-Antwort + einklappbaren genutzten Chunks (für Strategien mit Antwort)
function AnswerCol({ title, subtitle, data, highlight }) {
  const results = data?.retrieval?.results || [];
  return (
    <div className="card" style={highlight ? { borderColor: "var(--gold)" } : undefined}>
      <h3>{title}</h3>
      {subtitle && <p className="hint" style={{ marginTop: -6 }}>{subtitle}</p>}
      {!data && <p className="muted"><Spinner />denkt nach…</p>}
      {data && (
        <>
          <div className="msg assistant" style={{ maxWidth: "100%" }}>{data.answer || "(leere Antwort)"}</div>
          {data.no_context ? (
            <p className="muted" style={{ marginTop: 8 }}>Ohne Treffer – generische Antwort.</p>
          ) : (
            <details className="reasoning" style={{ marginTop: 10 }}>
              <summary>{results.length} genutzte Quelle(n) anzeigen</summary>
              <div className="body">
                {results.map((h, i) => (
                  <div key={i} style={{ marginBottom: 8 }}>
                    <span className="src mono" style={{ color: "var(--gold)" }}>
                      [{i + 1}] {h.source} · #{h.chunk_index} · {(h.rerank_score ?? h.score ?? 0).toFixed(3)}
                    </span>
                    <div className="muted">{h.text.slice(0, 150)}…</div>
                  </div>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}

// Spalte mit reiner Ranking-Liste (für den Embedding-Vergleich)
function ResultCol({ title, subtitle, items, highlight }) {
  const max = items?.length ? Math.max(...items.map((i) => i.score ?? 0), 0.0001) : 1;
  return (
    <div className="card" style={highlight ? { borderColor: "var(--gold)" } : undefined}>
      <h3>{title}</h3>
      {subtitle && <p className="hint" style={{ marginTop: -6 }}>{subtitle}</p>}
      {!items && <p className="muted"><Spinner />läuft…</p>}
      {items && items.map((h, i) => (
        <div className="hit" key={i}>
          <div className="htop">
            <span className="src">[{i + 1}] {h.source} · #{h.chunk_index}</span>
            <span className="score">{(h.score ?? 0).toFixed(4)}</span>
          </div>
          <div className="score-bar"><i style={{ width: `${Math.max(6, ((h.score ?? 0) / max) * 100)}%` }} /></div>
          <div className="htext">{h.text.slice(0, 180)}{h.text.length > 180 ? "…" : ""}</div>
        </div>
      ))}
    </div>
  );
}

function Experiment({ num, title, plain, onRun, busy, disabled, runLabel = "Ausprobieren", children }) {
  return (
    <div className="card" style={{ marginTop: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <div className="mono" style={{ color: "var(--gold)", fontSize: 12, fontWeight: 600 }}>{num}</div>
          <h3 style={{ margin: "4px 0 6px" }}>{title}</h3>
          <p className="hint" style={{ margin: 0 }}>{plain}</p>
        </div>
        <button className="btn" onClick={onRun} disabled={busy || disabled}>{busy ? <Spinner /> : ""}{runLabel}</button>
      </div>
      {children}
    </div>
  );
}

export default function AdvancedTab({ config, goTo }) {
  const [stats, setStats] = useState(null);
  const [query, setQuery] = useState("Wie lange ist der Kaffee haltbar und wie lagere ich ihn?");

  const [combo, setCombo] = useState({ busy: false, rewritten: null, items: null });
  const [rr, setRr] = useState({ busy: false, base: null, reranked: null });
  const [rw, setRw] = useState({ busy: false, rewritten: null, base: null, improved: null });
  const [flt, setFlt] = useState({ busy: false, source: "", all: null, only: null });
  const [emb, setEmb] = useState({ busy: false, data: null });
  const [err, setErr] = useState(null);

  useEffect(() => {
    api.qdrantStats().then((s) => { setStats(s); if (s.sources?.[0]) setFlt((f) => ({ ...f, source: s.sources[0] })); }).catch(() => {});
  }, []);

  const empty = stats && !stats.points;
  const q = () => query.trim();

  async function runAll() {
    setErr(null); setCombo({ busy: true, rewritten: null, items: null });
    try {
      const rwq = await api.rewriteQuery(q());
      const src = flt.source || stats?.sources?.[0];
      const [s, r, w, f] = await Promise.all([
        api.ragChat({ query: q(), top_k: 4 }),
        api.ragChat({ query: q(), top_k: 4, rerank: true }),
        api.ragChat({ query: rwq.rewritten, top_k: 4 }),
        api.ragChat({ query: q(), top_k: 4, source_filter: src }),
      ]);
      setCombo({ busy: false, rewritten: rwq.rewritten, items: [
        { label: "1 · Standard", sub: "einfache Ähnlichkeitssuche", resp: s },
        { label: "2 · + Reranking", sub: "Treffer nachsortiert", resp: r },
        { label: "3 · + Frage verbessern", sub: `Suche mit: „${rwq.rewritten}"`, resp: w },
        { label: `4 · + Filter`, sub: `nur in „${src}"`, resp: f },
      ] });
    } catch (e) { setErr(String(e)); setCombo({ busy: false, rewritten: null, items: null }); }
  }

  async function runRerank() {
    setErr(null); setRr({ busy: true, base: null, reranked: null });
    try {
      const [b, r] = await Promise.all([
        api.ragChat({ query: q(), top_k: 4, rerank: false }),
        api.ragChat({ query: q(), top_k: 4, rerank: true }),
      ]);
      setRr({ busy: false, base: b, reranked: r });
    } catch (e) { setErr(String(e)); setRr({ busy: false, base: null, reranked: null }); }
  }

  async function runRewrite() {
    setErr(null); setRw({ busy: true, rewritten: null, base: null, improved: null });
    try {
      const rwq = await api.rewriteQuery(q());
      const [b, im] = await Promise.all([
        api.ragChat({ query: q(), top_k: 4 }),
        api.ragChat({ query: rwq.rewritten, top_k: 4 }),
      ]);
      setRw({ busy: false, rewritten: rwq.rewritten, base: b, improved: im });
    } catch (e) { setErr(String(e)); setRw({ busy: false, rewritten: null, base: null, improved: null }); }
  }

  async function runFilter() {
    setErr(null); setFlt((f) => ({ ...f, busy: true, all: null, only: null }));
    try {
      const [a, o] = await Promise.all([
        api.ragChat({ query: q(), top_k: 4 }),
        api.ragChat({ query: q(), top_k: 4, source_filter: flt.source }),
      ]);
      setFlt((f) => ({ ...f, busy: false, all: a, only: o }));
    } catch (e) { setErr(String(e)); setFlt((f) => ({ ...f, busy: false, all: null, only: null })); }
  }

  async function runEmb() {
    setErr(null); setEmb({ busy: true, data: null });
    try {
      const d = await api.compareEmbeddings(q(), 6);
      setEmb({ busy: false, data: d });
    } catch (e) { setErr(String(e)); setEmb({ busy: false, data: null }); }
  }

  return (
    <div>
      <div className="section-head">
        <div className="kicker">TEIL 05</div>
        <h2>Über das einfache RAG hinaus – an echten Daten ausprobieren</h2>
        <p>
          Das einfache RAG (Frage → Ähnlichkeitssuche) ist nur der Anfang. Hier probierst du
          Verbesserungen <b>direkt an deinen Dokumenten</b> aus – und siehst jeweils die <b>echte
          Antwort des Modells</b> dazu, nicht nur die Treffer.
        </p>
      </div>

      {empty && (
        <Banner kind="error">
          Die Wissensbasis ist leer – diese Experimente brauchen Daten. Bitte zuerst in{" "}
          <a onClick={() => goTo(1)} style={{ cursor: "pointer" }}>Teil 02</a> Dokumente hinzufügen.
        </Banner>
      )}

      <div className="card">
        <h3>Deine Testfrage</h3>
        <p className="hint">Diese Frage wird in allen Experimenten unten verwendet.</p>
        <textarea rows={2} value={query} onChange={(e) => setQuery(e.target.value)} />
        {err && <Banner kind="error">{err}</Banner>}
      </div>

      {/* Alle Strategien auf einmal */}
      <div className="card" style={{ marginTop: 18, borderColor: "var(--gold)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div className="mono" style={{ color: "var(--gold)", fontSize: 12, fontWeight: 600 }}>GESAMTVERGLEICH</div>
            <h3 style={{ margin: "4px 0 6px" }}>Alle Strategien – die Antworten nebeneinander</h3>
            <p className="hint" style={{ margin: 0 }}>
              Führt alle vier Ansätze gleichzeitig aus und zeigt, wie sich die Antwort des Modells je
              nach Strategie verändert. Ideal zum direkten Vergleichen.
            </p>
          </div>
          <button className="btn" onClick={runAll} disabled={combo.busy || empty}>
            {combo.busy ? <Spinner /> : ""}Alle Strategien ausführen
          </button>
        </div>
        {(combo.items || combo.busy) && (
          <div className="grid two" style={{ marginTop: 16 }}>
            {combo.items
              ? combo.items.map((it, i) => <AnswerCol key={it.label} title={it.label} subtitle={it.sub} data={it.resp} highlight={i > 0} />)
              : [0, 1, 2, 3].map((i) => <AnswerCol key={i} title="…" data={null} />)}
          </div>
        )}
      </div>

      {/* 1 · Reranking */}
      <Experiment num="EXPERIMENT 1" title="Nachsortieren (Reranking)"
        plain="Ein zweites, spezialisiertes Modell prüft die Treffer noch einmal und sortiert sie nach echter Relevanz. Vergleiche Treffer und Antwort vorher/nachher."
        onRun={runRerank} busy={rr.busy} disabled={empty}>
        {(rr.base || rr.reranked || rr.busy) && (
          <div className="grid two" style={{ marginTop: 16 }}>
            <AnswerCol title="Vorher · nur Ähnlichkeit" data={rr.base} />
            <AnswerCol title={`Nachher · neu sortiert`} subtitle={config.rerank_model} data={rr.reranked} highlight />
          </div>
        )}
      </Experiment>

      {/* 2 · Query Rewriting */}
      <Experiment num="EXPERIMENT 2" title="Frage verbessern (Query-Rewriting)"
        plain="Das Modell formuliert deine Frage zuerst suchfreundlicher um – und sucht dann damit. Sieh, ob die Antwort dadurch besser wird."
        onRun={runRewrite} busy={rw.busy} disabled={empty}>
        {rw.rewritten && (
          <Banner kind="info"><span><b>Umformulierte Frage:</b> „{rw.rewritten}"</span></Banner>
        )}
        {(rw.base || rw.improved || rw.busy) && (
          <div className="grid two" style={{ marginTop: 8 }}>
            <AnswerCol title="Vorher · deine Frage" data={rw.base} />
            <AnswerCol title="Nachher · verbesserte Frage" data={rw.improved} highlight />
          </div>
        )}
      </Experiment>

      {/* 3 · Metadaten-Filter */}
      <Experiment num="EXPERIMENT 3" title="Gezielt suchen (Metadaten-Filter)"
        plain="Statt überall zu suchen, durchsuchen wir nur ein bestimmtes Dokument. Nützlich, wenn du weißt, wo die Antwort steht."
        onRun={runFilter} busy={flt.busy} disabled={empty || !flt.source} runLabel="Vergleichen">
        <div className="row" style={{ marginTop: 12 }}>
          <div style={{ minWidth: 280 }}>
            <label className="field">Nur in diesem Dokument suchen</label>
            <select value={flt.source} onChange={(e) => setFlt((f) => ({ ...f, source: e.target.value }))}>
              {(stats?.sources || []).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
        {(flt.all || flt.only || flt.busy) && (
          <div className="grid two" style={{ marginTop: 16 }}>
            <AnswerCol title="Alle Dokumente" data={flt.all} />
            <AnswerCol title={`Nur „${flt.source}"`} data={flt.only} highlight />
          </div>
        )}
      </Experiment>

      {/* 4 · Embedding-Vergleich (Ranking-Insight) */}
      <Experiment num="EXPERIMENT 4" title="Anderes Textverständnis (Embedding-Modell)"
        plain="Zwei Modelle verstehen Texte unterschiedlich und reihen dieselben Kandidaten anders. Hier geht es um die Trefferreihenfolge – Frage und Texte werden für jedes Modell frisch verglichen."
        onRun={runEmb} busy={emb.busy} disabled={empty} runLabel="Vergleichen">
        {(emb.data || emb.busy) && (
          <div className="grid two" style={{ marginTop: 16 }}>
            {emb.data ? emb.data.models.map((m, idx) => (
              <ResultCol key={m} title={m} subtitle={idx === 0 ? "Standardmodell" : "Alternativmodell"}
                items={emb.data.rankings[m]} highlight={idx === 1} />
            )) : (<><ResultCol items={null} title="…" /><ResultCol items={null} title="…" /></>)}
          </div>
        )}
      </Experiment>

      <div className="card" style={{ marginTop: 18 }}>
        <h3>Und noch mehr</h3>
        <div className="concept-grid">
          <div className="concept">
            <div className="tag">Hybrid-Suche</div>
            <h4>Bedeutung + exakte Wörter</h4>
            <p>Die Ähnlichkeitssuche mit klassischer Stichwortsuche kombinieren – stark bei exakten Namen, Codes oder Zahlen.</p>
          </div>
          <div className="concept">
            <div className="tag">Agentic RAG</div>
            <h4>Mehrmals & schlauer suchen</h4>
            <p>Ein Agent entscheidet selbst, ob und wie oft er sucht, prüft Zwischenergebnisse und kombiniert mehrere Werkzeuge.</p>
          </div>
        </div>
        <Banner kind="info">
          <span>Tiefer einsteigen? Das ausführliche RAG-Tutorial findest du auf{" "}
            <a href={config.tutorial_url} target="_blank" rel="noreferrer">building-agents.dev → Tutorials → RAG</a>.</span>
        </Banner>
      </div>
    </div>
  );
}
