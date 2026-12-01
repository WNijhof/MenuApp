import datetime
import json
import uuid
from urllib.parse import urlparse

import requests
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy import case
from sqlalchemy.orm import Session

from app import schemas
from app.database import get_db
from app.i18n import t
from app.models import Recipe
from app.services.categorizer import infer_course, infer_dish_type
from app.services.language_detect import detect_language
from app.services import thumbnails
from app.services.recipe_index import search_titles
from app.services.scraper import fetch_single_recipe
from app.services.settings import get_language

router = APIRouter(prefix="/api/recipes", tags=["recipes"])

VALID_RATINGS = {"like", "dislike"}
VALID_COURSES = {"voorgerecht", "hoofdgerecht", "nagerecht"}


def _clean_lines(lines: list[str]) -> list[str]:
    return [line.strip() for line in lines if line.strip()]


def _clean_link(raw: str | None, lang: str) -> str | None:
    """Normalise the optional web link of a manual recipe. A bare
    "www.site.nl/recept" gets https:// in front; anything that isn't a plain
    http(s) address is refused, since the frontend renders it as an href."""
    link = (raw or "").strip()
    if not link:
        return None
    if "://" not in link:
        link = f"https://{link}"
    parsed = urlparse(link)
    try:
        parsed.port  # raises on a malformed port, e.g. "https://a:b"
    except ValueError:
        parsed = None
    if (
        parsed is None
        or parsed.scheme not in ("http", "https")
        or not parsed.hostname
        or any(ch.isspace() for ch in link)
        or len(link) > 1000
    ):
        raise HTTPException(400, t("invalid_recipe_link", lang))
    return link


def _apply_manual_payload(recipe: Recipe, payload: schemas.RecipeManualCreate, lang: str) -> None:
    title = payload.title.strip()
    ingredients = _clean_lines(payload.ingredients)
    instructions = _clean_lines(payload.instructions)
    if not title:
        raise HTTPException(400, t("recipe_title_required", lang))
    if not ingredients:
        raise HTTPException(400, t("recipe_ingredients_required", lang))
    if payload.course is not None and payload.course not in VALID_COURSES:
        raise HTTPException(400, t("invalid_course", lang))
    link_url = _clean_link(payload.link_url, lang)

    recipe.title = title
    recipe.link_url = link_url
    recipe.ingredients_json = json.dumps(ingredients)
    recipe.instructions_json = json.dumps(instructions)
    recipe.servings = payload.servings.strip() if payload.servings else None
    recipe.dish_type = infer_dish_type(title, None, None, ingredients)
    recipe.course = payload.course or infer_course(title, None, None)
    recipe.language = detect_language(" ".join([title, *ingredients, *instructions]))


@router.get("", response_model=list[schemas.RecipeOut])
def list_recipes(course: str | None = None, rating: str | None = None, db: Session = Depends(get_db)):
    query = db.query(Recipe)
    if course:
        query = query.filter(Recipe.course == course)
    if rating:
        query = query.filter(Recipe.rating == rating)
    # Favorites (rating == "like") sort first, then alphabetically. A plain
    # `!=` comparison would misorder NULL ratings under SQL's three-valued
    # logic, so use an explicit CASE for an unambiguous 0/1 sort key.
    favorite_first = case((Recipe.rating == "like", 0), else_=1)
    recipes = query.order_by(favorite_first, Recipe.title).all()
    return [schemas.RecipeOut.from_model(r) for r in recipes]


@router.get("/search", response_model=list[schemas.RecipeSuggestion])
def search_recipes(q: str, course: str | None = None, limit: int = 8, db: Session = Depends(get_db)):
    """Type-ahead over recipe titles (served from the in-memory index, so
    it keeps up with typing). Disliked and ingredient-excluded recipes are
    left out, same as anything the menu itself would pick."""
    hits = search_titles(db, q, course=course, limit=max(1, min(limit, 20)))
    return [
        schemas.RecipeSuggestion(id=r.id, title=r.title, dish_type=r.dish_type, course=r.course)
        for r in hits
    ]


