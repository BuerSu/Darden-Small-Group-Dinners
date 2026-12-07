(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const id = new URLSearchParams(location.search).get('event');
  const format = value => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', dateStyle: 'full', timeStyle: 'short' }).format(new Date(value)) + ' (Eastern Time)';
  let current, loading = false, saving = false, loaded = false;
  function updateCancellation() {
    if (!current) return;
    const allowed = current.cancellation.allowed && Date.now() <= Date.parse(current.cancellation.deadline);
    $('cancelRegistration').hidden = !allowed;
    $('cancelRegistration').disabled = saving;
    $('cancelHelp').textContent = current.cancellation.allowed && !allowed ? 'The 36-hour cancellation deadline has passed.' : current.cancellation.message;
  }
  function render({ dinner, signups }) {
    current = dinner;
    $('dinnerTitle').textContent = dinner.title; $('dinnerCategory').textContent = dinner.category;
    $('dinnerDescription').textContent = dinner.description; $('dinnerDate').textContent = format(dinner.startsAt);
    $('dinnerLocation').textContent = dinner.location; $('arrivalInstructions').textContent = dinner.arrivalInstructions;
    $('dinnerOutcome').textContent = dinner.outcome;
    $('dinnerNotice').textContent = dinner.notice; $('dinnerNotice').hidden = !dinner.notice;
    $('mySeats').textContent = `${dinner.attendanceStatus === 'cancelled' ? 'Original booking' : 'Your booking'}: ${dinner.seatsReserved} seat(s), including you and ${dinner.familySeats} family member(s).`;
    $('signupCounts').textContent = `${signups.students} student registration(s) · ${signups.familySeats} family seat(s) · ${signups.seatsReserved} of ${signups.capacity} seats reserved.`;
    $('participationMessage').textContent = dinner.dinnerStatus === 'cancelled' ? 'This dinner will not take place.'
      : signups.minimumMet ? 'The three-student minimum is met. This can change if students cancel.' : 'Fewer than three students are signed up. The dinner has not been automatically cancelled.';
    $('signupProgress').max = signups.capacity; $('signupProgress').value = signups.seatsReserved;
    $('cancelDeadline').textContent = `Cancellation deadline: ${format(dinner.cancellation.deadline)}`;
    updateCancellation(); $('dinnerCard').hidden = false;
  }
  async function load({ quiet = false } = {}) {
    if (loading || saving) return;
    if (!id) { $('statusMessage').textContent = 'Choose a booking from your Guest dashboard.'; return; }
    loading = true;
    if (!quiet) $('statusMessage').textContent = 'Loading your registration…';
    try {
      render(await window.AppAPI.getGuestDinner(id));
      loaded = true; $('statusMessage').textContent = '';
    } catch (error) {
      $('statusMessage').textContent = loaded ? `Could not refresh. The details below may be out of date. ${error.message}` : error.message;
      if (!loaded) $('dinnerCard').hidden = true;
      // Do not offer cancellation using stale eligibility after a failed refresh.
      if (current) current.cancellation.allowed = false;
      $('cancelRegistration').hidden = true;
    } finally { loading = false; }
  }
  $('refreshStatus').addEventListener('click', () => load());
  $('cancelRegistration').addEventListener('click', () => {
    updateCancellation(); if ($('cancelRegistration').hidden) return;
    $('cancelPartySummary').textContent = `This cancels your entire booking and releases ${current.seatsReserved} seat(s), including all family seats.`;
    $('cancelRegistrationDialog').showModal();
  });
  $('keepRegistration').addEventListener('click', () => $('cancelRegistrationDialog').close());
  $('confirmCancellation').addEventListener('click', async () => {
    if (saving) return;
    saving = true; $('confirmCancellation').disabled = true; $('keepRegistration').disabled = true;
    $('statusMessage').textContent = 'Cancelling your registration…';
    let message;
    try { await window.AppAPI.cancelGuestRegistration(id); message = 'Your registration has been cancelled. The host can see your cancellation.'; }
    catch (error) { message = error.message; }
    finally {
      saving = false; $('confirmCancellation').disabled = false; $('keepRegistration').disabled = false;
      $('cancelRegistrationDialog').close();
    }
    await load(); $('statusMessage').textContent = message;
  });
  let refreshTimer, deadlineTimer;
  function startTimers() {
    clearInterval(refreshTimer); clearInterval(deadlineTimer);
    refreshTimer = setInterval(() => { if (!document.hidden) load({ quiet: true }); }, 15000);
    deadlineTimer = setInterval(updateCancellation, 1000);
  }
  function stopTimers() { clearInterval(refreshTimer); clearInterval(deadlineTimer); }
  load(); startTimers();
  window.addEventListener('pagehide', stopTimers);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load({ quiet: true }); });
  window.addEventListener('pageshow', event => { if (event.persisted) { startTimers(); load(); } });
})();
