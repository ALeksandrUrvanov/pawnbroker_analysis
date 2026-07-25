"""Валидация загруженных файлов"""

import logging
from pathlib import Path
from fastapi import HTTPException, UploadFile

logger = logging.getLogger(__name__)


class FileValidator:
    def __init__(self, max_size: int, supported_extensions: list):
        self.max_size = max_size
        self.supported_extensions = supported_extensions

    async def validate(self, file: UploadFile) -> tuple[bytes, int, str]:
        """
        Валидирует файл и читает его содержимое.

        Returns:
            tuple: (content, file_size, file_extension)
        """
        if not file.filename:
            raise HTTPException(status_code=400, detail="Имя файла не указано")

        file_extension = Path(file.filename).suffix.lower()

        if file_extension not in self.supported_extensions:
            raise HTTPException(
                status_code=400,
                detail=f"Неподдерживаемый формат файла. Разрешены: {', '.join(self.supported_extensions)}"
            )

        content = await file.read()
        file_size = len(content)

        if file_size == 0:
            raise HTTPException(status_code=400, detail="Файл пуст")

        if file_size > self.max_size:
            max_gb = self.max_size / (1024 ** 3)
            raise HTTPException(
                status_code=413,
                detail=f"Файл слишком большой. Максимальный размер: {max_gb:.0f} GB"
            )

        logger.debug(f"✓ Файл валиден: {file.filename} ({file_size / 1024 / 1024:.1f} MB)")
        return content, file_size, file_extension
