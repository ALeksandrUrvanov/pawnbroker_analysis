# Pawnbroker Analyzer

Веб-сервис речевой аналитики смен товароведа: видео/аудио → транскрипт → 3-шаговый LLM-отчёт.

## Stack

- Python 3.10, FastAPI, Uvicorn, Jinja2, Bootstrap, SortableJS
- FFmpeg (видео → MP3, merge)
- Внешний Audio Pipeline (диаризация + STT) по HTTP
- OpenRouter: `anthropic/claude-sonnet-4.6`, fallback `google/gemini-3.1-pro-preview`
- python-docx (экспорт Word)
- Docker, порт `8084`

## Pipeline

1. Загрузка видео/аудио (до 10 GB суммарно).
2. Конвертация/склейка → Audio Pipeline.
3. LLM step 1: извлечение диалогов.
4. LLM step 2: проверка качества по скриптам.
5. LLM step 3: итоговый отчёт смены + Word.

## Run

```bash
pip install -r requirements.txt
export OPENROUTER_API_KEY=... AUDIO_PIPELINE_URL=http://localhost:8089
uvicorn app.api:app --host 0.0.0.0 --port 8084
```

## Config

| Variable | Required | Notes |
|----------|----------|-------|
| `OPENROUTER_API_KEY` | yes | |
| `OPENROUTER_MODEL` | no | Claude Sonnet 4.6 |
| `OPENROUTER_FALLBACK_MODEL` | no | Gemini 3.1 Pro Preview |
| `AUDIO_PIPELINE_URL` | yes | |
| `DEFAULT_PORT` | no | `8084` |

## Notes

- Нужен доступный Audio Pipeline (отдельный сервис).
- Промпты: `prompts/PROMPT_STEP_{1,2,3}_*.md`.
