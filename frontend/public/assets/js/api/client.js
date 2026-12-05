/* Browser wrapper around the backend API. Pages call these functions instead of fetch(). */
(() => {
  'use strict';

  async function getJson(url) {
    let response;
    try {
      response = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
    } catch {
      throw new Error('Could not reach the server. Check your connection and try again.');
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `Request failed (${response.status}).`);
    return body;
  }

  // Upcoming open dinners the signed-in student can browse, and every topic in display order.
  async function listAvailableDinners() {
    const { dinners, topics } = await getJson('/api/dinners');
    return { dinners, topics };
  }

  // One dinner with its guest roster, dietary needs, and attendance.
  // The server decides what this user may see (real names for the host only).
  async function getDinnerDetails(id) {
    const { dinner } = await getJson(`/api/dinners/${encodeURIComponent(id)}`);
    return dinner;
  }

  window.AppAPI = { listAvailableDinners, getDinnerDetails };
})();
