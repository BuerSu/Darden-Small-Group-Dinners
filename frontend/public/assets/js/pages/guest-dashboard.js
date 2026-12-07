(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' });
  let loading = false;
  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function showMessage(message, retry = false) {
    for (const id of ['guestUpcoming', 'guestPast', 'guestOther']) {
      const container = $(id);
      container.replaceChildren(el('p', message, 'section-intro'));
      if (retry) {
        const button = el('button', 'Try again', 'button secondary');
        button.type = 'button'; button.addEventListener('click', loadDinners);
        container.append(button);
      }
    }
  }
  function render(dinners, id, emptyText) {
    const container = $(id);
    container.replaceChildren();
    if (!dinners.length) { container.append(el('p', emptyText, 'section-intro')); return; }
    for (const dinner of dinners) {
      const row = el('a', undefined, 'dinner-link');
      row.href = `dinner-status.html?event=${encodeURIComponent(dinner.id)}`;
      const title = el('div'); title.append(el('strong', dinner.title), el('span', dinner.category, 'guest-year'));
      if (dinner.notice) title.append(el('span', dinner.notice, 'guest-year'));
      const detail = el('div');
      detail.append(el('span', formatter.format(new Date(dinner.startsAt)) + ' ET'), el('span', dinner.location, 'guest-year'));
      const status = el('div');
      status.append(el('span', dinner.outcome, `badge${dinner.outcome.includes('cancelled') ? ' cancelled' : dinner.attendanceStatus === 'attended' ? ' complete' : ''}`));
      const family = dinner.familySeats ? `You + ${dinner.familySeats} family member${dinner.familySeats === 1 ? '' : 's'}` : 'You';
      status.append(el('span', `${family} · ${dinner.seatsReserved} seat${dinner.seatsReserved === 1 ? '' : 's'}`, 'guest-year'));
      row.append(title, detail, status); container.append(row);
    }
  }
  async function loadDinners() {
    if (loading) return;
    loading = true; showMessage('Loading your dinners…');
    try {
      const { upcoming, past, other = [] } = await window.AppAPI.listGuestDinners();
      render(upcoming, 'guestUpcoming', 'No upcoming reservations. Browse dinners to find your next conversation.');
      render(other, 'guestOther', 'No cancelled or other past bookings.');
      render(past, 'guestPast', 'No attended dinners yet. Your recorded attendance will appear here after a completed dinner.');
    } catch (error) {
      showMessage(`Could not load your dinners. ${error.message}`, true);
    } finally { loading = false; }
  }
  loadDinners();
  $('refreshGuestDashboard').addEventListener('click', loadDinners);
  let refreshTimer;
  function startRefresh() { clearInterval(refreshTimer); refreshTimer = setInterval(() => { if (!document.hidden) loadDinners(); }, 15000); }
  startRefresh();
  window.addEventListener('pagehide', () => clearInterval(refreshTimer));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadDinners(); });
  window.addEventListener('pageshow', event => { if (event.persisted) { loadDinners(); startRefresh(); } });
})();
