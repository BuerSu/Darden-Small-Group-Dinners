(() => {
'use strict';
const { TIME_ZONE, HOST, sampleEvents, seatCount, el, dateText, easternInput, easternToUTC } = window.DinnerUI;
const $ = id => document.getElementById(id);
// Sample-only presentation: completed/cancelled dinners are grouped into history.
const hosted=sampleEvents.filter(event=>event.hostId===HOST);
const isPast=event=>event.cancelled||event.status==='cancelled'||event.status==='completed'||Date.parse(event.endAt)<=Date.now();
const upcoming=hosted.filter(event=>!isPast(event)).sort((a,b)=>Date.parse(a.startAt)-Date.parse(b.startAt));
const past=hosted.filter(isPast).sort((a,b)=>Date.parse(b.startAt)-Date.parse(a.startAt));
function renderDinners(events,containerId){
 const container=$(containerId);
 if(!events.length){container.append(el('p',containerId==='pastEventsList'?'No past dinners yet.':'No upcoming dinners yet.','section-intro'));return;}
 for(const event of events){
  const row=el('a',undefined,'dinner-link');row.href=`dinner-event-details.html?event=${encodeURIComponent(event.id)}`;
  const title=el('div');title.append(el('strong',event.title),el('span',event.category,'guest-year'));
  const detail=el('div');detail.append(el('span',dateText(event.startAt)),el('span',event.location,'guest-year'));
  const status=el('div');
  if(isPast(event))status.append(el('span',event.cancelled||event.status==='cancelled'?'Cancelled':'Completed','badge'));
  else status.append(el('span',`${seatCount(event)} / ${event.capacity} seats`));
  row.append(title,detail,status);container.append(row);
 }
}
renderDinners(upcoming,'eventsList');renderDinners(past,'pastEventsList');

})();
