from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.redis import redis_client
from app.db.session import get_db
from app.models.booking import Booking, Event, Seat
from app.schemas.event import EventCreate, EventResponse, SeatResponse



router = APIRouter(prefix="/events", tags=["Events"])


@router.post("/", response_model=EventResponse, status_code=201)
async def create_event(payload: EventCreate, db: AsyncSession = Depends(get_db)):
    # 1. Save the new event
    event = Event(
        name=payload.name,
        venue=payload.venue,
        event_date=payload.event_date,
    )
    db.add(event)
    await db.flush()  # Gets event.id from Postgres before committing

    # 2. Auto-generate seats (S1, S2, ..., S10)
    seats = [
        Seat(event_id=event.id, seat_number=f"S{i}")
        for i in range(1, payload.total_seats + 1)
    ]
    db.add_all(seats)
    await db.commit()
    await db.refresh(event)

    return event


@router.get("/{event_id}/seats", response_model=list[SeatResponse])
async def list_event_seats(event_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Seat).where(Seat.event_id == event_id))
    seats = result.scalars().all()

    if not seats:
        raise HTTPException(status_code=404, detail="Event or seats not found")

    return seats

@router.delete("/{event_id}")
async def delete_event(
    event_id: int,
    current_user: str = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # 1. Verify the event exists
    result = await db.execute(select(Event).where(Event.id == event_id))
    event = result.scalar_one_or_none()

    if not event:
        raise HTTPException(status_code=404, detail="Event not found")

    # 2. Find all seat IDs for this event
    seat_result = await db.execute(select(Seat.id).where(Seat.event_id == event_id))
    seat_ids = seat_result.scalars().all()

    if seat_ids:
        # 3. Clear any active Redis locks for these seats
        lock_keys = [f"seat_lock:{seat_id}" for seat_id in seat_ids]
        await redis_client.delete(*lock_keys)

        # 4. Delete bookings and seats first (respecting foreign keys)
        await db.execute(delete(Booking).where(Booking.seat_id.in_(seat_ids)))
        await db.execute(delete(Seat).where(Seat.event_id == event_id))

    # 5. Delete the event
    await db.delete(event)
    await db.commit()

    return {
        "message": "Event and all associated seats/bookings deleted",
        "event_id": event_id,
    }