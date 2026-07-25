"""
Процессор для анализа работы товароведов ломбарда.
3-этапный процесс:
1. Извлечение диалогов из транскрипции (LLM)
2. Проверка качества каждого диалога (LLM, параллельно)
3. Формирование отчета по смене (LLM)
"""

import logging
import time
import json
import asyncio
from typing import Dict, List, Any
from pathlib import Path

logger = logging.getLogger(__name__)

# Задержка между стартами параллельных запросов к LLM (секунды)
STEP2_TASK_DELAY_SEC = 3.0

# Глобальные сервисы
audio_pipeline_client = None
openrouter_service = None


def _get_services():
    """Ленивая инициализация сервисов"""
    global audio_pipeline_client, openrouter_service

    if audio_pipeline_client is None or openrouter_service is None:
        from . import api
        audio_pipeline_client = api.audio_pipeline_client
        openrouter_service = api.openrouter_service


class PawnbrokerProcessor:
    """Обработка аудио товароведов: транскрипция → извлечение диалогов → анализ качества → отчет"""

    def __init__(self):
        self.prompts_dir = Path(__file__).parent.parent / "prompts"
        self.prompt_step1 = self._load_prompt("PROMPT_STEP_1_EXTRACTION.md")
        self.prompt_step2 = self._load_prompt("PROMPT_STEP_2_QUALITY_CHECK.md")
        self.prompt_step3 = self._load_prompt("PROMPT_STEP_3_SHIFT_REPORT.md")

    def _load_prompt(self, filename: str) -> str:
        with open(self.prompts_dir / filename, "r", encoding="utf-8") as f:
            return f.read()

    @staticmethod
    def _format_time(seconds: float) -> str:
        minutes = int(seconds // 60)
        secs = int(seconds % 60)
        return f"{minutes} мин {secs} сек" if minutes > 0 else f"{secs} сек"

    async def process_audio_async(
        self,
        audio_path: str,
        status_callback=None,
        priority: str = "low"
    ) -> Dict:
        """Полная обработка аудио товароведа: Audio Pipeline → LLM шаги 1-3."""

        def update_status(status: str, message: str, progress: int):
            if status_callback:
                status_callback(status, message, progress)

        start_time = time.time()
        transcription_text = None
        pipeline_result = None

        try:
            _get_services()

            if not openrouter_service or not openrouter_service.is_ready():
                raise RuntimeError("OpenRouter сервис недоступен. Проверьте OPENROUTER_API_KEY.")

            # ===== ЭТАП 0: Audio Pipeline =====
            if not audio_pipeline_client.is_ready():
                logger.info("Инициализируем Audio Pipeline клиент...")
                audio_pipeline_client.initialize()
                if not audio_pipeline_client.is_ready():
                    raise RuntimeError("Audio Pipeline сервис не готов")

            from .config import AUDIO_PIPELINE_POLL_INTERVAL

            pipeline_job_id = await audio_pipeline_client.submit_job(audio_path, priority=priority)
            pipeline_result = await audio_pipeline_client.wait_for_job(
                pipeline_job_id,
                status_callback=update_status,
                poll_interval=AUDIO_PIPELINE_POLL_INTERVAL,
            )

            transcription_text = self._format_transcription(pipeline_result)
            diarization_segments = pipeline_result.get('diarization', {}).get('segments', [])
            segments_with_text = len([line for line in transcription_text.split('\n') if line.strip()])
            pipeline_time = time.time() - start_time
            logger.info(
                "Пайплайн завершен за %s: %s/%s сегментов с текстом",
                self._format_time(pipeline_time), segments_with_text, len(diarization_segments)
            )
            logger.info(
                "Отправка запроса в LLM (%s), размер текста: %s символов",
                openrouter_service.model_label, len(transcription_text)
            )

            # ===== ЭТАП 1: Извлечение диалогов =====
            update_status("step1", "Извлекаем диалоги из транскрипции...", 40)
            step1_start = time.time()
            try:
                step1_result = await self._step1_extract_dialogues(transcription_text)
                if not step1_result or not step1_result.get('success'):
                    error_msg = step1_result.get('error', 'Неизвестная ошибка') if step1_result else 'Нет ответа'
                    logger.error("Шаг 1 не выполнен: %s", error_msg)
                    return {
                        'status': 'partial_success',
                        'transcript': transcription_text,
                        'dialogues': [],
                        'dialogues_analyses': [],
                        'final_report': f"Ошибка извлечения диалогов: {error_msg}",
                        'audio_info': pipeline_result.get('audio_info', {}),
                        'error': f"Шаг 1 failed: {error_msg}",
                        'message': 'Обработка частично завершена: транскрипция получена, но анализ не выполнен'
                    }
                dialogues_data = step1_result.get('dialogues_data', {})
                dialogues = dialogues_data.get('client_dialogues', [])
                logger.info("Извлечение диалогов завершено за %s: найдено %s диалогов",
                            self._format_time(time.time() - step1_start), len(dialogues))
                if not dialogues:
                    logger.warning("Диалоги не найдены")
                    return {
                        'status': 'success',
                        'transcript': transcription_text,
                        'dialogues': [],
                        'dialogues_analyses': [],
                        'final_report': "Диалоги с клиентами не найдены в записи.",
                        'audio_info': pipeline_result.get('audio_info', {}),
                        'message': 'Обработка завершена: диалоги не найдены'
                    }
            except Exception as e:
                logger.error("Критическая ошибка на Шаге 1: %s", e)
                return {
                    'status': 'partial_success',
                    'transcript': transcription_text,
                    'dialogues': [],
                    'dialogues_analyses': [],
                    'final_report': f"Критическая ошибка извлечения диалогов: {str(e)}",
                    'audio_info': pipeline_result.get('audio_info', {}),
                    'error': f"Шаг 1 exception: {str(e)}",
                    'message': 'Обработка частично завершена: транскрипция получена, но анализ не выполнен'
                }

            # ===== ЭТАП 2: Анализ качества диалогов =====
            step2_start = time.time()
            try:
                dialogues_analyses = await self._step2_quality_check_parallel(
                    dialogues,
                    lambda current, total: update_status(
                        "step2",
                        f"Анализируем диалог {current} из {total}...",
                        50 + int(30 * current / total)
                    )
                )
                successful = sum(1 for d in dialogues_analyses if d.get('success'))
                logger.info("Анализ диалогов завершен за %s: %s успешно, %s ошибок",
                            self._format_time(time.time() - step2_start),
                            successful, len(dialogues_analyses) - successful)
            except Exception as e:
                logger.error("Критическая ошибка на Шаге 2: %s", e)
                return {
                    'status': 'partial_success',
                    'transcript': transcription_text,
                    'dialogues': dialogues,
                    'dialogues_analyses': [],
                    'final_report': f"Критическая ошибка анализа диалогов: {str(e)}",
                    'audio_info': pipeline_result.get('audio_info', {}),
                    'error': f"Шаг 2 exception: {str(e)}",
                    'message': 'Обработка частично завершена: диалоги извлечены, но анализ не выполнен'
                }

            # ===== ЭТАП 3: Финальный отчет =====
            update_status("step3", "Формируем итоговый отчет по смене...", 90)
            step3_start = time.time()
            final_report = ""
            try:
                step3_result = await self._step3_shift_report(dialogues_analyses)
                if not step3_result or not step3_result.get('success'):
                    error_msg = step3_result.get('error', 'Неизвестная ошибка') if step3_result else 'Нет ответа'
                    logger.warning("Шаг 3: %s", error_msg)
                    final_report = f"Ошибка формирования итогового отчета: {error_msg}"
                else:
                    final_report = step3_result.get('report', '')
                    logger.info("Отчет сформирован за %s: %s символов",
                                self._format_time(time.time() - step3_start), len(final_report))
            except Exception as e:
                logger.error("Критическая ошибка на Шаге 3: %s", e)
                final_report = f"Критическая ошибка формирования отчета: {str(e)}"

            # ===== РЕЗУЛЬТАТ =====
            successful_analyses = sum(1 for d in dialogues_analyses if d.get('success'))
            return {
                'status': 'success',
                'transcript': transcription_text,
                'dialogues': dialogues,
                'dialogues_analyses': dialogues_analyses,
                'final_report': final_report,
                'audio_info': pipeline_result.get('audio_info', {}),
                'processing_time': time.time() - start_time,
                'stats': {
                    'total_dialogues': len(dialogues),
                    'successful_analyses': successful_analyses,
                    'failed_analyses': len(dialogues_analyses) - successful_analyses,
                },
                'message': 'Обработка завершена успешно'
            }

        except Exception as e:
            logger.error("Критическая ошибка обработки: %s", e)
            import traceback
            logger.error(traceback.format_exc())
            if transcription_text is not None:
                return {
                    'status': 'error',
                    'transcript': transcription_text,
                    'dialogues': [],
                    'dialogues_analyses': [],
                    'final_report': f"Критическая ошибка: {str(e)}",
                    'audio_info': pipeline_result.get('audio_info', {}) if pipeline_result else {},
                    'error': str(e),
                    'message': 'Обработка завершена с ошибкой, доступна только транскрипция'
                }
            raise

    @staticmethod
    def _extract_dialogue_transcript(start_time: str, end_time: str, full_transcription: str) -> str:
        """Извлекает текст диалога из транскрипции по временным меткам."""

        def time_to_seconds(time_str: str) -> int:
            try:
                parts = time_str.split(':')
                if len(parts) == 3:
                    h, m, s = map(int, parts)
                    return h * 3600 + m * 60 + s
                elif len(parts) == 2:
                    m, s = map(int, parts)
                    return m * 60 + s
                return int(parts[0])
            except (ValueError, IndexError):
                return 0

        start_sec = time_to_seconds(start_time)
        end_sec = time_to_seconds(end_time)
        lines = []
        for line in full_transcription.split('\n'):
            line = line.strip()
            if not line or not line.startswith('['):
                continue
            try:
                time_part = line[1:line.find(']')]
                if ' - ' in time_part:
                    ls, le = time_part.split(' - ')
                    if time_to_seconds(ls.strip()) >= start_sec and time_to_seconds(le.strip()) <= end_sec:
                        lines.append(line)
            except (ValueError, IndexError):
                continue
        return '\n'.join(lines)

    @staticmethod
    def _format_transcription(pipeline_result: Dict) -> str:
        """Форматирует результат audio pipeline в текст транскрипции."""
        from .utils import format_speaker_label, format_timestamp_range

        diarization_segments = pipeline_result.get('diarization', {}).get('segments', [])
        transcription_results = pipeline_result.get('transcription_results', [])
        lines = []
        for diar_seg, trans_seg in zip(diarization_segments, transcription_results):
            text = trans_seg.get('text', '').strip()
            if not text:
                continue
            speaker_label = format_speaker_label(diar_seg.get('speaker', 'unknown'))
            time_str = format_timestamp_range(diar_seg.get('start', 0), diar_seg.get('end', 0))
            lines.append(f"{time_str} [{speaker_label}] {text}")
        return "\n".join(lines)

    async def _step1_extract_dialogues(self, transcription_text: str) -> Dict:
        """Шаг 1: Извлечение диалогов (с retry при 0 диалогах)."""
        prompt = self.prompt_step1.replace("[ТЕКСТ_ДЛЯ_АНАЛИЗА]", transcription_text)

        for attempt in range(2):
            if attempt > 0:
                logger.warning("Повторный запрос к LLM (диалогов было 0)")

            result = await openrouter_service.analyze_with_prompt(
                prompt=prompt,
                enable_thinking=False,
                max_tokens=128000,
                response_json=False,
            )

            if not result.get('success'):
                return result

            analysis = result.get('analysis', '')
            logger.info("Step 1: получен ответ длиной %s символов", len(analysis))

            json_to_parse = self._extract_json_block(analysis)
            if not json_to_parse:
                logger.warning("JSON не найден в ответе")
                return {'success': False, 'error': 'JSON не найден'}

            try:
                dialogues_data = json.loads(json_to_parse)
                total_dialogues = dialogues_data.get('total_dialogues_found', 0)
                logger.info("JSON валидный: %s диалогов", total_dialogues)

                if total_dialogues == 0 and attempt == 0:
                    logger.warning("Диалогов не найдено, повторяем запрос...")
                    continue

                dialogues = dialogues_data.get('client_dialogues', [])
                for dialogue in dialogues:
                    st, et = dialogue.get('start', ''), dialogue.get('end', '')
                    if st and et:
                        dialogue['full_transcript'] = self._extract_dialogue_transcript(st, et, transcription_text)
                        logger.debug("Диалог %s: извлечено %s символов",
                                     dialogue.get('id'), len(dialogue.get('full_transcript', '')))
                    else:
                        dialogue['full_transcript'] = ''
                        logger.warning("Диалог %s: нет временных меток", dialogue.get('id'))

                logger.info("Добавлены full_transcript для всех диалогов")
                return {'success': True, 'dialogues_data': dialogues_data}

            except json.JSONDecodeError as e:
                logger.error("Ошибка парсинга JSON: %s", e)
                logger.error("Попытка парсить: %s...", json_to_parse[:200])
                ob, cb = json_to_parse.count('{'), json_to_parse.count('}')
                if ob != cb:
                    logger.error("JSON обрезан: скобки %s/%s", ob, cb)
                    return {'success': False, 'error': f'JSON обрезан из-за лимита токенов (скобки: {ob}/{cb})'}
                return {'success': False, 'error': f'Ошибка парсинга: {e}'}
            except Exception as e:
                logger.error("Критическая ошибка извлечения JSON: %s", e)
                return {'success': False, 'error': str(e)}

        return {'success': False, 'error': 'Все попытки исчерпаны'}

    async def _step2_quality_check_parallel(
        self,
        dialogues: List[Dict],
        progress_callback=None
    ) -> List[Dict]:
        """Шаг 2: Параллельный анализ качества всех диалогов."""
        logger.info("Запуск анализа %s диалогов параллельно...", len(dialogues))

        async def analyze_one(dialogue: Dict, index: int, delay: float) -> Dict:
            from .utils.dialogue_builder import create_dialogue_result
            if delay > 0:
                await asyncio.sleep(delay)
            if progress_callback:
                progress_callback(index + 1, len(dialogues))
            dialogue_id = index + 1
            logger.info("Запуск анализа диалога #%s...", dialogue_id)
            try:
                transcript = dialogue.get('full_transcript', '')
                preliminary = dialogue.get('operation_type', 'не указан')
                prompt = self.prompt_step2.replace(
                    "[ПРЕДВАРИТЕЛЬНЫЙ_СЦЕНАРИЙ]", preliminary
                ).replace(
                    "[ТЕКСТ_ДЛЯ_АНАЛИЗА]", transcript
                )
                result = await openrouter_service.analyze_with_prompt(
                    prompt=prompt,
                    enable_thinking=True,
                    max_tokens=128000,
                    response_json=False,
                )
                if result.get('success'):
                    logger.info("Диалог #%s проанализирован", dialogue_id)
                    return create_dialogue_result(
                        dialogue_id=dialogue_id, dialogue=dialogue,
                        success=True, analysis=result.get('analysis', '')
                    )
                logger.error("Диалог #%s: %s", dialogue_id, result.get('error', 'Неизвестная ошибка'))
                return create_dialogue_result(
                    dialogue_id=dialogue_id, dialogue=dialogue,
                    success=False, error=result.get('error', 'Неизвестная ошибка')
                )
            except Exception as e:
                logger.error("Диалог #%s: исключение - %s", dialogue_id, e)
                return create_dialogue_result(
                    dialogue_id=dialogue_id, dialogue=dialogue,
                    success=False, error=f"Исключение при анализе: {str(e)}"
                )

        tasks = [analyze_one(d, i, i * STEP2_TASK_DELAY_SEC) for i, d in enumerate(dialogues)]
        results = await asyncio.gather(*tasks, return_exceptions=True)

        all_results = []
        for i, res in enumerate(results):
            if isinstance(res, Exception):
                from .utils.dialogue_builder import create_dialogue_result
                logger.error("Диалог #%s: критическое исключение - %s", i + 1, res)
                all_results.append(create_dialogue_result(
                    dialogue_id=i + 1, dialogue=dialogues[i],
                    success=False, error=f"Критическая ошибка: {str(res)}"
                ))
            elif isinstance(res, dict):
                all_results.append(res)
            else:
                from .utils.dialogue_builder import create_dialogue_result
                logger.warning("Диалог #%s: неожиданный тип результата", i + 1)
                all_results.append(create_dialogue_result(
                    dialogue_id=i + 1, dialogue=dialogues[i],
                    success=False, error="Неожиданный результат"
                ))

        ok = sum(1 for r in all_results if r.get('success'))
        logger.info("Успешно: %s, ошибки: %s", ok, len(all_results) - ok)
        return all_results

    async def _step3_shift_report(self, dialogues_analyses: List[Dict]) -> Dict:
        """Шаг 3: Итоговый отчет по смене из JSON-блоков успешных анализов."""
        successful = [d for d in dialogues_analyses if d.get('success')]
        failed = [d for d in dialogues_analyses if not d.get('success')]
        failed_ids = [str(d.get('dialogue_id')) for d in failed]

        if failed:
            logger.warning("Пропущено %s диалогов с ошибками", len(failed))
        if not successful:
            logger.error("Нет успешных анализов для формирования отчета")
            return {'success': False, 'error': 'Все диалоги завершились с ошибкой'}

        json_blocks = []
        for d in successful:
            did = d.get('dialogue_id')
            json_match = self._extract_json_block(d.get('analysis', ''))
            if json_match:
                json_blocks.append(f"Диалог #{did}:\n```json\n{json_match}\n```")

        analyses_text = "\n\n".join(json_blocks)
        if failed:
            analyses_text += f"\n\nПРИМЕЧАНИЕ: Диалоги {', '.join(failed_ids)} не были проанализированы из-за ошибок.\n"

        prompt = self.prompt_step3.replace("[ЗДЕСЬ БУДУТ JSON-БЛОКИ ИЗ КАЖДОГО ДИАЛОГА]", analyses_text)

        try:
            result = await openrouter_service.analyze_with_prompt(
                prompt=prompt,
                enable_thinking=True,
                max_tokens=128000,
                response_json=False,
            )
            if not result.get('success'):
                return result
            report_text = result.get('analysis', '')
            if failed:
                report_text += f"\n\n---\n\n**ВНИМАНИЕ:** {len(failed)} диалогов не проанализированы из-за технических ошибок (диалоги: {', '.join(failed_ids)})"
            return {'success': True, 'report': report_text}
        except Exception as e:
            logger.error("Ошибка формирования отчета: %s", e)
            return {'success': False, 'error': str(e)}

    @staticmethod
    def _extract_json_block(text: str) -> str | None:
        """Извлекает первый JSON-блок из текста."""
        if not text or not text.strip():
            return None
        if '```json' in text:
            start = text.find('```json') + 7
            end = text.find('```', start)
            if end != -1:
                return text[start:end].strip()
        if '```' in text:
            start = text.find('```') + 3
            end = text.find('```', start)
            if end != -1:
                return text[start:end].strip()
        start = text.find('{')
        end = text.rfind('}') + 1
        if start != -1 and end > start:
            return text[start:end]
        return None


pawnbroker_processor = PawnbrokerProcessor()
