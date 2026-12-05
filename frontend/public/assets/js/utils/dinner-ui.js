/* Shared display helpers. No dinner data lives here — pages get dinners
 * from the API (window.AppAPI) or, for the dashboard and simulator only,
 * from demo-data.js, which adds its sample events to window.DinnerUI. */
(() => {
'use strict';
const TIME_ZONE = 'America/New_York';
const seatCount = e => e.participants.reduce((n, g) => n + 1 + (g.plusOne ? 1 : 0), 0);
function el(tag, text, className) { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; }
function dateText(value) { return new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) + ' ET'; }
function easternInput(value) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value)).map(p => [p.type, p.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; }

function easternToUTC(input) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) return null;
  const [year, month, day, hour, minute] = input.match(/\d+/g).map(Number);
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const matches = [];
  // Check both DST offsets: reject nonexistent spring-forward times.
  for (const offset of [4, 5]) {
    const date = new Date(guess + offset * 3600000);
    if (easternInput(date) === input) matches.push(date);
  }
  return matches.length ? matches[0] : null;
}

window.DinnerUI = { TIME_ZONE, seatCount, el, dateText, easternInput, easternToUTC };
})();
