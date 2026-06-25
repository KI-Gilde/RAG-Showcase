# 🎯 Showcase-Fragen & Wow-Momente

Eine kuratierte Sammlung erprobter Fragen für den RAG-Showcase — mit **echten Antworten**
aus dem laufenden System und den überraschenden Erkenntnissen, die das Publikum zum
Staunen bringen.

> Alle Antworten unten wurden tatsächlich gegen das Backend (`qwen3.6-35b` + `bge-m3` + Qdrant)
> erzeugt — Datenbasis: die sechs eingebauten „Nordwind Kaffeerösterei"-Dokumente.
> Reproduzierbar über `scripts/run_battery.py`.

**Vorbereitung für den Termin:** In Teil 2 die Beispiel-Dokumente laden (oder „Alle Strategien"
in Teil 5 nutzt, was in der Wissensbasis liegt). Die Fragen funktionieren in **Teil 04 (Retrieval-Chat)**
und im **Gesamtvergleich von Teil 05**.

---

## 🏆 Die drei stärksten Wow-Momente

### 1. Das Modell erfindet ein ganzes Tee-Sortiment — RAG bleibt ehrlich
**Frage:** *„Verkauft die Nordwind Kaffeerösterei auch Tee?"*

**❌ Ohne RAG (blankes Modell):**
> „**Ja**, die Nordwind Kaffeerösterei verkauft auch Tee. Neben ihrer Spezialisierung auf
> Kaffee … führt das Unternehmen ein breites Sortiment an hochwertigen Teesorten: Schwarzer Tee,
> Grüner Tee, Weißer Tee, Kräutertees, Früchtetees, Oolong-Tee …"

**✅ Mit RAG:**
> „**Nein**, laut den bereitgestellten Quellen verkauft die Nordwind Kaffeerösterei keinen Tee.
> Die Speisekarte listet ausschließlich Kaffeespezialitäten, kalte Getränke sowie Kuchen und
> Gebäck auf. Tee wird an keiner Stelle erwähnt."

**💡 Erkenntnis:** Das Modell **halluziniert selbstbewusst** eine komplette Produktlinie inklusive
Sorten — frei erfunden. RAG verhindert das, weil es nur antwortet, was wirklich in den Dokumenten steht.
**Das ist die Kernbotschaft des gesamten Showcase.**

> **Sag im Termin:** „Die KI klingt überzeugend — aber sie hat sich das gerade komplett ausgedacht.
> Genau deshalb brauchen wir RAG: Antworten mit Quelle statt selbstbewusster Erfindungen."

---

### 2. „Diesen Kaffee gibt es nicht" — bis RAG die Röstkurve kennt
**Frage:** *„Bei welcher Temperatur und wie lange wird der Espresso 'Sturmflut' geröstet?"*

**❌ Ohne RAG:**
> „Es gibt **keinen allgemein bekannten** Espresso namens ‚Sturmflut'. Es handelt sich sehr
> wahrscheinlich um eine Eigenkreation, **ein fiktives Produkt** … oder einen **Tippfehler**.
> Warum kann ich keine genaue Temperatur und Röstzeit nennen? …"

**✅ Mit RAG:**
> „Der Espresso ‚Sturmflut' wird bei einer Endtemperatur von **218 Grad Celsius** für eine Dauer
> von **14 Minuten** geröstet [Quelle 1]."

**💡 Erkenntnis:** Ohne Wissensbasis bezweifelt das Modell sogar die Existenz des Produkts. Mit RAG
liefert es **präzise Fachdaten** — exakt aus dem Produktdatenblatt. So wird aus „kenne ich nicht" ein „weiß ich genau".

> **Sag im Termin:** „Das Modell kennt eure internen Produkte natürlich nicht. RAG macht aus dem
> Allgemeinwissen ein Werkzeug, das **eure** Daten beherrscht."

---

### 3. Selbstbewusst falsch geraten: „30 bis 35 Tage" statt 28
**Frage:** *„Wie viele Urlaubstage bekommen Auszubildende bei der Nordwind Kaffeerösterei?"*

**❌ Ohne RAG:**
> „… Typische Praxis im Handwerk/Handel: Oft werden **30 bis 35 Urlaubstage** für Auszubildende
> gewährt …" *(plausibel formuliert — aber falsch)*

**✅ Mit RAG:**
> „Auszubildende bei der Nordwind Kaffeerösterei erhalten **28 Urlaubstage** [Quelle 2]."

**💡 Erkenntnis:** Das Modell rät eine **plausible, aber falsche** Zahl. Für Laien klingt beides
gleich glaubwürdig — der Unterschied ist die belegte Quelle.

> **Sag im Termin:** „Beide Antworten klingen seriös. Nur eine ist richtig — und nur RAG kann es belegen."

---

## 📋 Weitere erprobte Fragen (mit Erkenntnis)

### 4. Präzision statt Paragraphen-Essay
**Frage:** *„Wie viel bekomme ich pro Kilometer erstattet, wenn ich mit dem eigenen Auto fahre?"*

- **Ohne RAG:** ein langer, allgemeiner Steuerrechts-Exkurs (Entfernungspauschale 30/38 Cent,
  Bundesreisekostengesetz, viele „je nach…"-Vorbehalte) — korrekt im Allgemeinen, aber nicht **eure** Regel.
- **Mit RAG:** „Wenn Sie mit dem eigenen Auto fahren, erhalten Sie **0,30 Euro pro Kilometer** erstattet [Quelle 1]."

**💡 Erkenntnis:** RAG ersetzt vage Allgemeinplätze durch die **konkrete, hauseigene** Regelung — kurz und belegt.

---

### 5. Dieselbe Frage, falsches Dokument → keine Antwort
**Frage:** *„Wie lange ist der Kaffee haltbar?"* (Teil 5, Experiment „Gezielt suchen")

