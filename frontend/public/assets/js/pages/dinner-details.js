(() => {
  'use strict';
  const API=window.AppAPI,D=window.DinnerUI,$=id=>document.getElementById(id);
  const id=new URLSearchParams(location.search).get('event');let event,sequence=0;
  function render(data){
    event=data;const archived=data.cancelled || data.status==='completed' || Date.parse(data.endAt)<=API.now();
    $('eventTheme').textContent=data.title;$('eventCategory').textContent=data.category;$('eventDescription').textContent=data.description;
    $('eventDate').textContent=D.dateText(data.startAt);$('eventLocation').textContent=data.location;
    $('eventStatus').textContent=data.cancelled?'Cancelled':archived?'Completed':'Upcoming';
    $('capacityCounter').textContent=`${data.summary.seatsReserved} / ${data.capacity} spots filled`;$('capacityProgress').max=data.capacity;$('capacityProgress').value=data.summary.seatsReserved;
    $('guestCount').textContent=`${data.summary.studentSignups} student sign-up(s)`;
    $('eventNotice').textContent=(data.cancelled?'This dinner was cancelled.':archived?'This dinner has ended.':'Your dinner details are up to date.')+(data.cancellationCount?` ${data.cancellationCount} registration(s) cancelled. The roster and seat count reflect those cancellations.`:'');
    $('updateDinner').parentElement.hidden=!data.canEdit;$('updateDinner').disabled=!data.canEdit;$('cancelDinner').disabled=!data.canEdit;
    document.querySelector('.sidebar').hidden=archived;document.querySelector('.dietary-summary').hidden=archived;document.querySelector('.layout').classList.toggle('archive-layout',archived);
    $('rosterHeading').parentElement.nextElementSibling.textContent=data.status==='completed'?'Registered guests, dietary needs, and recorded attendance.':'Guests are shown by anonymous nickname, with dietary needs for the guest and any family guests.';
    $('rosterList').replaceChildren();const diets=new Set();
    for(const guest of data.participants){
      const row=D.el('tr'),name=D.el('td'),diet=D.el('td');
      name.append(D.el('span',guest.name || guest.nickname,'guest-name'),D.el('span',guest.familySeats?`With ${guest.familySeats} family guest(s)`:'Coming alone','guest-year'));
      diet.append(D.el('div','Guest: '+guest.diet));if(guest.diet!=='None')diets.add(guest.diet);
      if(guest.familySeats){diet.append(D.el('div','Family guests: '+guest.plusOneDiet,'guest-year'));if(guest.plusOneDiet!=='None')diets.add(guest.plusOneDiet);}
      const attendance=data.attendance?.[guest.id];row.append(name,diet,D.el('td',data.cancelled?'Not applicable':attendance?{present:'Present',absent:'Absent',excused:'Excused Absence'}[attendance]:'Not recorded','attendance-cell'));$('rosterList').append(row);
    }
    if(!data.participants.length){const row=D.el('tr'),cell=D.el('td','No active registrations.');cell.colSpan=3;row.append(cell);$('rosterList').append(row);}
    $('dietarySummary').textContent=diets.size?[...diets].join(' · '):'No dietary restrictions reported.';
    // This story reads attendance; recording attendance remains a separate workflow.
    $('checkInSection').hidden=true;
  }
  async function load(){const current=++sequence;
    try{if(!id)throw Error('Choose a dinner from the host dashboard.');const {item}=await API.getHosted(id);if(current===sequence)render(item);}
    catch(error){if(current!==sequence)return;$('eventStatus').textContent='Unavailable';$('eventActionNotice').textContent=error.message;$('updateDinner').disabled=true;$('cancelDinner').disabled=true;}
  }
  $('updateDinner').addEventListener('click',()=>{
    if(!event?.canEdit)return;
    $('editTitle').value=event.title;$('editDescription').value=event.description;$('editLocation').value=event.location;$('editStartAt').step='60';$('editStartAt').value=D.easternInput(event.startAt);$('editCapacity').value=event.capacity;$('editError').hidden=true;$('editDialog').showModal();
  });
  $('discardUpdate').addEventListener('click',()=>$('editDialog').close());
  $('editDinnerForm').addEventListener('submit',async e=>{
    e.preventDefault();if(!$('editDinnerForm').reportValidity())return;
    const button=$('editDinnerForm').querySelector('[type=submit]');button.disabled=true;
    try{const start=$('editStartAt').value===D.easternInput(event.startAt)?new Date(event.startAt):D.easternToUTC($('editStartAt').value);if(!start)throw Error('Choose a valid Eastern Time.');
      const {item}=await API.updateHosted(id,{title:$('editTitle').value.trim(),description:$('editDescription').value.trim(),location:$('editLocation').value.trim(),capacity:Number($('editCapacity').value),startAt:start.toISOString(),endAt:new Date(start.getTime()+Date.parse(event.endAt)-Date.parse(event.startAt)).toISOString()});
      render(item);$('editDialog').close();$('eventActionNotice').textContent='Dinner updated. Registered students can see the latest details and update notice.';
    }catch(error){$('editError').textContent=error.message;$('editError').hidden=false;}finally{button.disabled=false;}
  });
  $('cancelDinner').addEventListener('click',()=>{if(event?.canEdit){$('cancelError').hidden=true;$('cancelDialog').showModal();}});
  $('keepDinner').addEventListener('click',()=>$('cancelDialog').close());
  $('confirmCancel').addEventListener('click',async()=>{
    $('confirmCancel').disabled=true;
    try{const {item}=await API.cancelHosted(id);render(item);$('cancelDialog').close();}
    catch(error){$('cancelError').textContent=error.message;$('cancelError').hidden=false;}finally{$('confirmCancel').disabled=false;}
  });
  for(const event of ['pageshow','focus','sessionchange'])window.addEventListener(event,load);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});window.setInterval(()=>{if(!document.hidden)load();},15000);load();
})();
