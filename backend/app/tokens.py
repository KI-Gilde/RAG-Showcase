"""Token-Zaehlung fuer die Kontextfenster-Visualisierung.

Hinweis: Wir verwenden tiktoken (cl100k_base) als gut nachvollziehbare Naeherung.
Der echte Tokenizer von qwen3.6 weicht leicht ab; fuer die Demo ist die
Groessenordnung entscheidend und konsistent.
"""
from __future__ import annotations

import tiktoken

_enc = tiktoken.get_encoding("cl100k_base")


def count_tokens(text: str) -> int:
    if not text:
        return 0
    return len(_enc.encode(text))


def encode(text: str) -> list[int]:
    return _enc.encode(text)


def decode(tokens: list[int]) -> str:
    return _enc.decode(tokens)
