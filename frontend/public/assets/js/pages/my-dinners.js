(() => {
  'use strict';
  const API=window.AppAPI,V=window.RegistrationView,D=window.DinnerUI;
  const $=id=>document.getElementById(id);let sequence=0;
  function list(items,container){
    container.replaceChildren();
    if(!items.length){container.append(D.el('p','No dinners to show here yet.','section-intro'));return;}
    for(const item of items){
      const link=D.el('a',undefined,'dinner-link');link.href=`my-dinner-details.html?registration=${encodeURIComponent(item.registration.id)}`;
      const title=D.el('div');title.append(D.el('strong',item.event.title),D.el('span',item.event.category,'guest-year'));
      if(item.updates.length)title.append(D.el('span','Host update','update-label'));
      const when=D.el('div');when.append(D.el('span',D.dateText(item.event.startAt)),D.el('span',item.event.location,'guest-year'));
      link.append(title,when,V.badge(item));container.append(link);
    }
  }
  async function render(){
    const current=++sequence;
    try{
      const {items}=await API.listRegistrations();if(current!==sequence)return;
      list(items.filter(i=>!V.isArchived(i)).sort((a,b)=>Date.parse(a.event.startAt)-Date.parse(b.event.startAt)),$('myUpcomingDinners'));
      list(items.filter(V.isArchived).sort((a,b)=>Date.parse(b.event.startAt)-Date.parse(a.event.startAt)),$('myDinnerHistory'));
      $('registrationListError').hidden=true;
    }catch(error){if(current!==sequence)return;V.showError($('registrationListError'),error);$('myUpcomingDinners').replaceChildren();$('myDinnerHistory').replaceChildren();}
  }
  $('myUpcomingDinners').textContent='Loading your registrations…';
  for(const event of ['pageshow','focus','sessionchange'])window.addEventListener(event,render);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)render();});
  window.setInterval(()=>{if(!document.hidden)render();},15000);render();
})();
