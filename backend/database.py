"""SQLAlchemy engine, session management and ORM models.

Connection details come from `backend.config` only -- no credential is ever
embedded in source. Schema changes are managed by Alembic (see `alembic/`);
the previous ad-hoc `ALTER TABLE` helpers have been removed.
"""
from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    create_engine,
)
from sqlalchemy.orm import Mapped, declarative_base, mapped_column, relationship, sessionmaker
from sqlalchemy.sql import func

from backend.config import DATABASE_URL

_is_sqlite = DATABASE_URL.startswith("sqlite")

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if _is_sqlite else {},
    pool_pre_ping=not _is_sqlite,
    future=True,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    username: Mapped[str | None] = mapped_column(String(64), unique=True, index=True, nullable=True)
    first_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    middle_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    last_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), server_default=func.now())

    profile: Mapped["Profile | None"] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    meals: Mapped[list["MealLog"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    water_logs: Mapped[list["WaterLog"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    weight_logs: Mapped[list["WeightLog"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    custom_foods: Mapped[list["FoodItem"]] = relationship(
        back_populates="owner", cascade="all, delete-orphan"
    )
    devices: Mapped[list["WearableDevice"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    activity_samples: Mapped[list["ActivitySample"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )

    @property
    def display_name(self) -> str:
        parts = [self.first_name, self.last_name]
        return " ".join(part for part in parts if part) or self.email


class Profile(Base):
    __tablename__ = "profiles"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    age: Mapped[int] = mapped_column(Integer, default=25)
    gender: Mapped[str] = mapped_column(String(20), default="Male")
    height: Mapped[float] = mapped_column(Float, default=0.0)
    weight: Mapped[float] = mapped_column(Float, default=0.0)
    activity_level: Mapped[str] = mapped_column(String(50), default="Moderately Active")
    fitness_goal: Mapped[str] = mapped_column(String(50), default="Maintain Weight")
    dietary_preference: Mapped[str] = mapped_column(String(50), default="None")
    profile_image_url: Mapped[str] = mapped_column(String, default="")
    bmi: Mapped[float] = mapped_column(Float, default=0.0)
    bmr: Mapped[float] = mapped_column(Float, default=0.0)
    target_calories: Mapped[float] = mapped_column(Float, default=0.0)
    target_protein: Mapped[float] = mapped_column(Float, default=0.0)
    target_carbs: Mapped[float] = mapped_column(Float, default=0.0)
    target_fat: Mapped[float] = mapped_column(Float, default=0.0)
    updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    user: Mapped[User] = relationship(back_populates="profile")


class MealLog(Base):
    __tablename__ = "meal_logs"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    quantity: Mapped[float] = mapped_column(Float, default=1.0)
    meal_type: Mapped[str] = mapped_column(String(32), default="Breakfast")
    calories: Mapped[float] = mapped_column(Float, default=0.0)
    protein: Mapped[float] = mapped_column(Float, default=0.0)
    carbs: Mapped[float] = mapped_column(Float, default=0.0)
    fat: Mapped[float] = mapped_column(Float, default=0.0)
    fiber: Mapped[float] = mapped_column(Float, default=0.0)
    # Calendar day the meal counts towards. Stored explicitly because the
    # client's local date is what the dashboard reports on, and deriving it
    # from a UTC timestamp puts evening meals on the wrong day.
    log_date: Mapped[date] = mapped_column(Date, nullable=False, default=date.today, index=True)
    logged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship(back_populates="meals")

    __table_args__ = (Index("ix_meal_logs_user_date", "user_id", "log_date"),)


class WaterLog(Base):
    __tablename__ = "water_logs"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    amount_ml: Mapped[float] = mapped_column(Float, default=250.0)
    log_date: Mapped[date] = mapped_column(Date, nullable=False, default=date.today, index=True)
    logged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship(back_populates="water_logs")

    __table_args__ = (Index("ix_water_logs_user_date", "user_id", "log_date"),)


class WeightLog(Base):
    __tablename__ = "weight_logs"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    log_date: Mapped[date] = mapped_column(Date, nullable=False, default=date.today, index=True)
    note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    logged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship(back_populates="weight_logs")

    __table_args__ = (Index("ix_weight_logs_user_date", "user_id", "log_date"),)


class WearableDevice(Base):
    """A smart watch or band paired to a user.

    `is_mock` is not decoration. No vendor integration exists yet, so every
    row this app creates is a simulation; the flag keeps that visible in the
    API and the UI instead of letting synthetic data pass as measured.
    """

    __tablename__ = "wearable_devices"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    preset_key: Mapped[str] = mapped_column(String(64), nullable=False)
    vendor: Mapped[str] = mapped_column(String(64), nullable=False)
    model_name: Mapped[str] = mapped_column(String(96), nullable=False)
    is_mock: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False, index=True)
    battery_pct: Mapped[int] = mapped_column(Integer, default=100)
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    connected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship(back_populates="devices")
    samples: Mapped[list["ActivitySample"]] = relationship(
        back_populates="device", cascade="all, delete-orphan"
    )


class ActivitySample(Base):
    """One minute of telemetry streamed from a wearable.

    Scoped to a calendar day the same way `MealLog` is: the dashboard reports
    on the wearer's local day, and deriving it from a UTC timestamp puts a
    late-evening workout on the wrong day. `minute_of_day` is stored so the
    day can be rebuilt and extended without re-deriving it from the timestamp.
    """

    __tablename__ = "activity_samples"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    device_id: Mapped[int] = mapped_column(
        ForeignKey("wearable_devices.id", ondelete="CASCADE"), nullable=False
    )
    log_date: Mapped[date] = mapped_column(Date, nullable=False, default=date.today, index=True)
    minute_of_day: Mapped[int] = mapped_column(Integer, nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    activity_state: Mapped[str] = mapped_column(String(16), default="rest", nullable=False)
    heart_rate_bpm: Mapped[int] = mapped_column(Integer, default=0)
    steps: Mapped[int] = mapped_column(Integer, default=0)
    calories_burned: Mapped[float] = mapped_column(Float, default=0.0)
    distance_km: Mapped[float] = mapped_column(Float, default=0.0)
    spo2_pct: Mapped[float] = mapped_column(Float, default=97.0)

    user: Mapped[User] = relationship(back_populates="activity_samples")
    device: Mapped[WearableDevice] = relationship(back_populates="samples")

    __table_args__ = (
        Index("ix_activity_samples_user_date", "user_id", "log_date"),
        # One row per device-minute: a re-sync must update the day in place
        # rather than stacking a second copy of it on top.
        UniqueConstraint("device_id", "log_date", "minute_of_day", name="uq_activity_sample_minute"),
    )


class FoodItem(Base):
    __tablename__ = "food_items"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    serving_size: Mapped[str] = mapped_column(String(64), default="1 serving")
    region: Mapped[str] = mapped_column(String(32), default="Global")
    calories: Mapped[float] = mapped_column(Float, default=0.0)
    fat: Mapped[float] = mapped_column(Float, default=0.0)
    saturated_fats: Mapped[float] = mapped_column(Float, default=0.0)
    monounsaturated_fats: Mapped[float] = mapped_column(Float, default=0.0)
    polyunsaturated_fats: Mapped[float] = mapped_column(Float, default=0.0)
    carbohydrates: Mapped[float] = mapped_column(Float, default=0.0)
    sugars: Mapped[float] = mapped_column(Float, default=0.0)
    protein: Mapped[float] = mapped_column(Float, default=0.0)
    fiber: Mapped[float] = mapped_column(Float, default=0.0)
    is_vegetarian: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    is_vegan: Mapped[bool] = mapped_column(Boolean, default=True, index=True)

    owner: Mapped["User | None"] = relationship(back_populates="custom_foods")


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def create_tables() -> None:
    """Create any missing tables.

    Alembic owns schema evolution; this exists for tests and first-run
    bootstrapping of an empty database.
    """
    Base.metadata.create_all(bind=engine)
