(() => {
'use strict';
const { seatCount, el, dateText, easternInput } = window.DinnerUI;
const $ = id => document.getElementById(id);
const simulator = document.body.dataset.page === 'simulator';
const requested = new URLSearchParams(location.search).get('event') || '';
const statusLabels = { present: 'Present', absent: 'Absent', excused: 'Excused Absence' };

let event = null;
let original = null;
let cancelled = false;
let archived = false;
let attendance = {};
let submitted = false;
let stage = 'Before dinner';
let previewDate = null;

function initFromEvent(loaded) {
  event = loaded;
  original = structuredClone(loaded);
  cancelled = Boolean(event.cancelled || event.status === 'cancelled');
  archived = !simulator && (cancelled || event.status === 'completed' || Date.parse(event.endAt) <= Date.now());
  attendance = archived ? { ...(event.attendance || {}) } : {};
  submitted = archived && !cancelled && event.participants.every(g => Object.hasOwn(statusLabels, attendance[g.id]));
  stage = archived ? 'Completed' : 'Before dinner';
  previewDate = null;
}

// The dinner could not be loaded (no id, not found, not signed up, or the
// server is unreachable). Show that plainly instead of sample data.
function showLoadError(message) {
  $('eventTheme').textContent = 'Could not load this dinner';
  $('eventStatus').textContent = 'Error';
  $('eventNotice').textContent = message;
  $('eventDescription').textContent = '';
  $('eventDate').textContent = '';
  $('eventLocation').textContent = '';
  $('capacityCounter').textContent = '';
  $('guestCount').textContent = '';
  document.querySelector('.sidebar').hidden = true;
  document.querySelector('.dietary-summary').hidden = true;
  $('checkInSection').hidden = true;
  $('updateDinner').parentElement.hidden = true;
  const row = el('tr'), cell = el('td', message);
  cell.colSpan = 3;
  row.append(cell);
  $('rosterList').replaceChildren(row);
}

async function loadDetails() {
  if (simulator) {
    const { sampleEvents } = window.DinnerUI;
    initFromEvent(structuredClone(sampleEvents.find(e => String(e.id) === requested) || sampleEvents.find(e => e.id === '107')));
    render();
    return;
  }
  if (!requested) {
    showLoadError('No dinner was selected. Open a dinner from your dashboard or the browse page.');
    return;
  }
  let dinner;
  try {
    dinner = await window.AppAPI.getDinnerDetails(requested);
  } catch (error) {
    showLoadError(error.message || 'Could not reach the server. Check your connection and try again.');
    return;
  }
  // Shape the API dinner into what render() already understands. The API
  // already applied the visibility rules: hosts get real names, everyone
  // else gets nicknames, and the location split is already applied.
  initFromEvent({
    id: dinner.id, title: dinner.title, category: dinner.category, description: dinner.description,
    location: dinner.location, startAt: dinner.startsAt, endAt: dinner.endsAt,
    status: dinner.status, cancelled: dinner.cancelled, capacity: dinner.capacity,
    seatsTaken: dinner.seatsTaken, participants: dinner.participants, attendance: dinner.attendance
  });
  render();
}

function render() {
  // Hosts see each guest's real name; other guests see the server nickname.
  const displayName = guest => guest.name || guest.nickname;
  const filled = event.seatsTaken ?? seatCount(event);
  $('rosterHeading').parentElement.nextElementSibling.textContent = event.status === 'completed' && !cancelled
    ? 'Guests who registered for this completed dinner, with dietary needs and recorded attendance.'
    : 'Guests who signed up for this dinner, with dietary needs for each guest and their plus-one.';
  // Historical dinner details retain attendance in the roster without planning panels.
  document.querySelector('.sidebar').hidden = archived;
  document.querySelector('.dietary-summary').hidden = archived;
  $('checkInSection').hidden = archived;
  document.querySelector('.layout').classList.toggle('archive-layout', archived);
  $('eventTheme').textContent = event.title; $('eventCategory').textContent = event.category;
  $('eventDescription').textContent = event.description;
  $('eventDate').textContent = previewDate || dateText(event.startAt); $('eventLocation').textContent = event.location;
  $('eventStatus').textContent = cancelled ? 'Cancelled' : stage === 'Before dinner' ? 'Upcoming' : stage;
  $('capacityCounter').textContent = `${filled} / ${event.capacity} spots filled`;
  $('capacityProgress').max = event.capacity; $('capacityProgress').value = filled;
  $('guestCount').textContent = `${event.participants.length} sign-ups · ${filled} seats`;
  $('eventNotice').textContent = archived
    ? cancelled ? 'This dinner was cancelled. The registered guest list is retained for reference; attendance does not apply.' : 'This dinner has ended. Review its registered guests, dietary needs, and attendance below.'
    : cancelled ? 'This dinner is cancelled in this preview. Reload to restore the sample.' : simulator ? 'Sample dinner for reviewing the page layout and controls.' : '';
  $('updateDinner').parentElement.hidden = archived;
  $('capacityProgress').setAttribute('aria-label', archived ? 'Registered guest capacity' : 'Guest sign-up capacity');
  $('rosterList').replaceChildren(); $('attendanceList').replaceChildren();
  const diets = new Set();
  event.participants.forEach((g, i) => {
    const row = el('tr'), name = el('td'), diet = el('td');
    name.append(el('span', displayName(g), 'guest-name'), el('span', g.plusOne ? 'With a plus-one' : 'Coming alone', 'guest-year'));
    diet.append(el('div', `Guest: ${g.diet || 'None'}`));
    if (g.diet && g.diet !== 'None') diets.add(g.diet);
    if (g.plusOne) { diet.append(el('div', `Plus-one: ${g.plusOneDiet || 'Not provided'}`, 'guest-year')); if (g.plusOneDiet && g.plusOneDiet !== 'None') diets.add(g.plusOneDiet); }
    row.append(name, diet, el('td', cancelled ? 'Not applicable' : archived ? (statusLabels[attendance[g.id]] || 'Not recorded') : submitted ? statusLabels[attendance[g.id]] : 'Not submitted', 'attendance-cell')); $('rosterList').append(row);
    const group = el('fieldset'), choices = el('div', undefined, 'choices'); group.append(el('legend', displayName(g)));
    Object.entries(statusLabels).forEach(([value, label]) => {
      const option = el('label', undefined, 'choice'), input = el('input'); input.type = 'radio'; input.name = `attendance-${i}`; input.value = value; input.required = true; input.checked = attendance[g.id] === value;
      input.addEventListener('change', () => { attendance[g.id] = value; updateProgress(); }); option.append(input, document.createTextNode(label)); choices.append(option);
    }); group.append(choices); $('attendanceList').append(group);
  });
  if (!event.participants.length) { const row = el('tr'), cell = el('td', 'No guests have signed up yet.'); cell.colSpan = 3; row.append(cell); $('rosterList').append(row); }
  $('dietarySummary').textContent = diets.size ? [...diets].join(' · ') : 'No dietary restrictions reported.';
  $('checkInHeading').textContent = archived ? 'Attendance record' : 'Post-dinner check-in';
  $('checkInHeading').closest('section').querySelector('.section-intro').textContent = archived
    ? cancelled ? 'Attendance is not recorded for cancelled dinners.' : 'Review whether each registered guest was present, absent, or had an excused absence.'
    : 'Mark each guest as Present, Absent, or Excused Absence.';
  $('checkInWaiting').hidden = archived && !cancelled && submitted;
  $('checkInWaiting').textContent = archived
    ? cancelled ? 'This dinner did not take place. No guests are marked absent.' : submitted ? '' : 'A complete attendance record is not available. Unrecorded statuses are shown as Not recorded.'
    : 'Attendance controls are available here for preview. In the final app, check-in will open after dinner.';
  $('checkInForm').hidden = archived || submitted || cancelled; $('checkInComplete').hidden = !submitted || cancelled;
  $('checkInBadge').textContent = cancelled ? 'Not applicable' : submitted ? 'Completed' : archived ? 'Not recorded' : 'UI preview';
  $('updateDinner').disabled = archived || cancelled; $('cancelDinner').disabled = archived || cancelled;
  if (submitted) { const counts = Object.keys(statusLabels).map(s => event.participants.filter(g => attendance[g.id] === s).length); $('attendanceSummary').textContent = `${counts[0]} present · ${counts[1]} absent · ${counts[2]} excused.`; }
  updateProgress();
  if (simulator) { $('simStage').textContent = cancelled ? 'Cancelled' : stage; $('simGuide').textContent = 'Use these controls to preview sample rosters and attendance states. Reloading restores the original sample.'; }
}
function updateProgress() { const marked = Object.keys(attendance).length; $('attendanceProgress').textContent = `${marked} of ${event.participants.length} guests marked`; $('checkInProgress').max = Math.max(1, event.participants.length); $('checkInProgress').value = marked; $('submitCheckIn').disabled = marked !== event.participants.length; }
$('updateDinner').addEventListener('click', () => {
  $('editTitle').value = event.title; $('editDescription').value = event.description; $('editLocation').value = event.location;
  $('editStartAt').value = easternInput(event.startAt); $('editCapacity').value = event.capacity; $('editError').hidden = true; $('editDialog').showModal();
});
$('discardUpdate').addEventListener('click', () => $('editDialog').close());
$('editDinnerForm').addEventListener('submit', e => {
  e.preventDefault(); if (!$('editDinnerForm').reportValidity()) return;
  event.title = $('editTitle').value.trim(); event.description = $('editDescription').value.trim(); event.location = $('editLocation').value.trim(); event.capacity = Number($('editCapacity').value);
  // Display the chosen wall-clock value as entered; no backend scheduling logic runs.
  const parts = $('editStartAt').value.split('T');
  previewDate = parts.join(' · ') + ' ET'; $('editDialog').close(); render(); $('eventActionNotice').textContent = 'Preview updated. Changes reset when you reload this page.';
});
$('cancelDinner').addEventListener('click', () => $('cancelDialog').showModal());
$('keepDinner').addEventListener('click', () => $('cancelDialog').close());
// Updating and cancelling a dinner have no API yet (a later story), so these
// controls still only change this page until then — they do not save anything.
$('confirmCancel').addEventListener('click', () => { cancelled = true; $('cancelDialog').close(); render(); });
$('checkInForm').addEventListener('submit', e => { e.preventDefault(); if (!$('checkInForm').reportValidity()) return; submitted = true; render(); });
loadDetails();

// The simulator controls below need `original`, which loadDetails() sets, so
// they must run after it. They only exist on the simulator page.
if (simulator) {
  const pool = [...original.participants, { id: 'extra-a', name: 'Maria Lopez', nickname: 'Lively Panda', diet: 'Vegan', plusOne: false }, { id: 'extra-b', name: 'Samuel Osei', nickname: 'Brave Turtle', diet: 'None', plusOne: false }, { id: 'extra-c', name: 'Emily Chen', nickname: 'Witty Fox', diet: 'None', plusOne: false }];
  function sampleSeats(seats) { let used = 0; event.participants = []; for (const g of pool) { const size = g.plusOne ? 2 : 1; if (used + size <= seats) { event.participants.push(g); used += size; } } attendance = {}; submitted = false; render(); }
  $('simScenario').addEventListener('change', e => sampleSeats(Number(e.target.value)));
  $('simAdd').addEventListener('click', () => sampleSeats(Math.min(6, seatCount(event) + 1)));
  $('simRemove').addEventListener('click', () => sampleSeats(Math.max(0, seatCount(event) - 1)));
  $('simStart').addEventListener('click', () => { stage = 'In progress'; render(); });
  $('simFinish').addEventListener('click', () => { stage = 'Finished'; render(); $('checkInSection').scrollIntoView({ behavior: 'smooth' }); });
  $('simReset').addEventListener('click', () => { event = structuredClone(original); attendance = {}; submitted = false; cancelled = false; stage = 'Before dinner'; previewDate = null; $('eventActionNotice').textContent = ''; $('simScenario').value = '4'; render(); });
}

})();
