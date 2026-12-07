# SeatLock API

A concurrent ticket-booking backend built with **FastAPI**, **PostgreSQL**, and **Redis**. Designed to prevent double-booking race conditions using atomic distributed seat locks with automatic TTL expiration.

## Key Features
- **Atomic Seat Locking:** Uses Redis `SET NX EX` to lock seats for 10 minutes during checkout, preventing race conditions under concurrent requests.
- **Persistent Bookings:** Stores events, seats, users, and confirmed bookings in PostgreSQL via async **SQLAlchemy** and **Alembic** migrations.
- **JWT Authentication:** Secures booking and management endpoints using `bcrypt` password hashing and HS256 JWT Bearer tokens.
- **Full Lifecycle Management:** Supports event creation/deletion, seat locking/unlocking, booking confirmation, and cancellation.

## Tech Stack
- **Backend:** FastAPI, Uvicorn, Pydantic
- **Database:** PostgreSQL, SQLAlchemy (Async), Alembic
- **Caching / Locking:** Redis
- **Auth:** PyJWT, Bcrypt
- **Infrastructure:** Docker Compose

## API Endpoints

| Method | Endpoint | Auth Required | Description |
| :--- | :--- | :---: | :--- |
| `POST` | `/auth/register` | No | Register a new user |
| `POST` | `/auth/login` | No | Authenticate and receive a JWT |
| `POST` | `/events` | No | Create an event and generate seats |
| `GET` | `/events/{event_id}/seats` | No | List all seats and their statuses |
| `DELETE` | `/events/{event_id}` | Yes | Delete an event, its seats, bookings, and active locks |
| `POST` | `/seats/{seat_id}/lock` | Yes | Atomically lock a seat in Redis (10-min TTL) |
| `POST` | `/seats/{seat_id}/unlock` | Yes | Release an active seat lock early |
| `POST` | `/seats/{seat_id}/confirm` | Yes | Confirm a locked seat and persist the booking |
| `DELETE` | `/bookings/{booking_id}` | Yes | Cancel a booking and make the seat available |

## Local Setup

1. **Clone the repository**
   ```bash
   git clone [https://github.com/hash-map4104/seatlock.git](https://github.com/hash-map4104/seatlock.git)
   cd seatlock
   ```

2. **Create a `.env` file**
   ```env
   APP_NAME=SeatLock API
   DATABASE_URL=postgresql+asyncpg://admin:secretpassword@localhost:5433/seatlock
   REDIS_URL=redis://localhost:6379/0
   SECRET_KEY=your-secret-key
   ```

3. **Start PostgreSQL and Redis**
   ```bash
   docker compose up -d
   ```

4. **Install dependencies & run migrations**
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   alembic upgrade head
   ```

5. **Start the server**
   ```bash
   uvicorn app.main:app --reload --reload-dir app
   ```
   Interactive API docs will be available at `http://127.0.0.1:8000/docs`.
