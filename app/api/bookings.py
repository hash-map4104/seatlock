from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.redis import redis_client
from app.db.session import get_db
from app.models.booking import Booking, Seat, Event


router = APIRouter(tags=["Bookings"])

LOCK_TTL_SECONDS = 600  # 10 minutes


@router.post("/seats/{seat_id}/lock")
async def lock_seat(
    seat_id: int,
    current_user: str = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Seat).where(Seat.id == seat_id))
    seat = result.scalar_one_or_none()

    if not seat:
        raise HTTPException(status_code=404, detail="Seat not found")

    if seat.status == "booked":
        raise HTTPException(status_code=409, detail="Seat is already booked")

    lock_key = f"seat_lock:{seat_id}"
    is_locked = await redis_client.set(
        lock_key,
        current_user,
        nx=True,
        ex=LOCK_TTL_SECONDS,
    )

    if not is_locked:
        raise HTTPException(
            status_code=409,
            detail="Seat is currently locked by another user",
        )

    return {
        "message": "Seat locked successfully",
        "seat_id": seat_id,
        "locked_by": current_user,
        "expires_in_seconds": LOCK_TTL_SECONDS,
    }


@router.post("/seats/{seat_id}/unlock")
async def unlock_seat(
    seat_id: int,
    current_user: str = Depends(get_current_user),
):
    lock_key = f"seat_lock:{seat_id}"
    locked_by = await redis_client.get(lock_key)

    if not locked_by:
        raise HTTPException(status_code=404, detail="No active lock found for this seat")

    if locked_by != current_user:
        raise HTTPException(status_code=403, detail="You can only unlock seats you locked")

    await redis_client.delete(lock_key)

    return {
        "message": "Seat unlocked successfully",
        "seat_id": seat_id,
    }


@router.post("/seats/{seat_id}/confirm")
async def confirm_booking(
    seat_id: int,
    current_user: str = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    lock_key = f"seat_lock:{seat_id}"
    locked_by = await redis_client.get(lock_key)

    if not locked_by:
        raise HTTPException(status_code=400, detail="Seat lock expired or not found")

    if locked_by != current_user:
        raise HTTPException(status_code=403, detail="Seat is locked by another user")

    result = await db.execute(select(Seat).where(Seat.id == seat_id))
    seat = result.scalar_one_or_none()

    if not seat:
        raise HTTPException(status_code=404, detail="Seat not found")

    if seat.status == "booked":
        raise HTTPException(status_code=409, detail="Seat is already booked")

    seat.status = "booked"
    booking = Booking(seat_id=seat.id, user_email=current_user)
    db.add(booking)
    await db.commit()
    await db.refresh(booking)

    await redis_client.delete(lock_key)

    return {
        "message": "Booking confirmed!",
        "booking_id": booking.id,
        "seat_id": seat.id,
        "user_email": booking.user_email,
    }


@router.delete("/bookings/{booking_id}")
async def cancel_booking(
    booking_id: int,
    current_user: str = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Booking).where(Booking.id == booking_id))
    booking = result.scalar_one_or_none()

    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    if booking.user_email != current_user:
        raise HTTPException(status_code=403, detail="You can only cancel your own bookings")

    seat_result = await db.execute(select(Seat).where(Seat.id == booking.seat_id))
    seat = seat_result.scalar_one_or_none()
    if seat:
        seat.status = "available"

    seat_id = booking.seat_id
    await db.delete(booking)
    await db.commit()

    return {
        "message": "Booking cancelled and seat released",
        "booking_id": booking_id,
        "seat_id": seat_id,
    }

@router.get("/bookings/me")
async def list_my_bookings(
    current_user: str = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Booking, Seat, Event)
        .join(Seat, Booking.seat_id == Seat.id)
        .join(Event, Seat.event_id == Event.id)
        .where(Booking.user_email == current_user)
        .order_by(Booking.id.desc())
    )
    rows = result.all()

    return [
        {
            "booking_id": booking.id,
            "seat_id": seat.id,
            "seat_number": seat.seat_number,
            "event_id": event.id,
            "event_name": event.name,
            "venue": event.venue,
            "event_date": event.event_date,
        }
        for booking, seat, event in rows
    ]