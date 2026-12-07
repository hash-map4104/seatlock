from pydantic import BaseModel


class SeatLockRequest(BaseModel):
    user_email: str