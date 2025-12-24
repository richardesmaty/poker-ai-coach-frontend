// src/api.js

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api";

// Helper to build URLs
function url(path) {
  return `${API_BASE_URL}${path}`;
}

// ---------- GAME CREATION ----------

export async function createGame() {
  const res = await fetch(url("/game/new"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    throw new Error(
      data?.error || `Request failed (${res.status}) while creating game`
    );
  }

  return data;
}

// ---------- FETCH STATE (special 404 handling) ----------

export async function fetchState(gameId) {
  const res = await fetch(url(`/game/${gameId}/state`), {
    method: "GET",
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  // IMPORTANT: if the game doesn't exist any more, return an error object
  // instead of throwing, so App.jsx can auto-create a new game.
  if (res.status === 404) {
    return data || { error: "Game not found" };
  }

  if (!res.ok) {
    throw new Error(
      data?.error || `Request failed (${res.status}) while fetching state`
    );
  }

  return data;
}

// ---------- NEW HAND ----------

export async function newHand(gameId) {
  const res = await fetch(url(`/game/${gameId}/new-hand`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    throw new Error(
      data?.error || `Request failed (${res.status}) while starting new hand`
    );
  }

  return data;
}

// ---------- PLAYER ACTION ----------

export async function sendAction(gameId, action, amount = null) {
  const res = await fetch(url(`/game/${gameId}/action`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, amount }),
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    throw new Error(
      data?.error || `Request failed (${res.status}) while sending action`
    );
  }

  return data;
}

// ---------- ADD CHIPS ----------

export async function addChips(gameId, amount = 1000) {
  const res = await fetch(url(`/game/${gameId}/add-chips`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount }),
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    throw new Error(
      data?.error || `Request failed (${res.status}) while adding chips`
    );
  }

  return data;
}

// ---------- COACH ADVICE ----------

export async function getCoachAdvice(gameId) {
  const res = await fetch(url(`/game/${gameId}/coach`), {
    method: "GET",
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    throw new Error(
      data?.error || `Request failed (${res.status}) while getting advice`
    );
  }

  return data;
}
