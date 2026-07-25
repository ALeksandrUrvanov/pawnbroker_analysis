from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from typing import List
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.requests import Request
from asyncio import Semaphore
import time
import os
import sys
import logging
import uuid
import threading
from contextlib import asynccontextmanager

app_logger = logging.getLogger("app")
app_logger.setLevel(logging.INFO)

if not app_logger.handlers:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter('%(asctime)s - %(name)s - %(levelname)s - %(message)s'))
    app_logger.addHandler(handler)

class EndpointFilter(logging.Filter):
    """Подавляет спам статичных/polling эндпоинтов."""
    def filter(self, record: logging.LogRecord) -> bool:
        msg = record.getMessage()
        return "GET /static/" not in msg and "GET /api/status/" not in msg

logging.getLogger("uvicorn.access").addFilter(EndpointFilter())

logger = logging.getLogger(__name__)

from .config import (
    MAX_FILE_SIZE,
    MAX_CONCURRENT_PROCESSING,
    AUDIO_CACHE_DIR,
    FRONTEND_STATIC_DIR,
    FRONTEND_TEMPLATES_DIR,
    SUPPORTED_AUDIO_EXTENSIONS,
)
from .models import WordExportRequest
from .services.file_validator import FileValidator
from .services.word_export import WordExportService
from .services.video_converter import VideoConverterService
from .services.video_merger import VideoMergerService

pawnbroker_processor = None
audio_pipeline_client = None
openrouter_service = None
file_validator = None

os.makedirs(AUDIO_CACHE_DIR, exist_ok=True)

processing_semaphore = Semaphore(MAX_CONCURRENT_PROCESSING)

processing_status = {}
status_lock = threading.Lock()

VIDEO_EXTENSIONS = {'.avi', '.mp4'}


class TempFileTracker:
    """Контекстный менеджер: удаляет зарегистрированные временные файлы при выходе."""

    def __init__(self):
        self.paths: list[str] = []

    def add(self, path: str):
        self.paths.append(path)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        for path in self.paths:
            if path and os.path.exists(path):
                try:
                    os.remove(path)
                    logger.debug(f"Удален временный файл: {path}")
                except OSError as e:
                    logger.warning(f"Failed to remove temp file {path}: {e}")


