import React, { useEffect, useState } from "react";
import { api } from "./api.js";
import ContextTab from "./tabs/ContextTab.jsx";
import IngestTab from "./tabs/IngestTab.jsx";
import InspectorTab from "./tabs/InspectorTab.jsx";
import RetrievalTab from "./tabs/RetrievalTab.jsx";
import AdvancedTab from "./tabs/AdvancedTab.jsx";
import StrategiesTab from "./tabs/StrategiesTab.jsx";

const TABS = [
  { id: 0, num: "01", title: "Das Kontextfenster", sub: "Wie es wächst – und überläuft", comp: ContextTab },
  { id: 1, num: "02", title: "Dokument → Vektor", sub: "Chunks, Metadaten, Embeddings", comp: IngestTab },
  { id: 2, num: "03", title: "Chunking-Strategien", sub: "Vier Wege, ein Dokument zu zerlegen", comp: StrategiesTab },
  { id: 3, num: "04", title: "RAG-Inspector", sub: "Echte Daten in der Vektor-DB", comp: InspectorTab },
  { id: 4, num: "05", title: "Retrieval-Chat", sub: "Was das RAG zurückliefert", comp: RetrievalTab },
  { id: 5, num: "06", title: "Über die Box hinaus", sub: "Reranking & mehr", comp: AdvancedTab },
];

export default function App() {
  const [tab, setTab] = useState(0);
  const [config, setConfig] = useState(null);
  const [err, setErr] = useState(null);
  const [resetKey, setResetKey] = useState(0);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    api.config().then(setConfig).catch((e) => setErr(String(e)));
  }, []);

  async function resetEverything() {
    if (!window.confirm("Wirklich alles zurücksetzen? Die Vektordatenbank wird vollständig geleert und der aktuelle Tab zurückgesetzt.")) return;
    setResetting(true);
    try {
      await api.qdrantReset();
      const cfg = await api.config();
      setConfig(cfg);
      setResetKey((k) => k + 1); // erzwingt Remount aller Tabs -> lokale Zustände leeren
    } catch (e) {
      setErr(String(e));
    } finally {
      setResetting(false);
    }
  }

  const Active = TABS[tab].comp;

  return (
    <div className="app">
      <header className="header">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div className="brand">
            <span className="dot" /> RAG-Showcase
          </div>
          <button className="btn ghost small" onClick={resetEverything} disabled={resetting}
            title="Vektordatenbank leeren und Ansicht zurücksetzen">
            {resetting ? "… " : "↺ "}Alles zurücksetzen
          </button>
        </div>
        <h1>
          Vom <span className="accent">Kontextfenster</span> zum <span className="accent">Retrieval</span>
        </h1>
        <p className="lead">
          Warum kann ein Sprachmodell nicht einfach „alle Dokumente" lesen? Und wie löst
          ein RAG-System dieses Problem? Vier Schritte machen es sichtbar.
        </p>
        {config && (
          <div className="meta">
            <span className="chip">LLM <b>{config.llm_model}</b></span>
            <span className="chip">Embedding <b>{config.embed_model}</b> · <b>{config.embed_dim}D</b></span>
            <span className="chip">Kontextfenster <b>{config.context_window.toLocaleString("de-DE")}</b> Tokens</span>
            <span className="chip">Vektor-DB <b>Qdrant</b></span>
            <span className="chip">PDF <b>docling</b></span>
          </div>
        )}
        {err && <div style={{ marginTop: 14 }}><div className="banner error">Backend nicht erreichbar: {err}</div></div>}
      </header>

      <nav className="tabs">
        {TABS.map((t) => (
          <div key={t.id} className={`tab ${tab === t.id ? "active" : ""}`} onClick={() => setTab(t.id)}>
            <span className="num">{t.num}</span>
            <div>
              <div className="t-title">{t.title}</div>
              <div className="t-sub">{t.sub}</div>
            </div>
          </div>
        ))}
      </nav>

      {config && <Active key={resetKey} config={config} goTo={setTab} />}

      <footer className="footer">
        Design &amp; Konzept angelehnt an{" "}
        <a href="https://building-agents.dev/de/tutorials/rag" target="_blank" rel="noreferrer">
          building-agents.dev → RAG-Tutorial
        </a>
        . Modelle: euer Backend <span className="mono">llm.ki-gilde.de</span>.
      </footer>
    </div>
  );
}
