(() => {
'use strict';
const $ = id => document.getElementById(id);
const TIME_ZONE = 'America/New_York';

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function dateText(value) {
  return new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) + ' ET';
}

// Show one message in both lists, e.g. while loading.
function showMessage(text, { retry = false } = {}) {
  for (const id of ['eventsList', 'pastEventsList']) {
    const container = $(id);
    container.replaceChildren(el('p', text, 'section-intro'));
    if (retry) {
      const button = el('button', 'Try again', 'button secondary');
      button.type = 'button';
      button.addEventListener('click', loadDinners);
      container.append(button);
    }
  }
}

// Dinners come from GET /api/host/dinners, already split and sorted by the server.
function renderDinners(dinners, containerId, emptyText) {
  const container = $(containerId);
  container.replaceChildren();
  if (!dinners.length) { container.append(el('p', emptyText, 'section-intro')); return; }
  for (const dinner of dinners) {
    const row = el('a', undefined, 'dinner-link');
    row.href = `dinner-event-details.html?event=${encodeURIComponent(dinner.id)}`;
    const title = el('div'); title.append(el('strong', dinner.title), el('span', dinner.category, 'guest-year'));
    const detail = el('div'); detail.append(el('span', dateText(dinner.startsAt)), el('span', dinner.location, 'guest-year'));
    const status = el('div');
    // Completed and cancelled dinners get different badges so they are easy to tell apart.
    if (dinner.outcome) status.append(el('span', dinner.outcome, `badge ${dinner.outcome === 'Cancelled' ? 'cancelled' : 'complete'}`));
    else status.append(el('span', `${dinner.seatsTaken} / ${dinner.capacity} seats`));
    if (dinner.cancellationCount) status.append(el('span', `${dinner.cancellationCount} registration(s) cancelled`, 'guest-year'));
    row.append(title, detail, status);
    container.append(row);
  }
}

async function loadDinners() {
  showMessage('Loading your dinners…');
  try {
    const { upcoming, past } = await window.AppAPI.listHostedDinners();
    renderDinners(upcoming, 'eventsList', 'No upcoming dinners yet.');
    renderDinners(past, 'pastEventsList', 'No past dinners yet.');
  } catch (error) {
    showMessage(`Could not load your dinners. ${error.message}`, { retry: true });
  }
}

// Load on boot, and again when returning via the Back button so seat counts are fresh.
loadDinners();
let refreshTimer;
function startRefresh() { clearInterval(refreshTimer); refreshTimer = setInterval(() => { if (!document.hidden) loadDinners(); }, 15000); }
startRefresh();
window.addEventListener('pagehide', () => clearInterval(refreshTimer));
window.addEventListener('pageshow', event => { if (event.persisted) { loadDinners(); startRefresh(); } });
})();
