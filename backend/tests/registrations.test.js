import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,user,event,registration} from './helpers/fixture.js';
import {cancellationState} from '../src/services/dinners.service.js';
import {loadConfig} from '../src/config/env.js';
test('JS cutoff is inclusive at 36 hours and handles DST instants',()=>{
 const d={starts_at:'2027-03-15T18:00:00-04:00',status:'open'},r={status:'reserved'},deadline=Date.parse(d.starts_at)-36*3600000;
 assert.equal(cancellationState(d,r,new Date(deadline)).canCancel,true);
 assert.equal(cancellationState(d,r,new Date(deadline+1)).code,'CANCELLATION_DEADLINE');
 assert.equal(cancellationState(d,r,new Date(deadline)).deadline,'2027-03-14T10:00:00.000Z');
});
test('database configuration never silently falls back or enables public sample identities',()=>{
 assert.throws(()=>loadConfig({}),/DATABASE_URL/);
 assert.throws(()=>loadConfig({DATABASE_URL:'postgresql://localhost/db',AUTH_MODE:'demo',NODE_ENV:'production'}),/local-only/);
 assert.throws(()=>loadConfig({DATABASE_URL:'postgresql://localhost/db',HOST:'0.0.0.0'}),/local-only/);
});
test('participant reads real v2 records, own dietary preferences, host changes, and privacy-safe counts',async t=>{
 const {service}=await fixture(t);const {items}=await service.list(user(2));assert.equal(items.length,4);
 const item=items.find(i=>i.event.id===event(1));assert.equal(item.event.summary.seatsReserved,4);assert.equal(item.event.summary.studentSignups,3);
 assert.equal(item.guest.familySeats,1);assert.match(item.guest.diet,/Vegetarian/);assert.equal(item.guest.plusOneDiet,'Nut allergy');assert.equal(item.updates.length,1);
 assert.equal(item.event.participants,undefined);assert.doesNotMatch(JSON.stringify(item),/Priya Guest|Lucas Guest/);
});
test('cancellation commits status/time, releases student and family seats, and updates host roster',async t=>{
 const {service,db,queries}=await fixture(t);const result=await service.cancel(user(2),registration(1));
 assert.equal(result.item.registration.status,'cancelled');assert.equal(result.item.event.summary.seatsReserved,2);
 const host=await service.hostGet(user(1),event(1));assert.equal(host.item.cancellationCount,1);assert.equal(host.item.participants.length,2);
 const stored=await db.query('SELECT status,status_changed_at FROM dinner_app.registrations WHERE id=$1',[registration(1)]);
 assert.equal(stored.rows[0].status,'cancelled');assert.ok(stored.rows[0].status_changed_at);
 const begin=queries.lastIndexOf('BEGIN');assert.ok(begin>=0);
 assert.ok(queries.some(sql=>sql.includes('dinner_app.dinners WHERE id=$1 FOR UPDATE')));
 assert.ok(queries.some(sql=>sql.includes('student_id=$2 FOR UPDATE')));
 assert.equal(queries.some(sql=>sql.includes('public.cancel_registration')),false);
});
test('deadline, ownership, completed and event-cancelled guards cannot be bypassed through requests',async t=>{
 const {service}=await fixture(t);
 await assert.rejects(service.cancel(user(2),registration(2)),e=>e.code==='CANCELLATION_DEADLINE');
 await assert.rejects(service.cancel(user(2),registration(3)),e=>e.code==='DINNER_CANCELLED');
 await assert.rejects(service.cancel(user(2),registration(4)),e=>e.code==='REGISTRATION_CLOSED');
 await assert.rejects(service.cancel(user(3),registration(1)),e=>e.status===404);
 await assert.rejects(service.get(user(3),registration(1)),e=>e.status===404);
 await assert.rejects(service.hostGet(user(2),event(1)),e=>e.status===404);
});
test('repeat cancellation is idempotent with no second capacity change',async t=>{
 const {service}=await fixture(t);const first=await service.cancel(user(2),registration(1)),again=await service.cancel(user(2),registration(1));
 assert.equal(first.item.event.summary.seatsReserved,again.item.event.summary.seatsReserved);assert.equal(again.item.registration.status,'cancelled');
});
test('reschedule and host cancellation are persisted with notices and affect cancellation eligibility',async t=>{
 const {service}=await fixture(t);const old=(await service.hostGet(user(1),event(1))).item;
 await service.hostChange(user(1),event(1),{title:old.title,description:old.description,location:'New venue',capacity:old.capacity,startAt:new Date(Date.now()+24*3600000).toISOString(),endAt:new Date(Date.now()+26*3600000).toISOString()});
 const changed=await service.get(user(2),registration(1));assert.equal(changed.item.event.location,'New venue');assert.equal(changed.item.cancellation.canCancel,false);assert.match(changed.item.updates[0].message,/location/);
 await assert.rejects(service.cancel(user(2),registration(1)),e=>e.code==='CANCELLATION_DEADLINE');
 await service.hostChange(user(1),event(1),null,{cancel:true});assert.equal((await service.get(user(2),registration(1))).item.event.status,'cancelled');
});
test('database rollback prevents partial cancellation when the response snapshot fails',async t=>{
 const {service,repo,db}=await fixture(t);const original=repo.dietary;repo.dietary=async()=>{throw Error('Injected read failure');};
 await assert.rejects(service.cancel(user(2),registration(1)),/Injected read failure/);repo.dietary=original;
 assert.equal((await db.query('SELECT status FROM dinner_app.registrations WHERE id=$1',[registration(1)])).rows[0].status,'reserved');
});
test('least-privilege role blocks foreign registration writes; legacy weaker RPC execution is revoked',async t=>{
 const {repo,db}=await fixture(t);
 const result=await repo.transaction(user(3),client=>client.query("UPDATE dinner_app.registrations SET status='cancelled' WHERE id=$1 RETURNING id",[registration(1)]));assert.equal(result.rows.length,0);
 await assert.rejects(repo.transaction(user(2),client=>client.query("UPDATE dinner_app.dinners SET title='Forbidden' WHERE id=$1",[event(1)])),e=>e.code==='42501');
 assert.equal((await db.query("SELECT has_function_privilege('authenticated','public.cancel_registration(uuid)','EXECUTE') allowed")).rows[0].allowed,false);
});
test('HTTP endpoints use server identity, enforce JSON/origin, and never expose server files',async t=>{
 const {request,url}=await fixture(t,{http:true});
 let result=await request('/api/me/registrations');assert.equal(result.response.status,200);assert.equal(result.body.items.length,4);assert.equal(result.response.headers.get('cache-control'),'no-store');
 result=await request('/api/me/registrations/'+registration(1)+'/cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({studentId:user(3)})});assert.equal(result.response.status,200);assert.equal(result.body.item.registration.status,'cancelled');
 result=await request('/api/me/registrations/'+registration(2)+'/cancel',{method:'POST'});assert.equal(result.response.status,415);
 result=await request('/api/me/registrations/'+registration(2)+'/cancel',{method:'POST',headers:{Origin:'https://attacker.test','Content-Type':'application/json'},body:'{}'});assert.equal(result.response.status,403);
 for(const path of ['/backend/.env','/backend/.env.example','/package.json','/.git/config'])assert.equal((await fetch(url+path)).status,404);
 assert.equal((await fetch(url+'/api/me/registrations/not-a-uuid')).status,400);
});
test('optional participant seed installs current-dated examples on the v2 tables without touching profiles',async t=>{
 const {db,service}=await fixture(t);
 await db.exec('RESET ROLE; DELETE FROM dinner_app.dinner_updates; DELETE FROM dinner_app.registrations; DELETE FROM dinner_app.dinners;');
 const {readFile}=await import('node:fs/promises');
 await db.exec(await readFile(new URL('../../database/seeds/004_participant_story_examples.sql',import.meta.url),'utf8'));
 await db.exec('SET ROLE dinner_api_backend');
 const {items}=await service.list(user(2));assert.equal(items.length,4);
 assert.equal(items.find(i=>i.event.id===event(1)).cancellation.canCancel,true);
 assert.equal(items.find(i=>i.event.id===event(2)).cancellation.canCancel,false);
 assert.equal((await service.cancel(user(2),registration(1))).item.event.summary.seatsReserved,2);
});
