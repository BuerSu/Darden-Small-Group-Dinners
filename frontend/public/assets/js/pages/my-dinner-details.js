(() => {
  'use strict';
  const API = window.AppAPI, V = window.RegistrationView, D = window.DinnerUI;
  const $ = id => document.getElementById(id);
  const id = new URLSearchParams(location.search).get('registration');
  const fields = {title:'Title',description:'Description',location:'Location',capacity:'Capacity',startAt:'Start time',endAt:'End time'};
  let item;
  let lastClockState;
  let sequence=0;
  function eligibility(){
    if(!item)return {canCancel:false,reason:'Registration unavailable.',deadline:NaN};
    const state={...item.cancellation,deadline:Date.parse(item.cancellation.deadline)};
    if(state.canCancel && API.now()>state.deadline){state.canCancel=false;state.reason='The 36-hour cancellation deadline has passed.';}
    return state;
  }
  function clockState() {
    return item ? `${eligibility().canCancel}:${V.status(item).label}` : '';
  }
  function formatValue(field,value) { return ['startAt','endAt'].includes(field) ? D.dateText(value) : String(value); }
  async function render() {
    const current=++sequence;
    try {
      const result=id?await API.getRegistration(id):null;
      if(current!==sequence)return;
      item=result?.item || null;
      if (!item) throw new Error('This registration was not found. Return to My dinners.');
      $('registrationContent').hidden = false; $('registrationError').hidden = true;
      const {event,registration,guest,updates} = item;
      $('registeredDinnerTitle').textContent = event.title;
      $('registeredDinnerCategory').textContent = event.category;
      $('registeredDinnerDescription').textContent = event.description;
      $('registeredDinnerTime').textContent = `${D.dateText(event.startAt)} – ${new Intl.DateTimeFormat('en-US',{timeZone:D.TIME_ZONE,hour:'numeric',minute:'2-digit'}).format(new Date(event.endAt))} ET`;
      $('registeredDinnerLocation').textContent = event.location;
      $('registeredDinnerCount').textContent = `${event.summary.studentSignups} student sign-up(s) · ${event.summary.seatsReserved} / ${event.capacity} seats`;
      $('registeredDinnerStatus').replaceChildren(V.badge(item));
      $('myRegistrationState').textContent = registration.status === 'cancelled' ? 'You cancelled your registration.' : event.cancelled ? 'The host cancelled this dinner.' : 'You are signed up.';
      $('myParty').textContent = guest?.familySeats ? `You + ${guest.familySeats} family guest(s) (${guest.familySeats+1} seats)` : 'Coming alone (1 seat)';
      $('myDiet').textContent = guest?.diet || 'None';
      $('companionDietRow').hidden = !guest?.plusOne;
      $('myCompanionDiet').textContent = guest?.plusOneDiet || 'Not provided';
      const state = eligibility();
      $('myCancellationDeadline').textContent = Number.isFinite(state.deadline) ? `Cancel by ${D.dateText(state.deadline)}` : 'Cancellation deadline unavailable';
      $('myCancellationReason').textContent = state.canCancel ? 'Cancellation is available.' : state.reason;
      $('cancelMyRegistration').disabled = !state.canCancel;
      $('dinnerAwarenessNotice').textContent = event.cancelled || event.status === 'cancelled'
        ? 'This dinner has been cancelled by the host. Please do not attend.'
        : registration.status === 'cancelled' ? 'Your registration is cancelled. The host roster and reserved seat count have been updated.'
        : updates.length ? 'The host changed this dinner. Review the latest details and the update history below.'
        : 'These are the latest dinner details. Check here before you go.';
      $('dinnerChanges').replaceChildren();
      if (!updates.length) $('dinnerChanges').append(D.el('p',event.cancelled?'This dinner was cancelled by the host.':'No host updates since your sign-up.','section-intro'));
      for (const update of updates) {
        const entry = D.el('article',undefined,'update-item');
        entry.append(D.el('h3',update.kind === 'event-cancelled' ? 'Dinner cancelled' : 'Dinner details updated'),D.el('p',D.dateText(update.at),'guest-year'));
        if (update.changes) for (const change of update.changes) {
          entry.append(D.el('p',`${fields[change.field] || change.field}: ${formatValue(change.field,change.before)} → ${formatValue(change.field,change.after)}`,'section-intro'));
        }
        else entry.append(D.el('p',update.message,'section-intro'));
        $('dinnerChanges').append(entry);
      }
      lastClockState = clockState();
    } catch(error) { if(current!==sequence)return;item=null;lastClockState='';$('registrationContent').hidden=true;$('cancelMyRegistration').disabled=true;V.showError($('registrationError'),error); }
  }
  $('cancelMyRegistration').addEventListener('click',async()=>{
    await render(); if (!item || $('cancelMyRegistration').disabled) return;
    $('cancelRegistrationError').hidden = true;
    $('cancelRegistrationQuestion').textContent = `Cancel your registration for “${item.event.title}”${item.guest?.familySeats?`, including ${item.guest.familySeats} family guest(s)`:''}?`;
    $('cancelRegistrationDialog').showModal();
  });
  $('keepMyRegistration').addEventListener('click',()=>$('cancelRegistrationDialog').close());
  $('confirmRegistrationCancel').addEventListener('click',async()=>{
    try {
      // Re-read the current start time and deadline on the server on confirmation.
      $('confirmRegistrationCancel').disabled=true;
      await API.cancelRegistration(id); $('cancelRegistrationDialog').close(); await render();
      window.AppUI.toast('Registration cancelled. The host roster has been updated.','success');
    } catch(error) {
      $('cancelRegistrationError').textContent = error.message+' Refresh your registration status before trying again.';
      $('cancelRegistrationError').hidden = false; await render();
    } finally { $('confirmRegistrationCancel').disabled=false; }
  }); for(const event of ['pageshow','focus','sessionchange'])window.addEventListener(event,render);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)render();});
  window.setInterval(()=>{if(clockState()!==lastClockState)render();},1000);
  window.setInterval(()=>{if(!document.hidden)render();},15000); render();
})();
