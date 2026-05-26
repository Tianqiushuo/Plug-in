from datetime import datetime, timezone


def split_date_time_utc(dt: datetime) -> tuple[str, str]:
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc)
    return (dt.strftime("%Y-%m-%d"), dt.strftime("%H:%M"))


def excerpt_text(text: str, max_len: int = 200) -> str:
    t = text.strip()
    if len(t) <= max_len:
        return t
    return t[: max_len - 1] + "…"
