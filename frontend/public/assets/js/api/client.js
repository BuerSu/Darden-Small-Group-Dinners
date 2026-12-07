/* Browser wrapper around the backend API. Pages call these functions instead of fetch(). */
(() => {
  'use strict';

  async function requestJson(url, options) {
    let response;
    try {
      response = await fetch(url, { headers: { Accept: 'application/json', ...(options && options.headers) }, credentials: 'same-origin', ...(options || {}) });
    } catch {
      throw new Error('Could not reach the server. Check your connection and try again.');
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `Request failed (${response.status}).`);
    return body;
  }

  async function getJson(url) {
    return requestJson(url);
  }

  async function postJson(url, data) {
    return requestJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  }

  // Upcoming open dinners the signed-in student can browse, and every topic in display order.
  async function listAvailableDinners() {
    const { dinners, topics } = await getJson('/api/dinners');
    return { dinners, topics };
  }

  // Dinners the signed-in user hosts: upcoming (soonest first) and past (most recent first).
  async function listHostedDinners() {
    const { upcoming, past } = await getJson('/api/host/dinners');
    return { upcoming, past };
  }

  // Only the current student's upcoming reservations and attended dinners.
  async function listGuestDinners() {
    return getJson('/api/guest/dinners');
  }

  async function getGuestDinner(id) { return getJson(`/api/guest/dinners/${encodeURIComponent(id)}`); }
  async function cancelGuestRegistration(id) { return postJson(`/api/guest/dinners/${encodeURIComponent(id)}/cancel`, {}); }

  // Create a dinner the signed-in student hosts. Returns the created dinner.
  async function createDinner(dinner) {
    const { dinner: created } = await postJson('/api/dinners', dinner);
    return created;
  }

  // One dinner with its guest roster, dietary needs, and attendance.
  // The server decides what this user may see (real names for the host only).
  async function getDinnerDetails(id) {
    const { dinner } = await getJson(`/api/dinners/${encodeURIComponent(id)}`);
    return dinner;
  }

  async function getRegistrationContext(id) {
    return getJson(`/api/dinners/${encodeURIComponent(id)}/registration`);
  }

  async function registerForDinner(id, reservation) {
    return postJson(`/api/dinners/${encodeURIComponent(id)}/registrations`, reservation);
  }

  window.AppAPI = { getGuestDinner, cancelGuestRegistration, listGuestDinners, listAvailableDinners, listHostedDinners, createDinner, getDinnerDetails, getRegistrationContext, registerForDinner };
})();
