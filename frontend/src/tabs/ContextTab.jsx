import React, { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { Banner, Spinner, TokenBar, Reasoning, Modal } from "../components.jsx";

const SYSTEM_TOKENS_EST = 20;

export default function ContextTab({ config, goTo }) {
  const [docs, setDocs] = useState([]); // {name, text, tokens, method}
  const [samples, setSamples] = useState([]);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([]); // {role, content, reasoning?}
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [viewDoc, setViewDoc] = useState(null);
  const fileRef = useRef();

  useEffect(() => {
    api.samples().then((d) => setSamples(d.samples)).catch(() => {});
  }, []);

  const docTokens = docs.reduce((s, d) => s + d.tokens, 0);
  const convTokens = messages.reduce((s, m) => s + Math.ceil(m.content.length / 4), 0);
  const inputTokens = Math.ceil(input.length / 4);
  const used = SYSTEM_TOKENS_EST + docTokens + convTokens + inputTokens;
  const total = config.context_window;
  const overflow = used > total;

  async function addSample(s) {
    if (docs.find((d) => d.name === s.title)) return;
    try {
      const t = await api.sampleText(s.id);
      setDocs((d) => [...d, { name: s.title, text: t.text, tokens: s.tokens, method: "Beispiel" }]);
    } catch (e) { setErr(String(e)); }
  }

  async function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true); setErr(null);
    try {
      const r = await api.extractFile(file);
      setDocs((d) => [...d, { name: r.filename, text: r.text, tokens: r.token_count, method: r.method }]);
    } catch (e) { setErr(String(e)); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  function removeDoc(name) { setDocs((d) => d.filter((x) => x.name !== name)); }

  function resetAll() {
    setDocs([]); setMessages([]); setInput(""); setErr(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function send() {
    if (!input.trim() || busy) return;
    setErr(null);
    const question = input.trim();
    const userMsg = { role: "user", content: question };
    setMessages((m) => [...m, userMsg]);
    setInput("");
    setBusy(true);

    // Kontext zusammenbauen: alle Dokumente + Frage
    const docsBlock = docs.length
      ? "Dir liegen folgende Dokumente vor:\n\n" +
        docs.map((d) => `=== ${d.name} ===\n${d.text}`).join("\n\n") + "\n\n"
      : "";
    const sysMsg = { role: "system", content: "Du bist ein hilfreicher Assistent. Antworte auf Deutsch." };
    const payload = [sysMsg, { role: "user", content: docsBlock + "Frage: " + question }];

    try {
      const r = await api.chat(payload, 700);
      if (r.overflow) {
        setMessages((m) => [...m, { role: "assistant", content: "⚠️ " + r.message, overflow: true }]);
      } else {
        setMessages((m) => [...m, { role: "assistant", content: r.content || "(leere Antwort)", reasoning: r.reasoning }]);
      }
    } catch (e) {
      setErr(String(e));
    } finally { setBusy(false); }
  }

  return (
    <div>
      <div className="section-head">
        <div className="kicker">TEIL 01</div>
        <h2>Das Kontextfenster füllt sich – bis es überläuft</h2>
        <p>
          Ein Sprachmodell kann nur eine begrenzte Menge Text gleichzeitig „im Kopf" behalten:
          sein <b>Kontextfenster</b>. Lade Dokumente in den Chat und beobachte, wie die Anzeige
          wächst. Irgendwann passt nichts mehr hinein – genau dieses Problem löst RAG.
        </p>
      </div>

      <div className="grid two">
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 style={{ margin: 0 }}>Dokumente in den Kontext laden</h3>
            <button className="btn ghost small" onClick={resetAll}
              disabled={docs.length === 0 && messages.length === 0}>↺ Zurücksetzen</button>
          </div>
          <p className="hint" style={{ marginTop: 12 }}>
            Beispiele hinzufügen oder eigene Datei (Text/PDF) hochladen.
            Tipp: Das <b>⚠️ MONSTER</b> sprengt das Fenster schon allein.
          </p>
          <div className="row" style={{ marginBottom: 12 }}>
            {samples.map((s) => (
              <button key={s.id} className="btn ghost small" onClick={() => addSample(s)}>
                + {s.title} <span className="mono">({s.tokens} T)</span>
              </button>
            ))}
          </div>
          <input ref={fileRef} type="file" accept=".txt,.md,.pdf" onChange={onFile} style={{ display: "none" }} />
          <button className="btn small" onClick={() => fileRef.current?.click()} disabled={uploading}>
            {uploading ? <Spinner /> : "↑ "} Datei hochladen (Text / PDF)
          </button>

          <div style={{ marginTop: 16 }}>
            {docs.length === 0 && <p className="muted">Noch keine Dokumente geladen.</p>}
            {docs.map((d) => (
              <div className="doc-item" key={d.name}>
                <div>
                  <div className="name clickable" title="Inhalt ansehen" onClick={() => setViewDoc(d)}>{d.name}</div>
                  <div className="muted mono">{d.method}</div>
                </div>
                <div className="row">
                  <span className="tk">{d.tokens.toLocaleString("de-DE")} Tokens</span>
                  <button className="btn ghost small" onClick={() => setViewDoc(d)}>👁 Ansehen</button>
                  <button className="btn ghost small" onClick={() => removeDoc(d.name)}>✕</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h3>Auslastung des Kontextfensters</h3>
          <p className="hint">
            System + {docs.length} Dokument(e) + Verlauf + aktuelle Eingabe
          </p>
          <TokenBar used={used} total={total} />
          <div className="token-legend" style={{ marginTop: 10 }}>
            <span>Dokumente: {docTokens.toLocaleString("de-DE")} T</span>
            <span>Verlauf: {convTokens} T</span>
            <span>Σ {used.toLocaleString("de-DE")} T</span>
          </div>
          {overflow ? (
            <Banner kind="error">
              <span>
                <b>Überlauf!</b> Der Kontext (~{used.toLocaleString("de-DE")} Tokens) ist größer als
                das Fenster ({total.toLocaleString("de-DE")} Tokens). Das Modell kann nicht mehr alles lesen.
                → In <a onClick={() => goTo(1)} style={{ cursor: "pointer" }}>Teil 02</a> lösen wir das.
              </span>
            </Banner>
          ) : used > total * 0.85 ? (
            <Banner kind="info">Fast voll – noch ein, zwei Dokumente und das Fenster läuft über.</Banner>
          ) : (
            <Banner kind="info">Noch viel Platz. Lade mehr Dokumente, um den Überlauf zu provozieren.</Banner>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <h3>Chat – mit allen Dokumenten im Kontext</h3>
        <div className="chat-log">
          {messages.length === 0 && <p className="muted">Stelle eine Frage zu den geladenen Dokumenten.</p>}
          {messages.map((m, i) => (
            <div key={i} className={`msg ${m.role}`}>
              <div className="role">{m.role === "user" ? "Du" : "Assistent"}</div>
              {m.content}
              <Reasoning text={m.reasoning} />
            </div>
          ))}
          {busy && <div className="msg assistant"><Spinner />Modell denkt nach…</div>}
        </div>
        {err && <Banner kind="error">{err}</Banner>}
        <div className="row">
          <textarea
            rows={2} placeholder="z. B. Wie viele Urlaubstage habe ich?" value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            style={{ flex: 1 }}
          />
          <button className="btn" onClick={send} disabled={busy || !input.trim()}>Senden</button>
        </div>
      </div>

      {viewDoc && (
        <Modal
          title={viewDoc.name}
          subtitle={`${viewDoc.method} · ${viewDoc.tokens.toLocaleString("de-DE")} Tokens · ${viewDoc.text.length.toLocaleString("de-DE")} Zeichen`}
          onClose={() => setViewDoc(null)}
        >
          {viewDoc.text}
        </Modal>
      )}
    </div>
  );
}
