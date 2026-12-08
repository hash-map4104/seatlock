from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bookings import router as bookings_router
from app.api.events import router as events_router
from app.core.config import settings
from app.db.session import get_db
from app.api.auth import router as auth_router

from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

app = FastAPI(title=settings.APP_NAME)
app.include_router(auth_router)
app.include_router(events_router)
app.include_router(bookings_router)



app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health_check(db: AsyncSession = Depends(get_db)):
    await db.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "database": "connected",
    }

app.mount("/static", StaticFiles(directory="frontend"), name="static")


@app.get("/")
async def serve_frontend():
    return FileResponse("frontend/index.html")