"""Утилиты для работы со спикерами"""


def format_speaker_label(speaker: str) -> str:
    """
    Форматирует метку спикера для отображения
    
    Args:
        speaker: Строка вида 'SPEAKER_XX' или 'unknown'
    
    Returns:
        Отформатированная метка (например, 'Спикер 01')
    """
    if speaker == 'unknown' or not speaker:
        return 'Неизвестный'
    
    # Убираем префикс SPEAKER_ и форматируем номер
    if speaker.startswith('SPEAKER_'):
        number = speaker.replace('SPEAKER_', '')
        return f'Спикер {number}'
    
    return speaker
