# SeatLock

A full-stack concurrent ticket-booking application built with **FastAPI**, **PostgreSQL**, **Redis**, and **Vanilla JavaScript**. Engineered to prevent double-booking race conditions under concurrent traffic using atomic distributed seat locks with automatic TTL expiration.

## Key Features
- **Atomic Seat Locking:** Uses Redis `SET NX EX` to lock seats for 10 minutes during checkout, preventing race conditions and returning `409 Conflict` on simultaneous lock attempts.
- **Live Lock Status via Redis Pipelining:** Fetches active lock ownership (`locked_by`) and remaining TTL (`lock_ttl`) for all seats in a single Redis round trip.
- **Interactive Theater UI:** Single-origin frontend served directly by FastAPI with zero build overhead, featuring a live seat map, real-time 1-second TTL countdowns, occupancy stats, ticket-stub booking management, and a live API/Redis latency console.
- **Persistent Bookings & Migrations:** Stores users, events, seats, and confirmed bookings in PostgreSQL using async **SQLAlchemy** and **Alembic** migrations.
- **JWT Authentication:** Secures booking, cancellation, and event deletion endpoints with `bcrypt` password hashing and HS256 JWT Bearer tokens.

## Tech Stack
- **Backend:** FastAPI, Uvicorn, Pydantic
- **Database:** PostgreSQL, SQLAlchemy (Async), Alembic
- **Distributed Locking / Cache:** Redis (Async + Pipelining)
- **Auth:** PyJWT, Bcrypt
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (Fetch API)
- **Infrastructure:** Docker Compose

## API Endpoints

| Method | Endpoint | Auth Required | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/` | No | Serve the interactive SeatLock web UI |
| `GET` | `/health` | No | Verify API and PostgreSQL connectivity |
| `POST` | `/auth/register` | No | Register a new user |
| `POST` | `/auth/login` | No | Authenticate and receive a JWT Bearer token |
| `GET` | `/events` | No | List all events (newest first) |
| `POST` | `/events` | No | Create an event and auto-generate seats |
| `GET` | `/events/{event_id}/seats` | No | List seats with live Redis lock ownership and remaining TTL |
| `DELETE` | `/events/{event_id}` | Yes | Delete an event, its seats, bookings, and active Redis locks |
| `POST` | `/seats/{seat_id}/lock` | Yes | Atomically lock a seat in Redis (10-min TTL) |
| `POST` | `/seats/{seat_id}/unlock` | Yes | Release an active seat lock early |
| `POST` | `/seats/{seat_id}/confirm` | Yes | Confirm a locked seat and persist the booking in PostgreSQL |
| `GET` | `/bookings/me` | Yes | List the authenticated user's confirmed bookings |
| `DELETE` | `/bookings/{booking_id}` | Yes | Cancel a booking and release the seat |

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

5. **Start the application**
   ```bash
   uvicorn app.main:app --reload --reload-dir app
   ```
   - **Web App:** `http://127.0.0.1:8000`
   - **Swagger API Docs:** `http://127.0.0.1:8000/docs`

## Testing Concurrency Locally
1. Open `http://127.0.0.1:8000`, register **User A**, create an event, and lock any available seat (turns amber with a live `10:00` countdown).
2. Open an **Incognito window** at `http://127.0.0.1:8000`, register **User B**, and select the same event—User A's seat appears locked in red.
3. Click **Attempt Lock (Test 409)** to see Redis reject the concurrent lock attempt in real time inside the **Live API & Redis Activity** console.
