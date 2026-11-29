(() => {
  'use strict';
  const D=window.DinnerUI,API=window.AppAPI,$=id=>document.getElementById(id);let sequence=0;
  const isPast=e=>e.cancelled || e.status==='cancelled' || e.status==='completed' || Date.parse(e.endAt)<=API.now();
  function list(events,containerId){
    const container=$(containerId);container.replaceChildren();
    if(!events.length){container.append(D.el('p',containerId==='pastEventsList'?'No past dinners yet.':'No upcoming dinners yet.','section-intro'));return;}
    for(const event of events){
      const row=D.el('a',undefined,'dinner-link');row.href=`dinner-event-details.html?event=${encodeURIComponent(event.id)}`;
      const title=D.el('div');title.append(D.el('strong',event.title),D.el('span',event.category,'guest-year'));
      if(event.cancellationCount)title.append(D.el('span',`${event.cancellationCount} registration cancellation(s)`,'update-label'));
      const when=D.el('div');when.append(D.el('span',D.dateText(event.startAt)),D.el('span',event.location,'guest-year'));
      row.append(title,when,isPast(event)?D.el('span',event.cancelled?'Cancelled':'Completed','badge'):D.el('span',`${event.summary.seatsReserved} / ${event.capacity} seats`));container.append(row);
    }
  }
  async function render(){
    const current=++sequence;
    try{const {items}=await API.listHosted();if(current!==sequence)return;list(items.filter(e=>!isPast(e)).sort((a,b)=>Date.parse(a.startAt)-Date.parse(b.startAt)),'eventsList');list(items.filter(isPast).sort((a,b)=>Date.parse(b.startAt)-Date.parse(a.startAt)),'pastEventsList');}
    catch(error){if(current!==sequence)return;$('eventsList').replaceChildren(D.el('p',error.message,'field-error'));$('pastEventsList').replaceChildren();}
  }
  for(const event of ['pageshow','focus','sessionchange'])window.addEventListener(event,render);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)render();});window.setInterval(()=>{if(!document.hidden)render();},15000);render();
})();
