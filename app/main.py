from fastapi import Depends, FastAPI
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bookings import router as bookings_router
from app.api.events import router as events_router
from app.core.config import settings
from app.db.session import get_db
from app.api.auth import router as auth_router

app = FastAPI(title=settings.APP_NAME)
app.include_router(auth_router)
app.include_router(events_router)
app.include_router(bookings_router)


@app.get("/health")
async def health_check(db: AsyncSession = Depends(get_db)):
    await db.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "database": "connected",
    }