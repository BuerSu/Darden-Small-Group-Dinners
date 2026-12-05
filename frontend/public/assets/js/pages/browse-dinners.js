(() => {
'use strict';
const $ = id => document.getElementById(id);
const TIME_ZONE = 'America/New_York';

// Dinners and topics from GET /api/dinners. Filtering happens in the browser on this list.
let allDinners = [];
let loadState = 'loading'; // 'loading' | 'ready' | 'error'
let loadError = '';

async function loadDinners() {
  loadState = 'loading';
  renderDinners();
  let topics = [];
  try {
    ({ dinners: allDinners, topics } = await window.AppAPI.listAvailableDinners());
    loadState = 'ready';
  } catch (error) {
    allDinners = [];
    loadState = 'error';
    loadError = error.message;
  }
  // Every topic in the server's order, even ones with no dinners yet.
  populateSelect('themeFilter', 'All topics', topics, { sort: false });
  populateSelect('locationFilter', 'All locations', allDinners.map(d => d.location));
  renderDinners();
}

function clearFilters() {
  $('themeFilter').value = '';
  $('locationFilter').value = '';
  $('dateFrom').value = '';
  $('dateTo').value = '';
  $('timeFilter').value = 'any';
  $('showFull').checked = false;
  renderDinners();
}

// Fill a dropdown with every distinct value, keeping the current choice
function populateSelect(id, allLabel, values, { sort = true } = {}) {
  const select = $(id);
  const current = select.value;
  const options = [...new Set(values)];
  if (sort) options.sort();
  select.innerHTML = `<option value="">${escapeHtml(allLabel)}</option>` +
    options.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('');
  select.value = options.includes(current) ? current : '';
}

// Date ("YYYY-MM-DD") and hour of an instant, in Eastern Time
function easternParts(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'
  }).formatToParts(date).map(part => [part.type, part.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

// Time-of-day buckets, by Eastern start hour
function matchesTime(hour, bucket) {
  if (bucket === 'early') return hour < 18;
  if (bucket === 'evening') return hour >= 18 && hour < 20;
  if (bucket === 'late') return hour >= 20;
  return true;
}

// Keep both native calendars aligned with the creation page's Eastern Time.
function refreshDateMinimums() {
  const today = easternParts(new Date()).day;
  $('dateFrom').min = today;
  $('dateTo').min = today;
  return today;
}

function renderDinners() {
  const container = $('dinnersContainer');
  const resultCount = $('resultCount');
  const dateRangeError = $('dateRangeError');
  const dateFromInput = $('dateFrom');
  const dateToInput = $('dateTo');

  if (loadState === 'loading') {
    resultCount.hidden = true;
    container.innerHTML = emptyState('Loading dinners…', 'Fetching upcoming dinners.');
    return;
  }
  if (loadState === 'error') {
    resultCount.hidden = true;
    container.innerHTML = emptyState('Could not load dinners', loadError,
      '<button type="button" class="button secondary" id="retryLoad">Try again</button>');
    return;
  }

  const topic = $('themeFilter').value;
  const today = refreshDateMinimums();
  const location = $('locationFilter').value;
  const dateFrom = dateFromInput.value; // "YYYY-MM-DD" or ""
  const dateTo = dateToInput.value;
  const timeBucket = $('timeFilter').value;
  const showFull = $('showFull').checked;

  // Invalid date range: tell the user instead of silently showing nothing
  [dateFromInput, dateToInput].forEach(el => el.classList.remove('border-red-500'));
  dateRangeError.classList.add('hidden');
  const pastDates = [dateFromInput, dateToInput].filter(input => input.value && input.value < today);
  if (pastDates.length) {
    pastDates.forEach(input => input.classList.add('border-red-500'));
    dateRangeError.textContent = 'Choose today or a later date. Past dates are not available.';
    dateRangeError.classList.remove('hidden');
    resultCount.hidden = true;
    container.innerHTML = emptyState('Choose a current or future date', 'Past dates cannot be used to browse upcoming dinners.');
    return;
  }
  if (dateFrom && dateTo && dateFrom > dateTo) {
    dateRangeError.textContent = '"From" date must be on or before the "To" date.';
    [dateFromInput, dateToInput].forEach(el => el.classList.add('border-red-500'));
    dateRangeError.classList.remove('hidden');
    resultCount.hidden = true;
    container.innerHTML = emptyState(
      'Check your date range',
      'The "From" date is after the "To" date, so no dinner can match. Fix the dates to see results.'
    );
    return;
  }

  const now = new Date();
  const matches = allDinners
    .map(dinner => ({ dinner, start: new Date(dinner.startsAt) }))
    .map(item => ({ ...item, eastern: easternParts(item.start) }))
    .filter(({ start }) => start > now)                          // upcoming only
    .filter(({ dinner }) => showFull || !dinner.isFull)          // open seats unless asked
    .filter(({ dinner }) => !topic || dinner.category === topic)
    .filter(({ dinner }) => !location || dinner.location === location)
    .filter(({ eastern }) => !dateFrom || eastern.day >= dateFrom)
    .filter(({ eastern }) => !dateTo || eastern.day <= dateTo)
    .filter(({ eastern }) => matchesTime(eastern.hour, timeBucket))
    .sort((a, b) => a.start - b.start);

  resultCount.hidden = false;
  resultCount.textContent = `${matches.length} dinner${matches.length === 1 ? '' : 's'} found`;

  if (matches.length === 0) {
    container.innerHTML = allDinners.length === 0
      ? emptyState('No upcoming dinners yet', 'There are no open dinners right now. Check back soon.')
      : emptyState(
        'No dinners match your filters',
        'Try a different theme, location, or date - or clear the filters to see every open dinner.'
      );
    return;
  }

  container.innerHTML = matches.map(({ dinner, start }) => {
    const formattedDate = start.toLocaleString('en-US', {
      timeZone: TIME_ZONE, weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    return `
      <article class="browse-dinner${dinner.isFull ? ' is-full' : ''}">
        <div class="card-top">
          <div>
            <p class="eyebrow">${escapeHtml(dinner.category)}</p>
            <h3>${escapeHtml(dinner.title)}</h3>
            <button type="button" class="text-button view-details" data-event-id="${escapeHtml(dinner.id)}">View Details</button>
          </div>
          <span class="badge${dinner.isFull ? '' : ' action'}">${dinner.isFull ? 'Full' : `${dinner.seatsLeft} spot${dinner.seatsLeft === 1 ? '' : 's'} left`}</span>
        </div>
        <div class="meta">
          <div class="meta-row"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"></path><circle cx="12" cy="10" r="2.5"></circle></svg><span>${escapeHtml(dinner.location)}</span></div>
          <div class="meta-row"><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M16 3v4M8 3v4M3 11h18"></path></svg><span>${formattedDate}</span></div>
        </div>
        <div class="browse-dinner-actions">
          <span class="field-hint">${dinner.seatsTaken} / ${dinner.capacity} signed up</span>
          ${actionButton(dinner)}
        </div>
      </article>
    `;
  }).join('');
}

function actionButton(dinner) {
  if (dinner.isHost) return `<button type="button" class="button secondary" disabled>You're hosting</button>`;
  if (dinner.isRegistered) return `<button type="button" class="button secondary" disabled>You're signed up</button>`;
  if (dinner.isFull) return `<button type="button" class="button secondary" disabled>Dinner Full</button>`;
  return `<a href="Signing-up-for-a-dinner.html?event=${encodeURIComponent(dinner.id)}" class="button">Sign Up</a>`;
}

function showDetails(id) {
  const dinner = allDinners.find(d => String(d.id) === id);
  if (!dinner) return;
  $('detailsCategory').textContent = dinner.category;
  $('detailsTitle').textContent = dinner.title;
  $('detailsDescription').textContent = dinner.description || 'The host has not added a description for this dinner yet.';
  $('detailsDialog').showModal();
}

// `actionHtml` must be trusted markup, never data from the server
function emptyState(title, detail, actionHtml = '') {
  return `
    <div class="browse-empty">
      <p><strong>${escapeHtml(title)}</strong></p>
      <p class="field-hint">${escapeHtml(detail)}</p>
      ${actionHtml}
    </div>
  `;
}

function escapeHtml(str) {
  if (str === undefined || str === null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

for (const id of ['themeFilter', 'locationFilter', 'dateFrom', 'dateTo', 'timeFilter', 'showFull']) {
  $(id).addEventListener('change', renderDinners);
}
$('clearFilters').addEventListener('click', clearFilters);
$('dinnersContainer').addEventListener('click', event => {
  if (event.target.closest('#retryLoad')) { loadDinners(); return; }
  const button = event.target.closest('.view-details');
  if (button) showDetails(button.dataset.eventId);
});
$('closeDetails').addEventListener('click', () => $('detailsDialog').close());

refreshDateMinimums();
for (const id of ['dateFrom', 'dateTo']) {
  $(id).addEventListener('focus', refreshDateMinimums);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) renderDinners();
});
// Refresh if the page is left open across Eastern midnight.
window.setInterval(() => {
  const previous = $('dateFrom').min;
  if (refreshDateMinimums() !== previous) renderDinners();
}, 60000);

// Load on boot, and again when returning via the Back button so seat counts are fresh
loadDinners();
window.addEventListener('pageshow', event => {
  if (event.persisted) loadDinners();
});
})();
