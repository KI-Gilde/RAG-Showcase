/goal ich möchte für einen Showcase Termin eine Demoanwendung für ein RAG haben. Ich möchte folgendes zeigen:
  ein Sprachmodell hat ein gewissen Kontextfenster. Das können wir füllen, aber es hat seine Grenzen. Damit können
  wir keine großen Mengen an Dokumenten in einen Chat laden. Hierzu brauche ich einen Chat, bei dem ich Dokumente
  hochladen kann. Text und PDFs. Alles, auch die Anwendung soll in einem Docker-Stack laufen. Erstelle Dir
  selbstständig notwendige Sidecars. Wir müssen also im ersten Teil sehen können, wie unser Kontextfenster wächst
  und dann überläuft. Als zweiten Teil nehmen wir ein RAG (auf Basis von Qdrant, richte das alles ein). ich muss
  nun sehen können, wie mein Dokument in Chunks geteilt wird (nimm gerne auch zusätzlich docling als sidecar
  dafür). Es muss sichtbar sein, was mit meinem Dokument passiert. Also den Inhalt, Metadaten und die
  Repräsentation als Vektor. Im dritten Teil machen wir das Retrival. also wieder ein Chat, aber ich sehe, was aus
  dem RAG wieder als Retrival zurück kommt.
  Halte Dich beim Design an building-agents.dev. Dort findest Du bei den Tutorials auch eines über RAG. Darauf
  kannst Du ggf. verlinken. Erstelle auch einen vierten Abschnitt um zu zeigen, welche Möglichkeiten wir neben dem
  "out-of-the-Box"-RAG noch haben. Die Zielgruppe sind normale Menschen. Es muss also verständlich sein. Nutze
  als Modelle unser Backend mit dem zur Verfügung stehenden LLMs und embedding-modellen: llm.ki-gilde.de
  (sk-CCoP-gPUSA77cPTeZLQ6SA)