(() => {
'use strict';
const { TIME_ZONE, HOST, sampleEvents, seatCount, el, dateText, easternInput, easternToUTC } = window.DinnerUI;
const $ = id => document.getElementById(id);
const STORAGE_KEY = 'darden-small-group-dinners-v1';
const showToast = window.AppUI.toast;
    let selectedTime = '';
    function syncDateTime() {
      $('dateTime').value = $('eventDate').value && selectedTime ? `${$('eventDate').value}T${selectedTime}` : '';
    }
    function closeTimePicker(restoreFocus = false) {
      $('timePanel').hidden = true;
      $('timeToggle').setAttribute('aria-expanded', 'false');
      if (restoreFocus) $('timeToggle').focus();
    }
    $('timeToggle').addEventListener('click', () => {
      const opening = $('timePanel').hidden;
      $('timePanel').hidden = !opening;
      $('timeToggle').setAttribute('aria-expanded', String(opening));
      if (opening) $('timeHour').focus();
    });
    document.querySelectorAll('[data-minute]').forEach(button => button.addEventListener('click', () => {
      const hour = Number($('timeHour').value);
      const period = $('timePeriod').value;
      selectedTime = `${String(hour % 12 + (period === 'PM' ? 12 : 0)).padStart(2, '0')}:${button.dataset.minute}`;
      $('timeToggle').textContent = `${hour}:${button.dataset.minute} ${period}`;
      syncDateTime();
      closeTimePicker(true);
    }));
    $('eventDate').addEventListener('change', syncDateTime);
    document.addEventListener('click', event => {
      if (!$('timePicker').contains(event.target)) closeTimePicker();
    });
    $('timePicker').addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); closeTimePicker(true); }
    });
    $('timePicker').addEventListener('focusout', event => {
      if (!$('timePicker').contains(event.relatedTarget)) closeTimePicker();
    });
    function refreshDateMin() { $('eventDate').min = easternInput(new Date()).slice(0, 10); }
    function resetForm() {
      $('createDinnerForm').reset(); selectedTime = ''; $('dateTime').value = '';
      $('timeToggle').textContent = 'Choose a time'; closeTimePicker(); clearErrors(); refreshDateMin();
    }
    function resetToDefaults() { resetForm(); showToast('Form cleared.','info'); }
    function clearErrors() {
      for (const id of ['category','theme','description','eventDate','timeToggle','streetNumber','streetName','address2','city','state','zip','capacity']) $(id).classList.remove('border-red-500');
      for (const id of ['categoryError','themeError','descriptionError','dateError','locationError','capacityError','bannerError']) $(id).classList.add('hidden');
    }
    function markError(field, error, message, errors) {
      $(field).classList.add('border-red-500'); $(error).classList.remove('hidden'); errors.push(message);
    }
    function handleFormSubmit(event) {
      event.preventDefault(); clearErrors();
      const errors=[];
      const category=$('category').value, theme=$('theme').value.trim(), description=$('description').value.trim();
      const dateTime=$('dateTime').value, utc=easternToUTC(dateTime);
      const streetNumber=$('streetNumber').value.trim(), streetName=$('streetName').value.trim(), address2=$('address2').value.trim();
      const city=$('city').value.trim(), state=$('state').value.trim().toUpperCase(), zip=$('zip').value.trim();
      const capacity=Number($('capacity').value);
      if (!category) markError('category','categoryError','Topic category is required.',errors);
      if (!theme) markError('theme','themeError','Discussion theme is required.',errors);
      if (!description) markError('description','descriptionError','A dinner description is required.',errors);
      if (!utc || utc.getTime()<=Date.now() || !/:(00|15|30|45)$/.test(dateTime)) {
        markError('eventDate','dateError','Choose a future valid Eastern Time date and a time in 15-minute increments.',errors);
        $('timeToggle').classList.add('border-red-500');
      }
      const addressInvalid = [
        ['streetNumber', !streetNumber], ['streetName', !streetName], ['city', !city],
        ['state', !/^[A-Z]{2}$/.test(state)], ['zip', !/^\d{5}(-\d{4})?$/.test(zip)]
      ];
      if (addressInvalid.some(([, invalid]) => invalid)) {
        addressInvalid.forEach(([id, invalid]) => { if (invalid) $(id).classList.add('border-red-500'); });
        $('locationError').classList.remove('hidden');
        errors.push('Street number, street name, city, state and ZIP are required. State must have two letters and ZIP must be valid.');
      }
      if (!$('capacity').value || !Number.isInteger(capacity) || capacity<3 || capacity>10) markError('capacity','capacityError','Capacity must be between 3 and 10 guests.',errors);
      if (errors.length) {
        $('bannerErrorContent').textContent = 'Please fix: '+errors.join(' ');
        $('bannerError').classList.remove('hidden'); showToast('Please fix the highlighted fields.','error'); return;
      }
      try {
        const events = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        if (!Array.isArray(events)) throw new Error('Invalid saved events');
        events.unshift({id:Date.now(),category,theme,description,dateTime,dateUTC:utc.toISOString(),streetNumber,streetName,address2,city,state,zip,country:'USA',capacity,filled:0});
        localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
      } catch(err) {
        showToast('Unable to save in this browser. Check that browser storage is available and try again.','error'); return;
      }
      resetForm(); showToast('Dinner event created successfully!','success');
    }
    refreshDateMin();

$('createDinnerForm').addEventListener('submit',handleFormSubmit);
$('clearForm').addEventListener('click',resetToDefaults);
})();
