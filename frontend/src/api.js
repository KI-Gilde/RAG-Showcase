const BASE = "/api";

async function jget(path) {
  const r = await fetch(BASE + path);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText);
  return r.json();
}

async function jpost(path, body) {
  const r = await fetch(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText);
  return r.json();
}

export const api = {
  config: () => jget("/config"),
  countTokens: (texts) => jpost("/count-tokens", { texts }),
  chat: (messages, max_tokens = 800) => jpost("/chat", { messages, max_tokens }),

  extractFile: async (file) => {
    const fd = new FormData();
    fd.append("file", file);
    const r = await fetch(`${BASE}/extract`, { method: "POST", body: fd });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText);
    return r.json();
  },

  samples: () => jget("/samples"),
  sampleText: (doc_id) => jpost("/samples/text", { doc_id }),
  ingestSample: (doc_id, chunk_size, chunk_overlap, embed_model) =>
    jpost("/samples/ingest", { doc_id, chunk_size, chunk_overlap, embed_model }),
  listSamplePdfs: () => jget("/samples/pdf"),
  ingestSamplePdf: (filename, chunk_size, chunk_overlap, embed_model) =>
    jpost("/samples/ingest-pdf", { filename, chunk_size, chunk_overlap, embed_model }),

  ingestFile: async (file, chunk_size, chunk_overlap, embed_model) => {
    const fd = new FormData();
    fd.append("file", file);
    const qs = new URLSearchParams({ chunk_size, chunk_overlap, embed_model });
    const r = await fetch(`${BASE}/ingest?${qs}`, { method: "POST", body: fd });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText);
    return r.json();
  },

  chunkPreview: (body) => jpost("/chunk-preview", body),
  chunkIngest: (body) => jpost("/chunk-ingest", body),

  retrieve: (body) => jpost("/retrieve", body),
  ragChat: (body) => jpost("/rag-chat", body),
  rewriteQuery: (query) => jpost("/rewrite-query", { query }),
  compareEmbeddings: (query, candidate_k = 6) => jpost("/compare-embeddings", { query, candidate_k }),
  qdrantStats: () => jget("/qdrant/stats"),
  qdrantPoints: (limit = 400) => jget(`/qdrant/points?limit=${limit}`),
  qdrantReset: () => jpost("/qdrant/reset", {}),
};
