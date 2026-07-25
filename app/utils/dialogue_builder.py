"""Утилиты для создания объектов диалогов"""

from typing import Dict


def create_dialogue_info(dialogue: Dict) -> Dict:
    """
    Создает стандартизированный объект информации о диалоге
    
    Args:
        dialogue: Словарь с данными диалога
    
    Returns:
        Словарь с полями start, end, operation_type, summary
    """
    return {
        'start': dialogue.get('start', ''),
        'end': dialogue.get('end', ''),
        'operation_type': dialogue.get('operation_type', ''),
        'summary': dialogue.get('summary', ''),
    }


def create_dialogue_result(
    dialogue_id: int, 
    dialogue: Dict, 
    success: bool = True,
    analysis: str = None,
    error: str = None
) -> Dict:
    """
    Создает результат анализа диалога
    
    Args:
        dialogue_id: ID диалога
        dialogue: Данные диалога
        success: Успешность анализа
        analysis: Текст анализа (если успешно)
        error: Текст ошибки (если неуспешно)
    
    Returns:
        Словарь с результатом анализа
    """
    result = {
        'dialogue_id': dialogue_id,
        'success': success,
        'dialogue_info': create_dialogue_info(dialogue)
    }
    
    if success and analysis:
        result['analysis'] = analysis
    elif not success and error:
        result['error'] = error
    
    return result
