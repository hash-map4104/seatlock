// --- Application State ---
let token = localStorage.getItem("seatlock_token");
let userEmail = localStorage.getItem("seatlock_email");
let events = [];
let selectedEventId = null;
let seats = [];
let selectedSeatId = null;

// --- API Helper (attaches JWT automatically) ---
async function apiFetch(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    if (res.status === 401 && token) {
      logout();
    }
    throw new Error(data.detail || `Error ${res.status}`);
  }
  return data;
}

// --- UI Helpers ---
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function formatTTL(seconds) {
  if (!seconds || seconds <= 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

let toastTimer;
function showToast(message, type = "success") {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.className = `toast ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 3500);
}

// --- Auth ---
function renderAuthState() {
  const userBar = document.getElementById("user-bar");
  const authCard = document.getElementById("auth-card");
  const bookingsCard = document.getElementById("bookings-card");

  if (token && userEmail) {
    userBar.innerHTML = `
      <span>${escapeHtml(userEmail)}</span>
      <button id="logout-btn" class="btn secondary">Logout</button>
    `;
    document.getElementById("logout-btn").onclick = logout;
    authCard.classList.add("hidden");
    bookingsCard.classList.remove("hidden");
    loadMyBookings();
  } else {
    userBar.innerHTML = `<span class="muted">Not logged in</span>`;
    authCard.classList.remove("hidden");
    bookingsCard.classList.add("hidden");
  }
}

function logout() {
  token = null;
  userEmail = null;
  localStorage.removeItem("seatlock_token");
  localStorage.removeItem("seatlock_email");
  selectedSeatId = null;
  renderAuthState();
  renderSeats();
  showToast("Logged out");
}

document.getElementById("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const action = e.submitter?.dataset.action || "login";
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;

  try {
    if (action === "register") {
      await apiFetch("/auth/register", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      showToast("Registered! Logging you in...");
    }

    const data = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });

    token = data.access_token;
    userEmail = email;
    localStorage.setItem("seatlock_token", token);
    localStorage.setItem("seatlock_email", userEmail);
    e.target.reset();
    renderAuthState();
    renderSeats();
    showToast(`Welcome, ${email}`);
  } catch (err) {
    showToast(err.message, "error");
  }
});

// --- Events ---
async function loadEvents() {
  try {
    events = await apiFetch("/events");
    renderEvents();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function renderEvents() {
  const container = document.getElementById("events-list");
  if (!events.length) {
    container.innerHTML = `<p class="muted">No events yet. Click "+ New Event" above.</p>`;
    return;
  }

  container.innerHTML = events.map((ev) => `
    <div class="list-item ${ev.id === selectedEventId ? "active" : ""}" data-id="${ev.id}">
      <div>
        <strong>${escapeHtml(ev.name)}</strong>
        <small>${escapeHtml(ev.venue)} • ${new Date(ev.event_date).toLocaleString()}</small>
      </div>
      <button class="btn-link delete-event-btn" data-id="${ev.id}" style="color:#ef4444">Delete</button>
    </div>
  `).join("");

  container.querySelectorAll(".list-item").forEach((item) => {
    item.onclick = (e) => {
      if (e.target.classList.contains("delete-event-btn")) return;
      selectEvent(Number(item.dataset.id));
    };
  });

  container.querySelectorAll(".delete-event-btn").forEach((btn) => {
    btn.onclick = () => deleteEvent(Number(btn.dataset.id));
  });
}

async function deleteEvent(eventId) {
  if (!token) return showToast("Please log in to delete an event", "error");
  try {
    await apiFetch(`/events/${eventId}`, { method: "DELETE" });
    if (selectedEventId === eventId) {
      selectedEventId = null;
      seats = [];
      document.getElementById("seat-view").classList.add("hidden");
      document.getElementById("seat-empty").classList.remove("hidden");
    }
    showToast("Event deleted");
    await loadEvents();
    if (token) loadMyBookings();
  } catch (err) {
    showToast(err.message, "error");
  }
}

document.getElementById("toggle-create-btn").onclick = () => {
  document.getElementById("create-event-form").classList.toggle("hidden");
};

document.getElementById("create-event-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const ev = await apiFetch("/events", {
      method: "POST",
      body: JSON.stringify({
        name: document.getElementById("event-name").value.trim(),
        venue: document.getElementById("event-venue").value.trim(),
        event_date: document.getElementById("event-date").value,
        total_seats: Number(document.getElementById("event-seats").value),
      }),
    });
    e.target.reset();
    e.target.classList.add("hidden");
    showToast(`Created "${ev.name}"`);
    await loadEvents();
    selectEvent(ev.id);
  } catch (err) {
    showToast(err.message, "error");
  }
});

// --- Seats & Redis Locking ---
async function selectEvent(eventId) {
  selectedEventId = eventId;
  selectedSeatId = null;
  renderEvents();

  const ev = events.find((e) => e.id === eventId);
  if (ev) {
    document.getElementById("selected-event-name").textContent = ev.name;
    document.getElementById("selected-event-meta").textContent =
      `${ev.venue} • ${new Date(ev.event_date).toLocaleString()}`;
  }

  document.getElementById("seat-empty").classList.add("hidden");
  document.getElementById("seat-view").classList.remove("hidden");
  await loadSeats();
}

async function loadSeats() {
  if (!selectedEventId) return;
  try {
    seats = await apiFetch(`/events/${selectedEventId}/seats`);
    renderSeats();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function getSeatState(seat) {
  if (seat.status === "booked") return "booked";
  if (seat.status === "locked") {
    return seat.locked_by === userEmail ? "locked-me" : "locked-other";
  }
  return "available";
}

function renderSeats() {
  const grid = document.getElementById("seat-grid");
  grid.innerHTML = seats.map((seat) => {
    const state = getSeatState(seat);
    const isSelected = seat.id === selectedSeatId ? "selected" : "";
    const ttlHtml = seat.status === "locked" && seat.lock_ttl
      ? `<span class="ttl" data-seat-ttl="${seat.id}">${formatTTL(seat.lock_ttl)}</span>`
      : "";

    return `
      <button class="seat ${state} ${isSelected}" data-id="${seat.id}">
        ${escapeHtml(seat.seat_number)}
        ${ttlHtml}
      </button>
    `;
  }).join("");

  grid.querySelectorAll(".seat").forEach((btn) => {
    btn.onclick = () => {
      const id = Number(btn.dataset.id);
      const seat = seats.find((s) => s.id === id);
      if (seat && seat.status !== "booked") {
        selectedSeatId = id;
        renderSeats();
      }
    };
  });

  renderActionBar();
}

function renderActionBar() {
  const bar = document.getElementById("action-bar");
  const seat = seats.find((s) => s.id === selectedSeatId);

  if (!seat || seat.status === "booked") {
    bar.classList.add("hidden");
    return;
  }

  bar.classList.remove("hidden");
  const state = getSeatState(seat);

  if (!token) {
    bar.innerHTML = `<span>Seat <strong>${escapeHtml(seat.seat_number)}</strong> — Log in on the left to lock or book.</span>`;
    return;
  }

  if (state === "available") {
    bar.innerHTML = `
      <span>Seat <strong>${escapeHtml(seat.seat_number)}</strong> is available</span>
      <button class="btn primary" onclick="lockSeat(${seat.id})">Lock Seat (10 min)</button>
    `;
  } else if (state === "locked-me") {
    bar.innerHTML = `
      <span>Seat <strong>${escapeHtml(seat.seat_number)}</strong> locked by you (<strong id="action-ttl">${formatTTL(seat.lock_ttl)}</strong> left)</span>
      <div class="btn-row">
        <button class="btn success" onclick="confirmSeat(${seat.id})">Confirm Booking</button>
        <button class="btn secondary" onclick="unlockSeat(${seat.id})">Unlock Early</button>
      </div>
    `;
  } else {
    bar.innerHTML = `
      <span>Seat <strong>${escapeHtml(seat.seat_number)}</strong> is locked by another user (${formatTTL(seat.lock_ttl)} left)</span>
      <button class="btn danger" onclick="lockSeat(${seat.id})">Try Lock (Test 409)</button>
    `;
  }
}

async function lockSeat(seatId) {
  try {
    const res = await apiFetch(`/seats/${seatId}/lock`, { method: "POST" });
    showToast(res.message);
    await loadSeats();
  } catch (err) {
    showToast(err.message, "error");
    await loadSeats();
  }
}

async function unlockSeat(seatId) {
  try {
    const res = await apiFetch(`/seats/${seatId}/unlock`, { method: "POST" });
    showToast(res.message);
    await loadSeats();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function confirmSeat(seatId) {
  try {
    const res = await apiFetch(`/seats/${seatId}/confirm`, { method: "POST" });
    showToast(`${res.message} (Booking #${res.booking_id})`);
    selectedSeatId = null;
    await loadSeats();
    await loadMyBookings();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// --- My Bookings ---
async function loadMyBookings() {
  if (!token) return;
  try {
    const bookings = await apiFetch("/bookings/me");
    const container = document.getElementById("bookings-list");

    if (!bookings.length) {
      container.innerHTML = `<p class="muted">No confirmed bookings yet.</p>`;
      return;
    }

    container.innerHTML = bookings.map((b) => `
      <div class="list-item">
        <div>
          <strong>${escapeHtml(b.event_name)} — Seat ${escapeHtml(b.seat_number)}</strong>
          <small>${escapeHtml(b.venue)}</small>
        </div>
        <button class="btn-link" style="color:#ef4444" onclick="cancelBooking(${b.booking_id})">Cancel</button>
      </div>
    `).join("");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function cancelBooking(bookingId) {
  try {
    await apiFetch(`/bookings/${bookingId}`, { method: "DELETE" });
    showToast("Booking cancelled & seat released");
    await loadMyBookings();
    await loadSeats();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// --- Timers: 1s Countdown + 5s Live Sync ---
setInterval(() => {
  let expired = false;
  seats.forEach((seat) => {
    if (seat.status === "locked" && seat.lock_ttl > 0) {
      seat.lock_ttl -= 1;
      const el = document.querySelector(`[data-seat-ttl="${seat.id}"]`);
      if (el) el.textContent = formatTTL(seat.lock_ttl);
      if (seat.id === selectedSeatId) {
        const actionTtl = document.getElementById("action-ttl");
        if (actionTtl) actionTtl.textContent = formatTTL(seat.lock_ttl);
      }
      if (seat.lock_ttl === 0) expired = true;
    }
  });
  if (expired) loadSeats();
}, 1000);

setInterval(() => {
  if (selectedEventId) loadSeats();
}, 5000);

// --- Startup ---
document.getElementById("refresh-seats-btn").onclick = loadSeats;
document.getElementById("refresh-bookings-btn").onclick = loadMyBookings;

renderAuthState();
loadEvents();