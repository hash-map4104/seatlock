from datetime import datetime
from pydantic import BaseModel


class EventCreate(BaseModel):
    name: str
    venue: str
    event_date: datetime
    total_seats: int = 10  # How many seats to auto-generate


class EventResponse(BaseModel):
    id: int
    name: str
    venue: str
    event_date: datetime

    model_config = {"from_attributes": True}


class SeatResponse(BaseModel):
    id: int
    event_id: int
    seat_number: str
    status: str
    locked_by: str | None = None
    lock_ttl: int | None = None

    model_config = {"from_attributes": True}