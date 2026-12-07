(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const dinnerId = new URLSearchParams(window.location.search).get('event');
  let context;
  let submitting = false;
  const status = message => { $('registrationStatus').textContent = message; };

  function updateFamilyFields() {
    const bringingFamily = $('bringingFamily').value === 'yes';
    $('familyFields').hidden = !bringingFamily;
    $('familyCount').disabled = !bringingFamily;
    $('familyCount').required = bringingFamily;
    $('familyDietaryNotes').disabled = !bringingFamily;
    if (!bringingFamily) { $('familyCount').value = ''; $('familyDietaryNotes').value = ''; }
    const total = 1 + (bringingFamily ? Number($('familyCount').value || 0) : 0);
    $('partySummary').textContent = `Total seats: ${total} (including you).`;
  }

  async function load() {
    $('registrationForm').hidden = true;
    $('registrationSuccess').hidden = true;
    $('retryRegistration').hidden = true;
    status('Checking registration eligibility…');
    if (!dinnerId) { $('dinnerTitle').textContent = 'Choose a dinner'; status('Open a dinner from the Browse dinners page to register.'); return; }
    try {
      context = await window.AppAPI.getRegistrationContext(dinnerId);
      const { dinner, eligibility, registration } = context;
      $('dinnerTitle').textContent = dinner.title;
      $('dinnerCategory').textContent = dinner.category;
      $('dinnerDescription').textContent = dinner.description;
      $('dinnerDate').textContent = new Date(dinner.startsAt).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'full', timeStyle: 'short' }) + ' (Eastern Time)';
      $('dinnerLocation').textContent = dinner.location;
      $('seatAvailability').textContent = `${dinner.seatsLeft} of ${dinner.capacity} seats available. Every person, including family, uses one seat.`;
      $('registeredDetails').href = `../Hosts/dinner-event-details.html?event=${encodeURIComponent(dinnerId)}`;
      if (registration) {
        status(`You're already registered for ${1 + registration.familySeats} seat(s).`);
        $('registrationSuccess').hidden = false;
        return;
      }
      status(eligibility.message);
      if (!eligibility.allowed) return;
      const max = dinner.seatsLeft - 1;
      $('familyCount').max = String(max);
      $('bringingFamily').querySelector('[value="yes"]').disabled = max < 1;
      $('familyAvailability').textContent = max > 0 ? `You can reserve up to ${max} additional family seat(s).` : 'Only your seat is available; there is no space for family members.';
      if (max < 1 && $('bringingFamily').value === 'yes') $('bringingFamily').value = 'no';
      if (Number($('familyCount').value) > max) $('familyCount').value = '';
      updateFamilyFields();
      $('registrationFields').disabled = false;
      $('registrationForm').hidden = false;
    } catch (error) {
      $('dinnerTitle').textContent = 'Registration unavailable';
      status(error.message);
      $('retryRegistration').hidden = false;
    }
  }

  $('bringingFamily').addEventListener('change', updateFamilyFields);
  $('familyCount').addEventListener('input', updateFamilyFields);
  $('retryRegistration').addEventListener('click', load);
  $('registrationForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (submitting || !context || !context.eligibility.allowed || !$('registrationForm').reportValidity()) return;
    const bringingFamily = $('bringingFamily').value === 'yes';
    const familySeats = bringingFamily ? Number($('familyCount').value) : 0;
    if (bringingFamily && (!Number.isInteger(familySeats) || familySeats < 1)) { status('Choose a whole number of family members, at least one.'); return; }
    submitting = true;
    $('registrationFields').disabled = true;
    status('Reserving your seats…');
    try {
      const { registration } = await window.AppAPI.registerForDinner(dinnerId, {
        bringingFamily, familySeats, dietaryNotes: $('dietaryNotes').value,
        familyDietaryNotes: bringingFamily ? $('familyDietaryNotes').value : ''
      });
      $('registrationForm').hidden = true;
      $('registrationSuccess').hidden = false;
      status(`You're registered! ${registration.seatsReserved} seat(s) reserved, including you. The host can now see your registration and dietary needs.`);
    } catch (error) {
      const message = error.message;
      await load(); // Refresh eligibility and seats if another guest took the last place.
      status(message);
    } finally {
      submitting = false;
      $('registrationFields').disabled = false;
    }
  });
  load();
})();
