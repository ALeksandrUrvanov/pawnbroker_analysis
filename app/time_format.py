def format_duration(seconds: float) -> str:
    total_seconds = int(round(seconds or 0))
    if total_seconds < 0:
        total_seconds = 0

    hours, remainder = divmod(total_seconds, 3600)
    minutes, secs = divmod(remainder, 60)

    if hours > 0:
        return f"{hours} ч {minutes} мин {secs} сек"
    if minutes > 0:
        return f"{minutes} мин {secs} сек"
    return f"{secs} сек"
