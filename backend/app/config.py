"""Zentrale Konfiguration des Backends (per Umgebungsvariablen steuerbar)."""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # --- LLM-Backend (OpenAI-kompatibel) ---
    llm_base_url: str = "https://llm.ki-gilde.de/v1"
    llm_api_key: str = "sk-CCoP-gPUSA77cPTeZLQ6SA"
    llm_model: str = "qwen3.6-35b"
    embed_model: str = "bge-m3"
    embed_model_alt: str = "mxbai-embed-large-v1"
    rerank_model: str = "bge-reranker-v2-m3"
    embed_dim: int = 1024

    # Kontextfenster des Modells (Tokens) – fuer die Ueberlauf-Visualisierung in Teil 1.
    context_window: int = 32768

    # --- Qdrant ---
    qdrant_url: str = "http://qdrant:6333"
    qdrant_collection: str = "rag_showcase"

    # --- docling Sidecar ---
    docling_url: str = "http://docling:5001"

    # --- Chunking-Defaults ---
    default_chunk_size: int = 220   # in Tokens
    default_chunk_overlap: int = 40  # in Tokens

    request_timeout: float = 120.0


settings = Settings()
