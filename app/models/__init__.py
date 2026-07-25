"""Модели данных"""

from pydantic import BaseModel


class WordExportRequest(BaseModel):
    """Запрос на экспорт в Word"""
    type: str  # 'transcript', 'dialogue', 'report'
    content: str
    filename: str


