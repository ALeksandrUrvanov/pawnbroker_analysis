FROM python:3.10-slim

# Системные зависимости
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libsndfile1 \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Python зависимости
COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r requirements.txt

# Код приложения
COPY app/ ./app/
COPY frontend/ ./frontend/
COPY prompts/ ./prompts/
COPY test.txt ./test.txt

# Переменные окружения
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    DEFAULT_PORT=8084

# Создаем рабочие директории
RUN mkdir -p /app/audio_cache

EXPOSE 8084

CMD ["uvicorn", "app.api:app", "--host", "0.0.0.0", "--port", "8084"]
