from sqlalchemy import Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.sql import func

from app.db.session import Base


class Event(Base):
    __tablename__ = "events"

    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    venue = Column(String, nullable=False)
    event_date = Column(DateTime(timezone=True), nullable=False)


class Seat(Base):
    __tablename__ = "seats"

    id = Column(Integer, primary_key=True)
    event_id = Column(Integer, ForeignKey("events.id"), nullable=False)
    seat_number = Column(String, nullable=False)   # e.g., "A1", "A2"
    status = Column(String, default="available")   # "available" or "booked"


class Booking(Base):
    __tablename__ = "bookings"

    id = Column(Integer, primary_key=True)
    seat_id = Column(Integer, ForeignKey("seats.id"), unique=True, nullable=False)
    user_email = Column(String, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())