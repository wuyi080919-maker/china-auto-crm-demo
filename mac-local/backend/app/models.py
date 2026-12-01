from datetime import datetime, date
from sqlalchemy import String, Integer, Date, DateTime, ForeignKey, Text, Float, Boolean, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .database import Base

class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    session_version: Mapped[int] = mapped_column(Integer, default=0)
    role: Mapped[str] = mapped_column(String(20), default="sales")
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

class Customer(Base):
    __tablename__ = "customers"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_code: Mapped[str] = mapped_column(String(30), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120), default="")
    social_followers: Mapped[str] = mapped_column(String(120), default="")
    original_phone: Mapped[str] = mapped_column(String(80), default="")
    phone_e164: Mapped[str] = mapped_column(String(30), index=True)
    additional_phones: Mapped[list] = mapped_column(JSON, default=list)
    removed_phones: Mapped[list] = mapped_column(JSON, default=list)
    country: Mapped[str] = mapped_column(String(80), default="待核实")
    country_code: Mapped[str] = mapped_column(String(8), default="")
    city: Mapped[str] = mapped_column(String(100), default="")
    source: Mapped[str] = mapped_column(String(50), default="手动录入")
    source_id: Mapped[str] = mapped_column(String(120), default="")
    source_url: Mapped[str] = mapped_column(Text, default="")
    source_2: Mapped[str] = mapped_column(String(50), default="")
    source_id_2: Mapped[str] = mapped_column(String(120), default="")
    source_3: Mapped[str] = mapped_column(String(50), default="")
    source_id_3: Mapped[str] = mapped_column(String(120), default="")
    language: Mapped[str] = mapped_column(String(40), default="")
    customer_type: Mapped[str] = mapped_column(String(60), default="待分类")
    status: Mapped[str] = mapped_column(String(40), default="待开发")
    followup_stage: Mapped[int] = mapped_column(Integer, default=0)
    followup_notes: Mapped[str] = mapped_column(Text, default="")
    priority_contact_count: Mapped[int] = mapped_column(Integer, default=0)
    social_interaction_count: Mapped[int] = mapped_column(Integer, default=0)
    notes: Mapped[str] = mapped_column(Text, default="")
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    next_followup: Mapped[date | None] = mapped_column(Date, nullable=True)
    last_contacted: Mapped[date | None] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    demands = relationship("Demand", back_populates="customer", cascade="all, delete-orphan")
    quotes = relationship("Quote", back_populates="customer", cascade="all, delete-orphan")
    interactions = relationship("Interaction", back_populates="customer", cascade="all, delete-orphan")

class Demand(Base):
    __tablename__ = "demands"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"))
    brand: Mapped[str] = mapped_column(String(80), default="")
    model: Mapped[str] = mapped_column(String(120))
    trim: Mapped[str] = mapped_column(String(120), default="")
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    budget_usd: Mapped[float | None] = mapped_column(Float, nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    customer = relationship("Customer", back_populates="demands")

class Quote(Base):
    __tablename__ = "quotes"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"))
    quote_no: Mapped[str] = mapped_column(String(40), unique=True)
    vehicle: Mapped[str] = mapped_column(String(160))
    color: Mapped[str] = mapped_column(String(80), default="")
    configuration: Mapped[str] = mapped_column(String(160), default="")
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    unit_price_usd: Mapped[float] = mapped_column(Float)
    trade_term: Mapped[str] = mapped_column(String(20), default="FOB")
    status: Mapped[str] = mapped_column(String(30), default="草稿")
    valid_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    customer = relationship("Customer", back_populates="quotes")

class Interaction(Base):
    __tablename__ = "interactions"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"))
    channel: Mapped[str] = mapped_column(String(40), default="WhatsApp")
    content: Mapped[str] = mapped_column(Text)
    result: Mapped[str] = mapped_column(String(120), default="")
    next_action: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    customer = relationship("Customer", back_populates="interactions")

class ActivityEvent(Base):
    __tablename__ = "activity_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(Integer, index=True)
    user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    event_type: Mapped[str] = mapped_column(String(40), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)

