"""Объединение видео файлов и получение их суммарной длительности через FFmpeg."""

import logging
import os
import subprocess
import uuid
from typing import List, Tuple, Optional

logger = logging.getLogger(__name__)


class VideoMergerService:

    @staticmethod
    def merge_video_files(video_paths: List[str], output_path: Optional[str] = None) -> Tuple[bool, str, Optional[str]]:
        """Объединяет видео через concat demuxer. Возвращает (success, message, merged_path)."""
        filelist_path = None
        try:
            if not video_paths:
                return False, "Список файлов пуст", None
            if len(video_paths) == 1:
                return True, "Один файл — объединение не нужно", video_paths[0]

            for path in video_paths:
                if not os.path.exists(path):
                    return False, f"Файл не найден: {path}", None

            if output_path is None:
                output_path = os.path.join(os.path.dirname(video_paths[0]), f"merged_{uuid.uuid4()}.avi")

            # Временный filelist.txt для FFmpeg concat
            filelist_path = os.path.join(os.path.dirname(output_path), f"filelist_{uuid.uuid4()}.txt")
            with open(filelist_path, 'w', encoding='utf-8') as f:
                for p in video_paths:
                    f.write(f"file '{p.replace(chr(39), chr(39) + chr(92) + chr(39) + chr(39))}'\n")

            logger.info(f"Объединяем {len(video_paths)} файлов → {output_path}")

            # -c copy: без перекодирования (быстро)
            result = subprocess.run(
                ['ffmpeg', '-f', 'concat', '-safe', '0', '-i', filelist_path, '-c', 'copy', '-y', output_path],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=1200,  # 20 мин
            )

            if result.returncode != 0:
                err = result.stderr.decode('utf-8', errors='ignore')
                logger.error(f"FFmpeg merge: {err}")
                return False, f"Ошибка FFmpeg: {err[:200]}", None

            if not os.path.exists(output_path):
                return False, "Объединённый файл не создан", None

            logger.info(f"✓ Объединено ({os.path.getsize(output_path) / 1024 / 1024:.1f} MB)")
            return True, "OK", output_path

        except subprocess.TimeoutExpired:
            return False, "Timeout объединения (>20 мин)", None
        except (OSError, ValueError, UnicodeDecodeError) as e:
            logger.error(f"Ошибка merge: {e}")
            return False, str(e), None
        finally:
            if filelist_path and os.path.exists(filelist_path):
                try:
                    os.remove(filelist_path)
                except OSError:
                    pass

    @staticmethod
    def get_total_duration(video_paths: List[str]) -> Tuple[bool, str, Optional[float]]:
        """Суммарная длительность файлов через ffprobe. Возвращает (success, message, seconds)."""
        try:
            if not video_paths:
                return False, "Список файлов пуст", None

            total = 0.0
            for path in video_paths:
                if not os.path.exists(path):
                    return False, f"Файл не найден: {path}", None

                result = subprocess.run(
                    ['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
                     '-of', 'default=noprint_wrappers=1:nokey=1', path],
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30,
                )
                if result.returncode == 0:
                    s = result.stdout.decode('utf-8').strip()
                    if s:
                        total += float(s)

            if total == 0:
                return False, "Не удалось определить длительность", None

            logger.info(f"✓ Суммарная длительность: {total:.1f} сек")
            return True, "OK", total

        except subprocess.TimeoutExpired:
            return False, "Timeout ffprobe", None
        except (OSError, ValueError, UnicodeDecodeError) as e:
            logger.error(f"Ошибка get_total_duration: {e}")
            return False, str(e), None
