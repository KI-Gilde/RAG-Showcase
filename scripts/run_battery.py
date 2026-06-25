#!/usr/bin/env python3
"""Faehrt eine Batterie von Fragen gegen das laufende RAG-Backend und sammelt die
echten Antworten verschiedener Strategien fuer die Wow-Dokumentation."""
import json
import urllib.request

BASE = "http://localhost:8000/api"


def post(path, body, timeout=120):
    req = urllib.request.Request(
        BASE + path, data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def no_rag(query):
    """Antwort OHNE RAG – nur das blanke Modell."""
    d = post("/chat", {"messages": [{"role": "user", "content": query}], "max_tokens": 500})
    return {"answer": d.get("content"), "sources": []}


def rag(query, top_k=4, rerank=False, source_filter=None):
    d = post("/rag-chat", {"query": query, "top_k": top_k, "rerank": rerank,
                           "source_filter": source_filter, "max_tokens": 500})
    srcs = [f"{r['source']}#{r['chunk_index']}" for r in d["retrieval"]["results"]]
    return {"answer": d.get("answer"), "sources": srcs, "no_context": d.get("no_context")}


def rewrite(query):
    return post("/rewrite-query", {"query": query})["rewritten"]


# (id, frage, [modi]) – modi werden unten ausgewertet
QUESTIONS = [
    ("grounding", "Wie viele Urlaubstage bekommen Auszubildende bei der Nordwind Kaffeeroesterei?",
     ["no_rag", "rag"]),
    ("praezision", "Bei welcher Temperatur und wie lange wird der Espresso 'Sturmflut' geroestet?",
     ["no_rag", "rag"]),
    ("synthese", "Ich bestelle Kaffee fuer 30 Euro. Zahle ich Versandkosten und wie lange haelt der Kaffee ungeoeffnet?",
     ["rag"]),
    ("ehrlichkeit", "Verkauft die Nordwind Kaffeeroesterei auch Tee?",
     ["no_rag", "rag"]),
    ("filter_falsch", "Wie lange ist der Kaffee haltbar?",
     ["rag", "filter:Kunden-FAQ.md", "filter:Produktdatenblatt-Sturmflut.md"]),
    ("rewrite", "Homeoffice?",
     ["rag", "rewrite"]),
    ("koffein", "Wie viel Koffein steckt in einem Espresso und wie wird entkoffeiniert?",
     ["no_rag", "rag"]),
    ("reisekosten", "Wie viel bekomme ich pro Kilometer erstattet, wenn ich mit dem eigenen Auto fahre?",
     ["no_rag", "rag"]),
    ("rerank", "Wo soll ich den Kaffee am besten aufbewahren?",
     ["rag", "rerank"]),
]

out = []
for qid, q, modes in QUESTIONS:
    print(f"--- {qid}: {q}")
    entry = {"id": qid, "question": q, "results": {}}
    for m in modes:
        try:
            if m == "no_rag":
                entry["results"]["no_rag"] = no_rag(q)
            elif m == "rag":
                entry["results"]["rag"] = rag(q)
            elif m == "rerank":
                entry["results"]["rerank"] = rag(q, top_k=4, rerank=True)
            elif m.startswith("filter:"):
                src = m.split(":", 1)[1]
                entry["results"][f"filter:{src}"] = rag(q, source_filter=src)
            elif m == "rewrite":
                rwq = rewrite(q)
                entry["rewritten"] = rwq
                entry["results"]["rewrite"] = rag(rwq)
            print(f"    {m}: ok")
        except Exception as e:
            entry["results"][m] = {"error": str(e)}
            print(f"    {m}: FEHLER {e}")
    out.append(entry)

with open("scripts/battery_results.json", "w") as f:
    json.dump(out, f, ensure_ascii=False, indent=2)
print("\nGESCHRIEBEN: scripts/battery_results.json")
