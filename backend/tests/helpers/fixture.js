import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {DinnersRepository} from '../../src/repositories/dinners.repository.js';
import {DinnersService} from '../../src/services/dinners.service.js';
import {createApp} from '../../src/app.js';
export const user=n=>`d4de0000-1000-4000-8000-${String(n).padStart(12,'0')}`;
export const event=n=>`d4de4242-2000-4000-8000-${String(n).padStart(12,'0')}`;
export const registration=n=>`d4de4242-3000-4000-8000-${String(n).padStart(12,'0')}`;
export async function fixture(t,{http=false}={}){
 const db=new PGlite();
 await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);');
 await db.exec(await readFile(new URL('../fixtures/v2-tables.sql',import.meta.url),'utf8'));
 for(let n=1;n<=4;n++){
  await db.query('INSERT INTO auth.users(id) VALUES($1)',[user(n)]);
  await db.query("INSERT INTO dinner_app.profiles(id,full_name,account_status) VALUES($1,$2,'active')",[user(n),['','Maya Host','Arjun Student','Priya Guest','Lucas Guest'][n]]);
 }
 await db.query('INSERT INTO dinner_app.dietary_preferences(profile_id,is_vegetarian) VALUES($1,true)',[user(2)]);
 for(const [n,hours,status] of [[1,72,'open'],[2,24,'open'],[3,96,'cancelled'],[4,-72,'completed']]){
  const start=new Date(Date.now()+hours*3600000),end=new Date(start.getTime()+7200000);
  await db.query(`INSERT INTO dinner_app.dinners(id,host_id,title,description,address,starts_at,ends_at,signup_deadline,guest_capacity,status)
   VALUES($1,$2,$3,'Detailed topic for dinner','Pavilion IX',$4,$5,$4,6,$6)`,[event(n),user(1),'Dinner '+n,start,end,status]);
  await db.query(`INSERT INTO dinner_app.registrations(id,dinner_id,student_id,status,family_seats,dietary_notes,family_dietary_notes,created_at)
   VALUES($1,$2,$3,$4,1,'Vegetarian','Nut allergy',now()-interval '2 days')`,[registration(n),event(n),user(2),status==='completed'?'attended':'reserved']);
 }
 for(const n of [3,4])await db.query(`INSERT INTO dinner_app.registrations(id,dinner_id,student_id,status,dietary_notes) VALUES($1,$2,$3,'reserved','None')`,[registration(n+10),event(1),user(n)]);
 await db.query("INSERT INTO dinner_app.dinner_updates(dinner_id,kind,body,created_at) VALUES($1,'details_changed','The location has changed.',now()-interval '1 hour')",[event(1)]);
 await db.exec("CREATE FUNCTION public.cancel_registration(uuid) RETURNS void LANGUAGE sql AS 'SELECT NULL::void';");
 await db.exec(await readFile(new URL('../../../database/migrations/003_participant_api_access.sql',import.meta.url),'utf8'));
 await db.exec('SET ROLE dinner_api_backend');
 // PGlite uses one connection. Serialize transactions in the test adapter, while
 // production pg.Pool uses distinct connections and PostgreSQL row locks.
 let tail=Promise.resolve();const queries=[];
 const pool={connect:async()=>{const before=tail;let release;tail=new Promise(resolve=>{release=resolve;});await before;
  return {query:async(sql,args)=>{queries.push(sql);return db.query(sql,args);},release};}};
 const repo=new DinnersRepository(pool),service=new DinnersService(repo);
 const config={authMode:'demo',demoStudentId:user(2),demoHostId:user(1),secureCookies:false};
 let server,url;
 if(http){server=createApp({service,config,logger:{error(){}}}).listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));url=`http://127.0.0.1:${server.address().port}`;}
 t.after(async()=>{if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await db.close();});
 return {db,repo,service,config,queries,url,
  request:async(path,options={})=>{const response=await fetch(url+path,options);return {response,body:await response.json()};}};
}
