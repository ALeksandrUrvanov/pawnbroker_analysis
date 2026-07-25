"""Конвертация видео в аудио (MP3 16kHz моно) через FFmpeg."""

import logging
import subprocess
import os
from pathlib import Path
from typing import Tuple, Optional

logger = logging.getLogger(__name__)


class VideoConverterService:

    @staticmethod
    def convert_video_to_audio(video_path: str, output_path: Optional[str] = None) -> Tuple[bool, str, Optional[str]]:
        """AVI/MP4 → MP3. Возвращает (success, message, audio_path)."""
        try:
            if not os.path.exists(video_path):
                return False, f"Файл не найден: {video_path}", None

            if output_path is None:
                p = Path(video_path)
                output_path = str(p.parent / f"{p.stem}.mp3")

            logger.info(f"Конвертация: {video_path} → {output_path}")

            # 16kHz моно — оптимально для речи
            result = subprocess.run(
                ['ffmpeg', '-i', video_path, '-vn', '-acodec', 'libmp3lame',
                 '-q:a', '2', '-ar', '16000', '-ac', '1', '-y', output_path],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=1200,  # 20 мин для больших файлов
            )

            if result.returncode != 0:
                err = result.stderr.decode('utf-8', errors='ignore')
                logger.error(f"FFmpeg: {err}")
                return False, f"Ошибка конвертации: {err[:500]}", None

            if not os.path.exists(output_path):
                return False, "MP3 не создан", None

            size_mb = os.path.getsize(output_path) / 1024 / 1024
            logger.info(f"✓ Аудио: {output_path} ({size_mb:.2f} MB)")
            return True, "OK", output_path

        except subprocess.TimeoutExpired:
            logger.error("FFmpeg timeout >20 мин")
            return False, "Timeout конвертации (>20 мин)", None
        except Exception as e:
            logger.error(f"Ошибка конвертации: {e}")
            return False, str(e), None
