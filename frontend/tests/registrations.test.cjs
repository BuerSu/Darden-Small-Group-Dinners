const {test}=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
async function setup(t){
 const doms=[];t.after(()=>{for(const dom of doms)dom.window.close();});
 const {fixture,user,event,registration}=await import('../../backend/tests/helpers/fixture.js');
 const f=await fixture(t,{http:true});
 async function open(page){
  const errors=[],console=new VirtualConsole();console.on('jsdomError',error=>errors.push(error.message));
  const response=await fetch(f.url+page),html=await response.text();
  const dom=new JSDOM(html,{url:f.url+page,resources:'usable',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:console,
   beforeParse(w){w.structuredClone=structuredClone;w.fetch=(input,options)=>fetch(new URL(input,w.location.href),options);w.HTMLElement.prototype.scrollIntoView=function(){};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};}});
  doms.push(dom);await new Promise(resolve=>dom.window.addEventListener('load',resolve));
  return {w:dom.window,d:dom.window.document,$:id=>dom.window.document.getElementById(id),errors};
 }
 return {...f,user,event,registration,open};
}
async function until(condition){const start=Date.now();while(!condition()){if(Date.now()-start>10000)throw Error('Timed out waiting for browser UI');await new Promise(resolve=>setTimeout(resolve,25));}}
test('browser -> HTTP API -> PostgreSQL cancellation persists and refreshes the host roster',async t=>{
 const f=await setup(t);const page=await f.open('/my-dinner-details.html?registration='+f.registration(1));
 await until(()=>!page.$('registrationContent').hidden);assert.equal(page.$('cancelMyRegistration').disabled,false);assert.match(page.$('myParty').textContent,/2 seats/);
 page.$('cancelMyRegistration').click();await until(()=>page.$('cancelRegistrationDialog').open);
 page.$('keepMyRegistration').click();assert.equal(page.$('cancelRegistrationDialog').open,false);
 page.$('cancelMyRegistration').click();await until(()=>page.$('cancelRegistrationDialog').open);page.$('confirmRegistrationCancel').click();
 await until(()=>page.$('myRegistrationState').textContent==='You cancelled your registration.');
 const stored=await f.service.get(f.user(2),f.registration(1));assert.equal(stored.item.registration.status,'cancelled');assert.equal(stored.item.event.summary.seatsReserved,2);
 const host=await f.open('/dinner-event-details.html?event='+f.event(1));await until(()=>host.$('eventTheme').textContent==='Dinner 1');
 assert.equal(host.d.querySelectorAll('#rosterList tr').length,2);assert.match(host.$('eventNotice').textContent,/1 registration\(s\) cancelled/);
 assert.equal(page.w.localStorage.length,0);assert.deepEqual(page.errors,[]);assert.deepEqual(host.errors,[]);
});
test('host browser updates and cancellation become visible on the participant page',async t=>{
 const f=await setup(t),host=await f.open('/dinner-event-details.html?event='+f.event(1));
 await until(()=>host.$('eventTheme').textContent==='Dinner 1');host.$('updateDinner').click();
 host.$('editLocation').value='Updated through the host UI';host.$('editDinnerForm').dispatchEvent(new host.w.Event('submit',{cancelable:true}));
 await until(()=>host.$('eventLocation').textContent==='Updated through the host UI');
 const student=await f.open('/my-dinner-details.html?registration='+f.registration(1));await until(()=>student.$('registeredDinnerLocation').textContent==='Updated through the host UI');
 assert.match(student.$('dinnerChanges').textContent,/host updated/);
 host.$('cancelDinner').click();host.$('confirmCancel').click();await until(()=>host.$('eventStatus').textContent==='Cancelled');
 student.w.dispatchEvent(new student.w.Event('focus'));await until(()=>student.$('dinnerAwarenessNotice').textContent.includes('cancelled by the host'));
 assert.equal(student.$('cancelMyRegistration').disabled,true);
});
test('closed cutoff cannot be bypassed by editing browser controls or directly calling the API',async t=>{
 const f=await setup(t),page=await f.open('/my-dinner-details.html?registration='+f.registration(2));
 await until(()=>!page.$('registrationContent').hidden);assert.equal(page.$('cancelMyRegistration').disabled,true);
 const response=await fetch(f.url+'/api/me/registrations/'+f.registration(2)+'/cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
 assert.equal(response.status,409);assert.equal((await response.json()).error.code,'CANCELLATION_DEADLINE');
 assert.equal((await f.service.get(f.user(2),f.registration(2))).item.registration.status,'reserved');
});
test('confirmation uses latest database start time after a host reschedule',async t=>{
 const f=await setup(t),page=await f.open('/my-dinner-details.html?registration='+f.registration(1));
 await until(()=>!page.$('registrationContent').hidden);page.$('cancelMyRegistration').click();await until(()=>page.$('cancelRegistrationDialog').open);
 const old=(await f.service.hostGet(f.user(1),f.event(1))).item;
 await f.service.hostChange(f.user(1),f.event(1),{title:old.title,description:old.description,location:old.location,capacity:6,startAt:new Date(Date.now()+24*3600000).toISOString(),endAt:new Date(Date.now()+26*3600000).toISOString()});
 page.$('confirmRegistrationCancel').click();await until(()=>!page.$('cancelRegistrationError').hidden);
 assert.match(page.$('cancelRegistrationError').textContent,/deadline has passed/);
 assert.equal((await f.service.get(f.user(2),f.registration(1))).item.registration.status,'reserved');
});
