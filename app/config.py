import os
from pathlib import Path


def _env(key: str, default=None, cast=lambda x: x):
    """Безопасное чтение env с приведением типа"""
    value = os.getenv(key)
    if value is None:
        return default
    try:
        return cast(value)
    except (ValueError, TypeError):
        return default


# Основные настройки приложения
DEFAULT_PORT = _env("DEFAULT_PORT", 8084, int)
MAX_FILE_SIZE = _env("MAX_FILE_SIZE", 10 * 1024 * 1024 * 1024, int)  # 10 GB для видео файлов
MAX_CONCURRENT_PROCESSING = _env("MAX_CONCURRENT_PROCESSING", 1, int)

# Настройки аудио и видео
SUPPORTED_AUDIO_EXTENSIONS = [".mp3", ".wav", ".aac", ".m4a", ".flac", ".ogg", ".opus", ".wma", ".avi", ".mp4"]

# Директории
BASE_DIR = Path(__file__).parent.parent
AUDIO_CACHE_DIR = BASE_DIR / "audio_cache"
FRONTEND_STATIC_DIR = BASE_DIR / "frontend" / "static"
FRONTEND_TEMPLATES_DIR = BASE_DIR / "frontend" / "templates"

# LLM: OpenRouter (Claude primary + Gemini fallback)
OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
OPENROUTER_MODEL = _env("OPENROUTER_MODEL", "anthropic/claude-sonnet-4.6")
OPENROUTER_MODEL_LABEL = "Claude Sonnet 4.6"
OPENROUTER_FALLBACK_MODEL = _env("OPENROUTER_FALLBACK_MODEL", "google/gemini-3.1-pro-preview")
OPENROUTER_FALLBACK_MODEL_LABEL = "Gemini 3.1 Pro Preview"

# Настройки audio-pipeline
AUDIO_PIPELINE_URL = _env("AUDIO_PIPELINE_URL", "http://audio-pipeline:8084")
AUDIO_PIPELINE_POLL_INTERVAL = _env("AUDIO_PIPELINE_POLL_INTERVAL", 2.0, float)
