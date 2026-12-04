import datetime

from pydantic import BaseModel, ConfigDict


class SourceCreate(BaseModel):
    name: str
    base_url: str
    sitemap_url: str | None = None
    max_pages: int = 300


class SourceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    base_url: str
    sitemap_url: str | None
    enabled: bool
    max_pages: int
    last_synced_at: datetime.datetime | None
    last_sync_found: int
    last_sync_error: str | None
    recipe_count: int = 0


class SourceUpdate(BaseModel):
    name: str | None = None
    base_url: str | None = None
    sitemap_url: str | None = None
    enabled: bool | None = None
    max_pages: int | None = None


class RecipeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    source_id: int | None
    url: str
    title: str
    image_url: str | None
    dish_type: str
    course: str
    rating: str | None
    cuisine: str | None
    ingredients: list[str]
    instructions: list[str]
    prep_time_minutes: int | None
    cook_time_minutes: int | None
    total_time_minutes: int | None
    servings: str | None
    is_manual: bool = False
    link_url: str | None = None  # manual recipes only; see models.Recipe

    @staticmethod
    def from_model(recipe):
        import json

        return RecipeOut(
            id=recipe.id,
            source_id=recipe.source_id,
            url=recipe.url,
            title=recipe.title,
            image_url=recipe.image_url,
            dish_type=recipe.dish_type,
            course=recipe.course,
            rating=recipe.rating,
            cuisine=recipe.cuisine,
            ingredients=json.loads(recipe.ingredients_json or "[]"),
            instructions=json.loads(recipe.instructions_json or "[]"),
            prep_time_minutes=recipe.prep_time_minutes,
            cook_time_minutes=recipe.cook_time_minutes,
            total_time_minutes=recipe.total_time_minutes,
            servings=recipe.servings,
            is_manual=recipe.is_manual,
            link_url=recipe.link_url,
        )


class AddRecipeUrl(BaseModel):
    url: str


class RecipeManualCreate(BaseModel):
    title: str
    ingredients: list[str]
    instructions: list[str]
    servings: str | None = None
    course: str | None = None
    link_url: str | None = None


class RatingUpdate(BaseModel):
    rating: str | None = None


class ExclusionCreate(BaseModel):
    term: str


class ExclusionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    term: str
    expands_to: list[str] = []


class PantryStapleCreate(BaseModel):
    term: str


class PantryStapleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    term: str


class LeftoverCreate(BaseModel):
    term: str


class LeftoverOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    term: str


class AvgMeal(BaseModel):
    """A simple Aardappel/Groente/Vlees meal: ids from data/avg_options.json."""

    starch: str
    veg: str
    meat: str
    portions: int = 2


class WeekMenuDayOut(BaseModel):
    day_of_week: int
    recipe: RecipeOut | None
    avg: AvgMeal | None = None
    warning: str | None = None
    pinned: bool = False
    cooked: bool = False
    skip_shopping: bool = False
    # {original ingredient line: replacement text, or null = left off the
    # shopping list}. Only lines that differ from the recipe are present.
    ingredient_overrides: dict[str, str | None] = {}


class IngredientOverridesUpdate(BaseModel):
    overrides: dict[str, str | None] = {}


class DayFlagsUpdate(BaseModel):
    pinned: bool | None = None
    cooked: bool | None = None
    skip_shopping: bool | None = None


class SetDayRecipe(BaseModel):
    recipe_id: int


class RecipeSuggestion(BaseModel):
    id: int
    title: str
    dish_type: str
    course: str


class WeekMenuOut(BaseModel):
    week_start_date: datetime.date
    days: list[WeekMenuDayOut]
    course_counts: dict[str, int] = {}
    frozen: bool = False
    warnings: list[str] = []


class FreezeUpdate(BaseModel):
    frozen: bool


class GenerateMenuRequest(BaseModel):
    course_counts: dict[str, int] | None = None
    week_start_date: datetime.date | None = None


class ShoppingListItemOut(BaseModel):
    text: str
    extra_id: int | None = None  # set only for manually-added items (removable)
    section: str = "other"  # supermarket section, see data/store_sections.json


class ShoppingListOut(BaseModel):
    week_start_date: datetime.date
    items: list[ShoppingListItemOut]


class ShoppingListExtraCreate(BaseModel):
    text: str


class FrequentItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    term: str
    use_count: int


class AppSettingsOut(BaseModel):
    default_hoofdgerecht: int
    default_voorgerecht: int
    default_nagerecht: int
    background_color: str | None = None
    accent_color: str | None = None
    language: str = "en"


class AppSettingsUpdate(BaseModel):
    """Partial update: only the fields sent are changed, so the Settings
    screen can save a color the moment it is picked without also sending
    course counts that are still being edited. A color sent as null resets
    it to the default."""

    default_hoofdgerecht: int | None = None
    default_voorgerecht: int | None = None
    default_nagerecht: int | None = None
    background_color: str | None = None
    accent_color: str | None = None
    language: str | None = None


class SyncResult(BaseModel):
    source_id: int
    source_name: str
    pages_checked: int
    recipes_found: int
    recipes_updated: int = 0
    error: str | None = None
