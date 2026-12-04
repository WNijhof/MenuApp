import re

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import schemas
from app.database import get_db
from app.i18n import t
from app.services.menu_generator import DAYS_PER_WEEK
from app.services.settings import get_or_create_settings

router = APIRouter(prefix="/api/settings", tags=["settings"])

_HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
SUPPORTED_LANGUAGES = {"en", "nl"}
COUNT_FIELDS = ("default_hoofdgerecht", "default_voorgerecht", "default_nagerecht")


def _validate_hex_color(value: str | None, field_key: str, lang: str):
    if value is not None and not _HEX_COLOR_RE.match(value):
        raise HTTPException(400, t("invalid_hex_color", lang, field=t(field_key, lang)))


@router.get("", response_model=schemas.AppSettingsOut)
def get_settings(db: Session = Depends(get_db)):
    return get_or_create_settings(db)


@router.put("", response_model=schemas.AppSettingsOut)
def update_settings(payload: schemas.AppSettingsUpdate, db: Session = Depends(get_db)):
    # Only the fields that were sent change (see AppSettingsUpdate).
    sent = payload.model_fields_set
    settings = get_or_create_settings(db)

    # Validate (and speak) in the language the user is switching to, since
    # by the time this request fires the frontend has already applied it.
    if payload.language is not None:
        lang = payload.language if payload.language in SUPPORTED_LANGUAGES else "en"
    else:
        lang = settings.language

    # Unsent counts keep their stored value; the total is checked over all three.
    counts = {}
    for field in COUNT_FIELDS:
        value = getattr(payload, field)
        counts[field] = value if value is not None else getattr(settings, field)
    if any(v < 0 for v in counts.values()):
        raise HTTPException(400, t("course_counts_negative", lang))
    total = sum(counts.values())
    if total > DAYS_PER_WEEK:
        raise HTTPException(400, t("course_counts_too_high", lang, max=DAYS_PER_WEEK, total=total))
    _validate_hex_color(payload.background_color, "field_background_color", lang)
    _validate_hex_color(payload.accent_color, "field_accent_color", lang)

    for field, value in counts.items():
        setattr(settings, field, value)
    if "background_color" in sent:
        settings.background_color = payload.background_color
    if "accent_color" in sent:
        settings.accent_color = payload.accent_color
    settings.language = lang
    db.commit()
    db.refresh(settings)
    return settings
