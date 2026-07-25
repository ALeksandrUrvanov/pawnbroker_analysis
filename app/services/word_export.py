"""Экспорт результатов анализа в Word-документ."""

import logging
import urllib.parse
import re
from io import BytesIO
from fastapi import HTTPException
from fastapi.responses import Response
from docx import Document
from docx.shared import Pt

logger = logging.getLogger(__name__)

FONT_NAME = 'Times New Roman'
FONT_SIZE = 12


class WordExportService:

    @staticmethod
    def export(content_type: str, content_data: str, filename: str) -> Response:
        """Создаёт .docx и возвращает его как FastAPI Response."""
        try:
            logger.info(f"Word export: {content_type}, {filename}")
            doc = Document()

            style = doc.styles['Normal']
            style.font.name = FONT_NAME
            style.font.size = Pt(FONT_SIZE)
            style.paragraph_format.line_spacing = 1.0
            style.paragraph_format.space_before = Pt(0)
            style.paragraph_format.space_after = Pt(0)

            title = doc.add_paragraph()
            run = title.add_run(WordExportService._get_title(content_type))
            run.font.name = FONT_NAME
            run.font.size = Pt(18)
            run.bold = True
            doc.add_paragraph(' ')

            if content_type == 'dialogue':
                content_data = WordExportService._clean_dialogue_analysis(content_data)
                WordExportService._add_dialogue_content(doc, content_data)
            elif content_type == 'report':
                content_data = WordExportService._clean_report(content_data)
                WordExportService._add_report_content(doc, content_data)
            else:
                prev_empty = False
                for line in content_data.split('\n'):
                    line = line.strip()
                    if line:
                        WordExportService._add_paragraph(doc, line)
                        prev_empty = False
                    elif not prev_empty:
                        doc.add_paragraph(' ')
                        prev_empty = True

            buf = BytesIO()
            doc.save(buf)
            buf.seek(0)

            encoded = urllib.parse.quote(f"{filename}.docx".encode('utf-8'))
            return Response(
                content=buf.getvalue(),
                media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                headers={
                    "Content-Disposition": f"attachment; filename*=UTF-8''{encoded}",
                    "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                },
            )
        except ImportError:
            raise HTTPException(status_code=500, detail="Модуль python-docx не установлен")
        except Exception as e:
            logger.error(f"Word export error: {e}")
            raise HTTPException(status_code=500, detail=f"Ошибка создания Word документа: {e}")

    @staticmethod
    def _get_title(content_type: str) -> str:
        return {'transcript': 'Стенограмма смены', 'dialogue': 'Анализ диалога',
                'report': 'Отчет по смене товароведа'}.get(content_type, 'Документ')

    @staticmethod
    def _add_paragraph(doc: Document, text: str):
        para = doc.add_paragraph()
        run = para.add_run(text)
        run.font.name = FONT_NAME
        run.font.size = Pt(FONT_SIZE)
        para.paragraph_format.space_before = Pt(0)
        para.paragraph_format.space_after = Pt(0)

    @staticmethod
    def _add_empty_paragraph(doc: Document):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)

    @staticmethod
    def _clean_dialogue_analysis(text: str) -> str:
        """Очищает анализ диалога от markdown: удаляет ЧАСТЬ 2 с JSON, **, ##, ---, нумерацию 1-3."""
        # Убираем блок ЧАСТЬ 2 с JSON
        text = re.sub(r'##\s*ЧАСТЬ\s*2:.*?```.*?```', '', text, flags=re.DOTALL | re.IGNORECASE)
        if re.search(r'##\s*ЧАСТЬ\s*2:', text, re.IGNORECASE):
            text = re.sub(r'##\s*ЧАСТЬ\s*2:.*$', '', text, flags=re.DOTALL | re.IGNORECASE)
        text = re.sub(r'```(?:json)?.*?```', '', text, flags=re.DOTALL)
        text = re.sub(r'^---+$', '', text, flags=re.MULTILINE)
        text = re.sub(r'^##\s+.*$', '', text, flags=re.MULTILINE)

        # Удаляем строки с нумерацией 1-3 целиком
        lines = [l for l in text.split('\n')
                 if not re.match(r'^\d+\.\s*(Тип\s+сценария|Результат\s+диалога|Оценка\s+по\s+этапам)', l.strip(), re.IGNORECASE)]
        text = '\n'.join(lines)

        # Убираем нумерацию перед «Критические упущения» и «Итоговый вывод»
        text = re.sub(r'^(\s*)\d+\.\s*(Критические\s+упущения|Итоговый\s+вывод)(:?\s*)',
                      r'\1\2\3', text, flags=re.MULTILINE | re.IGNORECASE)

        text = re.sub(r'\*\*([^*]+)\*\*', r'\1', text)
        text = re.sub(r'\*([^*]+)\*', r'\1', text)

        # Нормализуем: не более одной пустой строки подряд
        result, prev_empty = [], False
        for line in [l.strip() for l in text.split('\n')]:
            if not line:
                if not prev_empty:
                    result.append('')
                    prev_empty = True
            else:
                result.append(line)
                prev_empty = False
        while result and not result[0]:
            result.pop(0)
        while result and not result[-1]:
            result.pop()
        return '\n'.join(result)

    @staticmethod
    def _add_dialogue_content(doc: Document, content_data: str):
        """Форматирует этапы диалога: пустая строка перед «Этап», «Критические упущения», «Итоговый вывод»."""
        for line in content_data.split('\n'):
            s = line.strip()
            if not s:
                continue
            if s.startswith('Этап ') or s.startswith('Критические') or s.startswith('Итоговый'):
                WordExportService._add_empty_paragraph(doc)
            if s.startswith('- '):
                s = s[2:].strip()
            WordExportService._add_paragraph(doc, s)

    @staticmethod
    def _add_report_content(doc: Document, content_data: str):
        """Форматирует итоговый отчёт: пустая строка перед каждым «Диалог #»."""
        prev_empty = False
        prev_text = False
        prev_dialogue = False
        for line in content_data.split('\n'):
            s = line.strip()
            if not s:
                if not prev_empty:
                    doc.add_paragraph(' ')
                    prev_empty = True
                prev_text = False
                continue
            prev_empty = False
            if s.startswith('Диалог #'):
                if prev_dialogue or prev_text:
                    doc.add_paragraph(' ')
                WordExportService._add_paragraph(doc, s)
                prev_dialogue = True
                prev_text = False
            else:
                WordExportService._add_paragraph(doc, s)
                prev_text = True
                prev_dialogue = False

    @staticmethod
    def _clean_report(text: str) -> str:
        """Очищает итоговый отчёт от markdown: **, ---, маркеры списков."""
        text = re.sub(r'^---+$', '', text, flags=re.MULTILINE)
        text = re.sub(r'\*\*([^*]+)\*\*', r'\1', text)
        text = re.sub(r'\*([^*]+)\*', r'\1', text)
        text = re.sub(r'^-\s+', '', text, flags=re.MULTILINE)
        text = re.sub(r'^\d+\.\s+', '', text, flags=re.MULTILINE)
        text = re.sub(r'\n{3,}', '\n\n', text)
        lines = [l.strip() for l in text.split('\n')]
        while lines and not lines[0]:
            lines.pop(0)
        while lines and not lines[-1]:
            lines.pop()
        return '\n'.join(lines)