| Strategie | Antwort |
|---|---|
| Standard (alle Dokumente) | „Ungeöffnet **12 Monate** haltbar … [Quelle 1]" ✅ |
| Filter auf **Kunden-FAQ** | „Die Quellen enthalten **keine Informationen** zur Haltbarkeit … kann nicht beantwortet werden." ⚠️ |
| Filter auf **Produktdatenblatt** | „Ungeöffnet **12 Monate** haltbar … [Quelle 1]" ✅ |

**💡 Erkenntnis:** Filter sind ein zweischneidiges Schwert — gezielt suchen hilft, aber im **falschen**
Dokument findet auch das beste RAG nichts. Schön sichtbarer Beleg, dass die **Auswahl der Quellen** entscheidet.

> **Sag im Termin:** „RAG ist nur so gut wie das, worin es suchen darf."

---

### 6. Reranking macht die Antwort vollständiger
**Frage:** *„Wo soll ich den Kaffee am besten aufbewahren?"* (Teil 5, Experiment „Nachsortieren")

- **Standard:** „… kühl, trocken und lichtgeschützt in einem luftdichten Behälter [Quelle 1]."
- **Mit Reranking:** „… kühl, trocken und lichtgeschützt … **Zudem: die Bohnen erst unmittelbar vor
  der Zubereitung mahlen** [Quelle 2]."

**💡 Erkenntnis:** Das Reranking verdrängt einen unpassenden Treffer (aus der Datenschutz-Info) und holt
stattdessen einen wirklich relevanten Abschnitt nach oben — die Antwort wird **vollständiger**.

---

### 7. Ehrliche Grenze bei zusammengesetzten Fragen
**Frage:** *„Ich bestelle Kaffee für 30 Euro. Zahle ich Versandkosten und wie lange hält der Kaffee ungeöffnet?"*

**Mit RAG:**
> „Ja, Sie zahlen Versandkosten … die Versandpauschale von **4,90 Euro** [Quelle 1]. Die Frage nach der
> Haltbarkeit **kann nicht beantwortet werden**, da in den bereitgestellten Quellen keine Informationen
> dazu enthalten sind …"

**💡 Erkenntnis (ehrlicher Lerneffekt):** Bei einer **doppelten** Frage holte die Suche (Top-4) die
versandrelevanten Abschnitte, **aber nicht** den Haltbarkeits-Abschnitt — also blieb der zweite Teil offen.
Das motiviert genau die Verbesserungen aus Teil 5: mehr Treffer (Top-K erhöhen) oder die Frage zerlegen
(Query-Rewriting/Agentic RAG). **Tipp:** als „Vorher/Nachher" mit höherem Top-K oder Query-Rewriting zeigen.

---

### 8. Vage Ein-Wort-Frage: „Homeoffice?"
**Frage:** *„Homeoffice?"* → umformuliert zu *„Homeoffice Definition Vorteile Nachteile rechtliche Rahmenbedingungen"*

- **Original:** knappe, korrekte Antwort (max. 3 Tage/Woche in der Verwaltung, Ausstattung von der Firma).
- **Umformuliert:** dieselbe Kernaussage, aber strukturierter (Definition / Vorteile / Nachteile / Rechtliches) —
  weist sogar aus, wozu die Quellen **nichts** sagen.

**💡 Erkenntnis (Nuance):** Query-Rewriting macht aus einem Stichwort eine vollständige Suchanfrage. Es kann
die Antwort strukturieren — aber auch „überdehnen" (fragt nach Aspekten, die gar nicht in den Daten stehen).
Gut, um zu zeigen, dass Strategien Werkzeuge mit Abwägung sind, kein Selbstläufer.

---

## 🗂️ Schnell-Spickzettel: Fragen nach Demo-Teil

| Teil | Frage | Zeigt |
|---|---|---|
| **01 Kontextfenster** | (Monster-Dokument laden, dann Frage stellen) | Überlauf — Modell kann nicht alles lesen |
| **04 Retrieval-Chat** | „Verkauft Nordwind auch Tee?" | RAG verhindert Halluzination |
| **04 Retrieval-Chat** | „Wie wird der Espresso Sturmflut geröstet?" | Präzise Fakten aus dem Dokument |
| **04 Retrieval-Chat** | „Wie viel Koffein hat ein Espresso?" | Exakt 80 mg + CO₂-Entkoffeinierung |
| **05 Gesamtvergleich** | „Wie viele Urlaubstage haben Azubis?" | Strategien nebeneinander |
| **05 Experiment Filter** | „Wie lange ist der Kaffee haltbar?" | Falsches Dokument → keine Antwort |
| **05 Experiment Reranking** | „Wo soll ich den Kaffee aufbewahren?" | Vollständigere Antwort durch Nachsortieren |

## 🎤 Dramaturgie-Empfehlung für den Termin

1. **Einstieg mit dem Schock:** Tee-Frage in Teil 04 — erst die selbstbewusste Erfindung (ggf. vorab
   in Teil 1 ohne Dokumente zeigen), dann die ehrliche RAG-Antwort. Aha-Effekt.
2. **Präzision zeigen:** Sturmflut-Röstung oder Reisekosten — „eure Daten, exakt belegt".
3. **Unter die Haube (Teil 03 Inspector):** kurz die echten Vektoren/Chunks zeigen — „das steckt dahinter".
4. **Tuning (Teil 05):** „Alle Strategien ausführen" mit einer Frage — Antworten nebeneinander,
   Unterschiede diskutieren (inkl. der ehrlichen Grenze bei Doppelfragen).

---

*Erzeugt am 2026-06-22. Antworten reproduzierbar über `scripts/run_battery.py`
(Rohdaten in `scripts/battery_results.json`).*
