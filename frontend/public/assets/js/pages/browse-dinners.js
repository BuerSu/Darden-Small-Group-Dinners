(() => {
'use strict';
const $ = id => document.getElementById(id);
const showToast = window.AppUI.toast;
// Browser-only sample dinners until the pages read from Supabase.
// `description` is the text the host writes on the create page.
const STORAGE_KEY = 'darden-sgd-events';

const defaultEvents = [
  {id:101, theme:'Tech & Strategy Career Paths', category:'Career & Professional Life', description:'Compare paths into tech strategy roles and share what recruiting looked like for each of us.', dateTime:'2026-11-12T19:00', location:'Pavilion IX, West Lawn', capacity:6, filled:4},
  {id:102, theme:'Navigating Case Method & Cold Calls', category:'Darden & MBA Life', description:'Swap tips for preparing cases and staying calm when the cold call comes your way.', dateTime:'2026-11-15T18:30', location:'Ivy Road Apartments Common Room', capacity:5, filled:5},
  {id:103, theme:'International Student Connections', category:'Culture & Global Perspectives', description:'Meet classmates from around the world and talk about settling into Charlottesville and Darden.', dateTime:'2026-11-18T19:30', location:'North Grounds Apartment Clubhouse', capacity:6, filled:2},
  {id:104, theme:'Consulting Recruiting: Lessons from SYs', category:'Career & Professional Life', description:'Second-years share what they learned from consulting recruiting, from networking to case interviews.', dateTime:'2026-11-20T18:00', location:'Pavilion IX, West Lawn', capacity:4, filled:1},
  {id:105, theme:'Entrepreneurship & Startup Ideas', category:'Career & Professional Life', description:'Bring a startup idea, or just your curiosity, and talk through what it takes to build something new.', dateTime:'2026-12-02T20:00', location:'iLab Conference Room', capacity:8, filled:3},
  {id:106, theme:'Family Life During the MBA', category:'Interests, Life & Connection', description:'An informal dinner for partners and parents to share how they balance family life with the MBA.', dateTime:'2026-12-05T17:30', location:'Ivy Road Apartments Common Room', capacity:6, filled:0}
];

let allEvents = loadEvents();

function loadEvents() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch (e) {
    // Storage unavailable (private window, blocked site data) - fall back to defaults
  }
  return structuredClone(defaultEvents);
}

function saveEvents() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(allEvents));
  } catch (e) {
    // Ignore - data will just not persist across pages
  }
}

function resetToDefaults() {
  allEvents = structuredClone(defaultEvents);
  saveEvents();
  populateLocations();
  renderDinners();
  showToast('Dinner list reset to initial test data.', 'info');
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

// Fill the location dropdown with every distinct location, keeping the current choice
function populateLocations() {
  const select = $('locationFilter');
  const current = select.value;
  const locations = [...new Set(allEvents.map(e => e.location))].sort();
  select.innerHTML = `<option value="">All locations</option>` +
    locations.map(loc => `<option value="${escapeHtml(loc)}">${escapeHtml(loc)}</option>`).join('');
  select.value = locations.includes(current) ? current : '';
}

// Time-of-day buckets, by start hour
function matchesTime(dateTime, bucket) {
  const hour = new Date(dateTime).getHours();
  if (bucket === 'early') return hour < 18;
  if (bucket === 'evening') return hour >= 18 && hour < 20;
  if (bucket === 'late') return hour >= 20;
  return true;
}

// Keep both native calendars aligned with the creation page's Eastern Time.
function refreshDateMinimums() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date()).map(part => [part.type, part.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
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
  const matches = allEvents
    .filter(e => new Date(e.dateTime) > now)                  // upcoming only
    .filter(e => showFull || e.filled < e.capacity)           // open seats unless asked
    .filter(e => !topic || (e.category || 'Others') === topic)
    .filter(e => !location || e.location === location)
    .filter(e => !dateFrom || e.dateTime.slice(0, 10) >= dateFrom)
    .filter(e => !dateTo || e.dateTime.slice(0, 10) <= dateTo)
    .filter(e => matchesTime(e.dateTime, timeBucket))
    .sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));

  resultCount.hidden = false;
  resultCount.textContent = `${matches.length} dinner${matches.length === 1 ? '' : 's'} found`;

  if (matches.length === 0) {
    container.innerHTML = emptyState(
      'No dinners match your filters',
      'Try a different theme, location, or date - or clear the filters to see every open dinner.'
    );
    return;
  }

  container.innerHTML = matches.map(event => {
    const isFull = event.filled >= event.capacity;
    const spotsLeft = event.capacity - event.filled;
    const formattedDate = new Date(event.dateTime).toLocaleString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    return `
      <article class="browse-dinner${isFull ? ' is-full' : ''}">
        <div class="card-top">
          <div>
            <p class="eyebrow">${escapeHtml(event.category || 'Others')}</p>
            <h3>${escapeHtml(event.theme)}</h3>
            <button type="button" class="text-button view-details" data-event-id="${escapeHtml(event.id)}">View Details</button>
          </div>
          <span class="badge${isFull ? '' : ' action'}">${isFull ? 'Full' : `${spotsLeft} spot${spotsLeft === 1 ? '' : 's'} left`}</span>
        </div>
        <div class="meta">
          <div class="meta-row"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"></path><circle cx="12" cy="10" r="2.5"></circle></svg><span>${escapeHtml(event.location)}</span></div>
          <div class="meta-row"><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M16 3v4M8 3v4M3 11h18"></path></svg><span>${formattedDate}</span></div>
        </div>
        <div class="browse-dinner-actions">
          <span class="field-hint">${event.filled} / ${event.capacity} signed up</span>
          ${isFull
            ? `<button type="button" class="button secondary" disabled>Dinner Full</button>`
            : `<a href="Signing-up-for-a-dinner.html?event=${encodeURIComponent(event.id)}" class="button">Sign Up</a>`}
        </div>
      </article>
    `;
  }).join('');
}

function showDetails(id) {
  const event = allEvents.find(e => String(e.id) === id);
  if (!event) return;
  $('detailsCategory').textContent = event.category || 'Others';
  $('detailsTitle').textContent = event.theme;
  $('detailsDescription').textContent = event.description || 'The host has not added a description for this dinner yet.';
  $('detailsDialog').showModal();
}

function emptyState(title, detail) {
  return `
    <div class="browse-empty">
      <p><strong>${escapeHtml(title)}</strong></p>
      <p class="field-hint">${escapeHtml(detail)}</p>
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
$('resetDemo').addEventListener('click', resetToDefaults);
$('dinnersContainer').addEventListener('click', event => {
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

// Render on boot, and again when returning via the Back button so seat counts are fresh
window.addEventListener('pageshow', () => {
  allEvents = loadEvents();
  populateLocations();
  renderDinners();
});
})();