@router.get("/{recipe_id}/thumb")
def recipe_thumbnail(recipe_id: int, db: Session = Depends(get_db)):
    """Small cached WebP of the recipe photo. Until it has been generated
    (see services/thumbnails.py) fall back to the original image."""
    path = thumbnails.thumbnail_path(recipe_id)
    if path.is_file():
        return FileResponse(
            path, media_type="image/webp", headers={"Cache-Control": "public, max-age=2592000, immutable"}
        )
    image_url = db.query(Recipe.image_url).filter(Recipe.id == recipe_id).scalar()
    if not image_url:
        raise HTTPException(404, t("recipe_not_found", get_language(db)))
    thumbnails.enqueue(recipe_id, image_url)
    return RedirectResponse(image_url, status_code=307, headers={"Cache-Control": "no-store"})


@router.post("/add-url", response_model=schemas.RecipeOut)
def add_recipe_by_url(payload: schemas.AddRecipeUrl, db: Session = Depends(get_db)):
    existing = db.query(Recipe).filter(Recipe.url == payload.url).first()
    if existing:
        return schemas.RecipeOut.from_model(existing)

    lang = get_language(db)
    try:
        parsed = fetch_single_recipe(payload.url)
    except requests.RequestException as exc:
        raise HTTPException(400, t("fetch_page_failed", lang, error=exc))

    if not parsed:
        raise HTTPException(422, t("no_recipe_data_found", lang))

    recipe = Recipe(
        source_id=None,
        url=parsed["url"],
        title=parsed["title"],
        image_url=parsed["image_url"],
        dish_type=parsed["dish_type"],
        course=parsed["course"],
        cuisine=parsed["cuisine"],
        keywords=parsed["keywords"],
        language=parsed["language"],
        ingredients_json=json.dumps(parsed["ingredients"]),
        instructions_json=json.dumps(parsed["instructions"]),
        prep_time_minutes=parsed["prep_time_minutes"],
        cook_time_minutes=parsed["cook_time_minutes"],
        total_time_minutes=parsed["total_time_minutes"],
        servings=parsed["servings"],
    )
    db.add(recipe)
    db.commit()
    db.refresh(recipe)
    return schemas.RecipeOut.from_model(recipe)


@router.post("/manual", response_model=schemas.RecipeOut)
def add_manual_recipe(payload: schemas.RecipeManualCreate, db: Session = Depends(get_db)):
    lang = get_language(db)
    # No scraped page behind a hand-typed recipe, so `url` (unique + required,
    # see models.Recipe) gets a synthetic placeholder instead - never
    # rendered as a clickable link by the frontend (is_manual gates that).
    # A web page the user wants to keep with it goes in `link_url`.
    recipe = Recipe(source_id=None, url=f"manual:{uuid.uuid4()}", is_manual=True)
    _apply_manual_payload(recipe, payload, lang)
    db.add(recipe)
    db.commit()
    db.refresh(recipe)
    return schemas.RecipeOut.from_model(recipe)


@router.patch("/{recipe_id}/manual", response_model=schemas.RecipeOut)
def update_manual_recipe(recipe_id: int, payload: schemas.RecipeManualCreate, db: Session = Depends(get_db)):
    lang = get_language(db)
    recipe = db.get(Recipe, recipe_id)
    if not recipe:
        raise HTTPException(404, t("recipe_not_found", lang))
    if not recipe.is_manual:
        raise HTTPException(400, t("recipe_not_manual", lang))

    _apply_manual_payload(recipe, payload, lang)
    db.commit()
    db.refresh(recipe)
    return schemas.RecipeOut.from_model(recipe)


@router.patch("/{recipe_id}/rating", response_model=schemas.RecipeOut)
def rate_recipe(recipe_id: int, payload: schemas.RatingUpdate, db: Session = Depends(get_db)):
    recipe = db.get(Recipe, recipe_id)
    if not recipe:
        raise HTTPException(404, t("recipe_not_found", get_language(db)))
    if payload.rating is not None and payload.rating not in VALID_RATINGS:
        raise HTTPException(400, t("invalid_rating", get_language(db)))

    recipe.rating = payload.rating
    recipe.rated_at = datetime.datetime.utcnow() if payload.rating else None
    db.commit()
    db.refresh(recipe)
    return schemas.RecipeOut.from_model(recipe)


@router.delete("/{recipe_id}")
def delete_recipe(recipe_id: int, db: Session = Depends(get_db)):
    recipe = db.get(Recipe, recipe_id)
    if not recipe:
        raise HTTPException(404, t("recipe_not_found", get_language(db)))
    db.delete(recipe)
    db.commit()
    thumbnails.thumbnail_path(recipe_id).unlink(missing_ok=True)
    return {"ok": True}