def _initialize_services():
    """Импорт и подготовка глобальных сервисов"""
    global pawnbroker_processor, audio_pipeline_client, openrouter_service, file_validator

    if all([pawnbroker_processor, audio_pipeline_client, openrouter_service, file_validator]):
        return

    try:
        from .audio_pipeline_client import audio_pipeline_client as _audio_pipeline_client
        from .openrouter_service import openrouter_service as _openrouter_service
        from .pawnbroker_processor import pawnbroker_processor as _pawnbroker_processor

        audio_pipeline_client = _audio_pipeline_client
        openrouter_service = _openrouter_service
        pawnbroker_processor = _pawnbroker_processor
        file_validator = FileValidator(MAX_FILE_SIZE, SUPPORTED_AUDIO_EXTENSIONS)

        if audio_pipeline_client and not audio_pipeline_client.is_ready():
            audio_pipeline_client.initialize()

        if openrouter_service and not openrouter_service.is_ready():
            logger.warning("OpenRouter API ключ не установлен")

    except (ImportError, AttributeError, RuntimeError) as e:
        logger.error(f"Критическая ошибка инициализации сервисов: {e}")
        raise


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifecycle management"""
    _initialize_services()
    logger.info("Pawnbroker Analyzer: Ready")
    
    yield
    
    logger.info("Shutting down Pawnbroker Analyzer")


app = FastAPI(
    title="Pawnbroker Analyzer",
    description="Система речевой аналитики товароведов компании «Ломбард»",
    version="1.0.0",
    lifespan=lifespan
)

app.mount("/static", StaticFiles(directory=FRONTEND_STATIC_DIR), name="static")
templates = Jinja2Templates(directory=FRONTEND_TEMPLATES_DIR)


@app.get("/")
async def home(request: Request):
    """Главная страница"""
    return templates.TemplateResponse("index.html", {"request": request})


@app.get("/api/status")
async def get_status():
    """Проверка статуса системы"""
    return {
        "status": "running",
        "version": "1.0.0",
        "processing": {
            "max_concurrent": MAX_CONCURRENT_PROCESSING,
            "max_file_size_mb": MAX_FILE_SIZE // (1024 * 1024)
        }
    }


@app.get("/api/models-status")
async def get_models_status():
    """Проверка готовности моделей"""
    try:
        pipeline_health = {}
        if audio_pipeline_client and audio_pipeline_client.is_ready():
            try:
                pipeline_health = await audio_pipeline_client.get_health()
            except Exception as e:
                logger.warning(f"Audio Pipeline health check failed: {e}")

        status = {
            "diarization_ready": pipeline_health.get("diarization_ready", False),
            "stt_ready": pipeline_health.get("stt_ready", False),
            "audio_pipeline_ready": pipeline_health.get("status") == "ready" if pipeline_health else False,
            "llm_ready": openrouter_service.is_ready() if openrouter_service else False,
            "llm_model": openrouter_service.model_label if openrouter_service else "N/A",
        }

        return status
    except (AttributeError, RuntimeError) as e:
        logger.error(f"Error checking models status: {e}")
        return {"error": str(e)}


@app.get("/api/supported-formats")
async def get_supported_formats():
    """Получение поддерживаемых форматов файлов"""
    return {
        "supported_extensions": SUPPORTED_AUDIO_EXTENSIONS,
        "max_file_size_mb": MAX_FILE_SIZE // (1024 * 1024)
    }


@app.post("/api/analyze-audio")
async def analyze_audio(
    files: List[UploadFile] = File(...),
    request_id: str = Form(None),
    priority: str = Form("low"),
):
    """Загрузка файлов → (merge + конвертация) → Audio Pipeline → LLM шаги 1-3."""
    start_time = time.time()

    if not request_id:
        request_id = str(uuid.uuid4())

    async with processing_semaphore:
        with TempFileTracker() as tracker:
            try:
                logger.info(f"Starting pawnbroker analysis: {len(files)} файл(ов)")

                total_size = 0
                for file in files:
                    content, file_size, file_extension = await file_validator.validate(file)
                    total_size += file_size

                    temp_path = os.path.join(AUDIO_CACHE_DIR, f"{uuid.uuid4()}{file_extension}")
                    with open(temp_path, 'wb') as f:
                        f.write(content)
                    tracker.add(temp_path)
                    logger.info(f"✓ Сохранен: {file.filename} ({file_size / 1024 / 1024:.1f} MB)")

                logger.info(f"✓ Все файлы загружены. Суммарный размер: {total_size / 1024 / 1024:.1f} MB")

                file_extension = os.path.splitext(tracker.paths[0])[1]

                if file_extension.lower() in VIDEO_EXTENSIONS:
                    uploaded_paths = list(tracker.paths)  # снимок: только загруженные файлы
                    if len(uploaded_paths) > 1:
                        logger.info(f"Объединяем {len(uploaded_paths)} видео файлов")
                        update_processing_status(request_id, "merging", "Объединение файлов...", 0)

                        merged_file_path = os.path.join(
                            AUDIO_CACHE_DIR,
                            f"merged_{uuid.uuid4()}{file_extension}"
                        )
                        tracker.add(merged_file_path)

                        success, message, merged_path = VideoMergerService.merge_video_files(
                            uploaded_paths,
                            merged_file_path
                        )

                        if not success:
                            raise HTTPException(
                                status_code=422,
                                detail=f"Ошибка объединения видео: {message}"
                            )

                        logger.info("✓ Видео файлы объединены")
                        video_for_conversion = merged_path
                    else:
                        video_for_conversion = tracker.paths[0]

                    logger.info("Конвертация видео в аудио")
                    update_processing_status(request_id, "video_conversion", "Конвертация видео в аудио...", 5)

                    audio_file_path = os.path.join(AUDIO_CACHE_DIR, f"{uuid.uuid4()}.mp3")
                    tracker.add(audio_file_path)

                    success, message, _ = VideoConverterService.convert_video_to_audio(
                        video_for_conversion,
                        audio_file_path
                    )

                    if not success:
                        raise HTTPException(
                            status_code=422,
                            detail=f"Ошибка конвертации видео: {message}"
                        )

                    logger.info("✓ Видео конвертировано в аудио")
                    processing_file = audio_file_path
                else:
                    logger.info(f"Загрузка аудио: {files[0].filename}")
                    processing_file = tracker.paths[0]

                result = await pawnbroker_processor.process_audio_async(
                    processing_file,
                    status_callback=lambda s, m, p: update_processing_status(request_id, s, m, p),
                    priority=priority,
                )

                # Даже при ошибке возвращаем всё, что есть (стенограмма + частичный анализ)
                if result['status'] == 'error' and not result.get('transcript'):
                    raise HTTPException(
                        status_code=422,
                        detail=f"Критическая ошибка обработки: {result.get('error', 'Unknown error')}"
                    )

                final_processing_time = time.time() - start_time
                result_status = result.get('status', 'success')
                stats = result.get('stats', {})

                if result_status == 'partial_success':
                    message = result.get('message', 'Обработка частично завершена')
                    logger.warning(f"Partial success: {message}")
                elif result_status == 'error':
                    message = result.get('message', 'Обработка завершена с ошибками')
                    logger.warning(f"Error with transcript: {message}")
                else:
                    failed = stats.get('failed_analyses', 0)
                    if failed > 0:
                        message = f"Обработано успешно ({failed} диалогов с ошибками)"
                        logger.warning(f"Success with {failed} failed dialogues")
                    else:
                        message = "Аудио обработано успешно"

                filenames = [f.filename for f in files]
                filename_display = (
                    filenames[0] if len(filenames) == 1
                    else f"{filenames[0]} + {len(filenames) - 1} еще"
                )

                response = {
                    "success": True,
                    "status": result_status,
                    "transcript": result.get('transcript', ''),
                    "dialogues": result.get('dialogues', []),
                    "dialogues_analyses": result.get('dialogues_analyses', []),
                    "final_report": result.get('final_report', ''),
                    "stats": stats,
                    "audio_info": result.get('audio_info', {}),
                    "file_info": {
                        "filename": filename_display,
                        "files_count": len(files),
                        "size": total_size,
                        "format": file_extension[1:].upper()
                    },
                    "processing_time": final_processing_time,
                    "request_id": request_id,
                    "message": message
                }

                if result.get('error'):
                    response['error'] = result.get('error')

                update_processing_status(request_id, "complete", "Готово!", 100)

                minutes = int(final_processing_time // 60)
                secs = int(final_processing_time % 60)
                time_str = f"{minutes} мин {secs} сек" if minutes > 0 else f"{secs} сек"

                logger.info(f"Pawnbroker analysis completed in {time_str}")
                logger.info("=" * 60)

                return response

            except (RuntimeError, ValueError, OSError, MemoryError) as e:
                logger.error(f"Pawnbroker analysis failed: {e}")
                update_processing_status(request_id, "error", f"Ошибка: {str(e)}", 0)
                raise HTTPException(
                    status_code=500,
                    detail=f"Внутренняя ошибка сервера: {str(e)}"
                )


@app.get("/api/ping")
async def ping():
    """Проверка доступности API"""
    return {"status": "pong"}


@app.get("/api/status/{request_id}")
async def get_processing_status(request_id: str):
    """Получение статуса обработки запроса"""
    with status_lock:
        if request_id in processing_status:
            return processing_status[request_id]
    return {"status": "unknown", "message": "Запрос не найден", "progress": 0}


@app.post("/api/get-video-info")
async def get_video_info(files: List[UploadFile] = File(...)):
    """Суммарная длительность и размер видео — для отображения перед анализом."""
    with TempFileTracker() as tracker:
        try:
            total_size = 0
            for file in files:
                content, file_size, file_extension = await file_validator.validate(file)

                if file_extension.lower() not in VIDEO_EXTENSIONS:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Файл {file.filename}: поддерживаются только форматы AVI и MP4"
                    )

                total_size += file_size
                temp_path = os.path.join(AUDIO_CACHE_DIR, f"temp_{uuid.uuid4()}{file_extension}")
                with open(temp_path, 'wb') as f:
                    f.write(content)
                tracker.add(temp_path)

            success, message, duration = VideoMergerService.get_total_duration(tracker.paths)

            if not success:
                logger.warning(f"Не удалось получить длительность: {message}")
                return {
                    "success": False,
                    "duration": None,
                    "total_size": total_size,
                    "files_count": len(files),
                    "message": message
                }

            return {
                "success": True,
                "duration": duration,
                "total_size": total_size,
                "files_count": len(files),
                "message": "OK"
            }

        except (OSError, RuntimeError, ValueError) as e:
            logger.error(f"Ошибка получения информации о видео: {e}")
            raise HTTPException(
                status_code=500,
                detail=f"Ошибка сервера: {str(e)}"
            )


def update_processing_status(request_id: str, status: str, message: str, progress: int):
    """Обновление статуса обработки"""
    with status_lock:
        processing_status[request_id] = {
            "status": status,
            "message": message,
            "progress": progress
        }


@app.get("/api/version")
async def get_version():
    """Получение версии API"""
    return {
        "version": "1.0.0",
        "name": "Pawnbroker Analyzer",
        "description": "Система речевой аналитики товароведов"
    }


@app.post("/api/export-word")
async def export_to_word(request: WordExportRequest):
    """Экспорт в Word документ"""
    return WordExportService.export(request.type, request.content, request.filename)
