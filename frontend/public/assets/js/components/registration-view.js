/* Presentation helpers shared by the participant list and detail pages. */
(() => {
  'use strict';
  const D = window.DinnerUI;
  function status(item) {
    const {event, registration} = item;
    if (event.cancelled || event.status === 'cancelled') return {label:'Dinner cancelled',tone:'cancelled'};
    if (registration.status === 'cancelled') return {label:'Registration cancelled',tone:'cancelled'};
    if (event.status === 'completed' || Date.parse(event.endAt) <= (window.AppAPI?.now() ?? Date.now())) return {label:'Completed',tone:'neutral'};
    if (Date.parse(event.startAt) <= (window.AppAPI?.now() ?? Date.now())) return {label:'In progress',tone:'neutral'};
    if ((event.summary?.studentSignups ?? event.participants?.length ?? 0) < 3) return {label:'Awaiting minimum sign-ups',tone:'pending'};
    return {label:'Confirmed',tone:'confirmed'};
  }
  function badge(item) { const state = status(item); return D.el('span',state.label,`badge status-${state.tone}`); }
  function isArchived(item) {
    return item.registration.status === 'cancelled' || item.event.cancelled || item.event.status === 'cancelled' || item.event.status === 'completed' || Date.parse(item.event.endAt) <= (window.AppAPI?.now() ?? Date.now());
  }
  function showError(element,error) {
    element.textContent = error.message;
    element.hidden = false;
  }
  window.RegistrationView = {status,badge,isArchived,showError};
})();
