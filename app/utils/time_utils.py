"""Утилиты для работы со временем"""


def format_time(seconds: float) -> str:
    """
    Форматирует секунды в HH:MM:SS
    
    Args:
        seconds: Время в секундах
    
    Returns:
        Строка вида "01:23:45"
    """
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    return f"{h:02d}:{m:02d}:{s:02d}"


def format_timestamp_range(start: float, end: float) -> str:
    """
    Форматирует временной диапазон
    
    Args:
        start: Время начала в секундах
        end: Время окончания в секундах
    
    Returns:
        Строка вида "[01:23:45 - 01:24:30]"
    """
    return f"[{format_time(start)} - {format_time(end)}]"
