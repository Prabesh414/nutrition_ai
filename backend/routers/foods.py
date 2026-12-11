"""Food catalogue search and personal custom food management."""
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from backend.database import FoodItem, User, get_db
from backend.schemas import CustomFoodCreate, FoodResponse
from backend.security import get_current_user, get_optional_current_user

router = APIRouter(prefix="/foods", tags=["foods"])


def _to_food_response(item: FoodItem) -> FoodResponse:
    return FoodResponse(
        id=item.id,
        name=item.name.title(),
        serving_size=item.serving_size,
        region=item.region,
        calories=item.calories,
        fat=item.fat,
        carbohydrates=item.carbohydrates,
        protein=item.protein,
        fiber=item.fiber,
        sugars=item.sugars,
        is_vegetarian=item.is_vegetarian,
        is_vegan=item.is_vegan,
        is_custom=item.user_id is not None,
    )


@router.get("", response_model=list[FoodResponse])
def search_foods(
    query: str | None = Query(None, max_length=100, description="Case-insensitive name fragment"),
    vegetarian: bool | None = Query(None),
    vegan: bool | None = Query(None),
    region: str | None = Query(None, description="Cuisine region filter e.g. South Asian, East Asian, Western, Global"),
    category: str | None = Query(None, description="Dietary category: vegan, vegetarian, non-vegetarian"),
    limit: int = Query(50, ge=1, le=200),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    """Search the catalogue. Includes the caller's custom foods when authenticated."""
    statement = db.query(FoodItem)
    if current_user is not None:
        statement = statement.filter(
            or_(FoodItem.user_id.is_(None), FoodItem.user_id == current_user.id)
        )
    else:
        statement = statement.filter(FoodItem.user_id.is_(None))

    if query and query.strip():
        # ilike escapes nothing by default, so neutralise wildcards in user input.
        term = query.strip().lower().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        statement = statement.filter(FoodItem.name.ilike(f"%{term}%", escape="\\"))

    if region and region.strip() and region.strip().lower() != "all":
        statement = statement.filter(FoodItem.region.ilike(region.strip()))

    if category:
        cat = category.strip().lower()
        if cat == "vegan":
            statement = statement.filter(FoodItem.is_vegan.is_(True))
        elif cat == "vegetarian":
            statement = statement.filter(FoodItem.is_vegetarian.is_(True))
        elif cat in {"non-vegetarian", "non_vegetarian", "nonveg", "non-veg"}:
            statement = statement.filter(FoodItem.is_vegetarian.is_(False))

    if vegetarian:
        statement = statement.filter(FoodItem.is_vegetarian.is_(True))
    if vegan:
        statement = statement.filter(FoodItem.is_vegan.is_(True))

    items = statement.order_by(FoodItem.user_id.is_(None), FoodItem.name).limit(limit).all()
    return [_to_food_response(item) for item in items]


@router.get("/custom", response_model=list[FoodResponse])
def list_custom_foods(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return all custom dishes created by the authenticated user."""
    items = (
        db.query(FoodItem)
        .filter(FoodItem.user_id == current_user.id)
        .order_by(FoodItem.id.desc())
        .all()
    )
    return [_to_food_response(item) for item in items]


@router.post("/custom", response_model=FoodResponse, status_code=status.HTTP_201_CREATED)
def create_custom_food(
    payload: CustomFoodCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Save a homemade or local dish to the user's personal catalogue."""
    is_vegan = bool(payload.is_vegan)
    is_vegetarian = bool(payload.is_vegetarian or is_vegan)

    item = FoodItem(
        user_id=current_user.id,
        name=payload.name.strip().lower(),
        serving_size=payload.serving_size.strip() or "1 serving",
        region=payload.region.strip() or "Custom",
        calories=round(payload.calories, 1),
        protein=round(payload.protein, 1),
        carbohydrates=round(payload.carbohydrates, 1),
        fat=round(payload.fat, 1),
        fiber=round(payload.fiber, 1),
        sugars=round(payload.sugars, 1),
        is_vegetarian=is_vegetarian,
        is_vegan=is_vegan,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _to_food_response(item)


@router.delete("/custom/{food_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_custom_food(
    food_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete a custom dish owned by the authenticated user."""
    item = db.query(FoodItem).filter(FoodItem.id == food_id).first()
    if item is None or item.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Custom food not found")

    db.delete(item)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
