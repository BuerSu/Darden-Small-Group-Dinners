(() => {
'use strict';
const { TIME_ZONE, HOST, sampleEvents, seatCount, el, dateText, easternInput, easternToUTC } = window.DinnerUI;
const $ = id => document.getElementById(id);
const simulator=document.body.dataset.page==='simulator';
const requested=new URLSearchParams(location.search).get('event') || '107';
let event=structuredClone(sampleEvents.find(e=>String(e.id)===requested)||sampleEvents.find(e=>e.id==='107'));
const original=structuredClone(event);
const statusLabels={present:'Present',absent:'Absent',excused:'Excused Absence'};
let cancelled=Boolean(event.cancelled || event.status==='cancelled');
const archived=!simulator && (cancelled || event.status==='completed' || Date.parse(event.endAt)<=Date.now());
let attendance=archived?{...(event.attendance || {})}:{},submitted=archived&&!cancelled&&event.participants.every(g=>Object.hasOwn(statusLabels,attendance[g.id])),stage=archived?'Completed':'Before dinner',previewDate=null;
function render(){
 // Hosts see each guest's real name; the future API will supply it from the database.
 const displayName=guest=>guest.name;
 $('rosterHeading').parentElement.nextElementSibling.textContent=event.status==='completed'&&!cancelled
  ? 'Guests who registered for this completed dinner, with dietary needs and recorded attendance.'
  : 'Guests who signed up for this dinner, with dietary needs for each guest and their plus-one.';
 // Historical dinner details retain attendance in the roster without planning panels.
 document.querySelector('.sidebar').hidden=archived;
 document.querySelector('.dietary-summary').hidden=archived;
 $('checkInSection').hidden=archived;
 document.querySelector('.layout').classList.toggle('archive-layout',archived);
 $('eventTheme').textContent=event.title;$('eventCategory').textContent=event.category;
 $('eventDescription').textContent=event.description;
 $('eventDate').textContent=previewDate || dateText(event.startAt);$('eventLocation').textContent=event.location;
 $('eventStatus').textContent=cancelled?'Cancelled':stage==='Before dinner'?'Upcoming':stage;
 $('capacityCounter').textContent=`${seatCount(event)} / ${event.capacity} spots filled`;
 $('capacityProgress').max=event.capacity;$('capacityProgress').value=seatCount(event);
 $('guestCount').textContent=`${event.participants.length} sign-ups · ${seatCount(event)} seats`;
 $('eventNotice').textContent=archived
  ? cancelled?'This dinner was cancelled. The registered guest list is retained for reference; attendance does not apply.':'This dinner has ended. Review its registered guests, dietary needs, and attendance below.'
  : cancelled?'This dinner is cancelled in this preview. Reload to restore the sample.':'Sample dinner for reviewing the page layout and controls.';
 $('updateDinner').parentElement.hidden=archived;
 $('capacityProgress').setAttribute('aria-label',archived?'Registered guest capacity':'Guest sign-up capacity');
 $('rosterList').replaceChildren();$('attendanceList').replaceChildren();
 const diets=new Set();
 event.participants.forEach((g,i)=>{
  const row=el('tr'),name=el('td'),diet=el('td');
  name.append(el('span',displayName(g),'guest-name'),el('span',g.plusOne?'With a plus-one':'Coming alone','guest-year'));
  diet.append(el('div',`Guest: ${g.diet || 'None'}`));
  if(g.diet&&g.diet!=='None')diets.add(g.diet);
  if(g.plusOne){diet.append(el('div',`Plus-one: ${g.plusOneDiet||'Not provided'}`,'guest-year'));if(g.plusOneDiet&&g.plusOneDiet!=='None')diets.add(g.plusOneDiet);}
  row.append(name,diet,el('td',cancelled?'Not applicable':archived?(statusLabels[attendance[g.id]] || 'Not recorded'):submitted?statusLabels[attendance[g.id]]:'Not submitted','attendance-cell'));$('rosterList').append(row);
  const group=el('fieldset'),choices=el('div',undefined,'choices');group.append(el('legend',displayName(g)));
  Object.entries(statusLabels).forEach(([value,label])=>{
   const option=el('label',undefined,'choice'),input=el('input');input.type='radio';input.name=`attendance-${i}`;input.value=value;input.required=true;input.checked=attendance[g.id]===value;
   input.addEventListener('change',()=>{attendance[g.id]=value;updateProgress();});option.append(input,document.createTextNode(label));choices.append(option);
  });group.append(choices);$('attendanceList').append(group);
 });
 if(!event.participants.length){const row=el('tr'),cell=el('td','No guests have signed up yet.');cell.colSpan=3;row.append(cell);$('rosterList').append(row);}
 $('dietarySummary').textContent=diets.size?[...diets].join(' · '):'No dietary restrictions reported.';
 $('checkInHeading').textContent=archived?'Attendance record':'Post-dinner check-in';
 $('checkInHeading').closest('section').querySelector('.section-intro').textContent=archived
  ? cancelled?'Attendance is not recorded for cancelled dinners.':'Review whether each registered guest was present, absent, or had an excused absence.'
  :'Mark each guest as Present, Absent, or Excused Absence.';
 $('checkInWaiting').hidden=archived&&!cancelled&&submitted;
 $('checkInWaiting').textContent=archived
  ? cancelled?'This dinner did not take place. No guests are marked absent.':submitted?'':'A complete attendance record is not available. Unrecorded statuses are shown as Not recorded.'
  :'Attendance controls are available here for preview. In the final app, check-in will open after dinner.';
 $('checkInForm').hidden=archived||submitted||cancelled;$('checkInComplete').hidden=!submitted||cancelled;
 $('checkInBadge').textContent=cancelled?'Not applicable':submitted?'Completed':archived?'Not recorded':'UI preview';
 $('updateDinner').disabled=archived||cancelled;$('cancelDinner').disabled=archived||cancelled;
 if(submitted){const counts=Object.keys(statusLabels).map(s=>event.participants.filter(g=>attendance[g.id]===s).length);$('attendanceSummary').textContent=`${counts[0]} present · ${counts[1]} absent · ${counts[2]} excused.`;}
 updateProgress();
 if(simulator){$('simStage').textContent=cancelled?'Cancelled':stage;$('simGuide').textContent='Use these controls to preview sample rosters and attendance states. Reloading restores the original sample.';}
}
function updateProgress(){const marked=Object.keys(attendance).length;$('attendanceProgress').textContent=`${marked} of ${event.participants.length} guests marked`;$('checkInProgress').max=Math.max(1,event.participants.length);$('checkInProgress').value=marked;$('submitCheckIn').disabled=marked!==event.participants.length;}
$('updateDinner').addEventListener('click',()=>{
 $('editTitle').value=event.title;$('editDescription').value=event.description;$('editLocation').value=event.location;
 $('editStartAt').value=easternInput(event.startAt);$('editCapacity').value=event.capacity;$('editError').hidden=true;$('editDialog').showModal();
});
$('discardUpdate').addEventListener('click',()=>$('editDialog').close());
$('editDinnerForm').addEventListener('submit',e=>{
 e.preventDefault();if(!$('editDinnerForm').reportValidity())return;
 event.title=$('editTitle').value.trim();event.description=$('editDescription').value.trim();event.location=$('editLocation').value.trim();event.capacity=Number($('editCapacity').value);
 // Display the chosen wall-clock value as entered; no backend scheduling logic runs.
 const parts=$('editStartAt').value.split('T');
 previewDate=parts.join(' · ')+' ET';$('editDialog').close();render();$('eventActionNotice').textContent='Preview updated. Changes reset when you reload this page.';
});
$('cancelDinner').addEventListener('click',()=>$('cancelDialog').showModal());
$('keepDinner').addEventListener('click',()=>$('cancelDialog').close());
$('confirmCancel').addEventListener('click',()=>{cancelled=true;$('cancelDialog').close();render();});
$('checkInForm').addEventListener('submit',e=>{e.preventDefault();if(!$('checkInForm').reportValidity())return;submitted=true;render();});
if(simulator){
 const pool=[...original.participants,{id:'extra-a',name:'Maria Lopez',nickname:'Lively Panda',diet:'Vegan',plusOne:false},{id:'extra-b',name:'Samuel Osei',nickname:'Brave Turtle',diet:'None',plusOne:false},{id:'extra-c',name:'Emily Chen',nickname:'Witty Fox',diet:'None',plusOne:false}];
 function sampleSeats(seats){let used=0;event.participants=[];for(const g of pool){const size=g.plusOne?2:1;if(used+size<=seats){event.participants.push(g);used+=size;}}attendance={};submitted=false;render();}
 $('simScenario').addEventListener('change',e=>sampleSeats(Number(e.target.value)));
 $('simAdd').addEventListener('click',()=>sampleSeats(Math.min(6,seatCount(event)+1)));
 $('simRemove').addEventListener('click',()=>sampleSeats(Math.max(0,seatCount(event)-1)));
 $('simStart').addEventListener('click',()=>{stage='In progress';render();});
 $('simFinish').addEventListener('click',()=>{stage='Finished';render();$('checkInSection').scrollIntoView({behavior:'smooth'});});
 $('simReset').addEventListener('click',()=>{event=structuredClone(original);attendance={};submitted=false;cancelled=false;stage='Before dinner';previewDate=null;$('eventActionNotice').textContent='';$('simScenario').value='4';render();});
}
render();


})();
