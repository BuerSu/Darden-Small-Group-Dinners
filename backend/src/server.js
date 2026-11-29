import {loadConfig} from './config/env.js';
import {DatabasePool} from './config/database.js';
import {DinnersRepository} from './repositories/dinners.repository.js';
import {DinnersService} from './services/dinners.service.js';
import {createApp} from './app.js';
let database;
try{
  const config=loadConfig();
  database=new DatabasePool({connectionString:config.databaseUrl,ssl:config.databaseSsl,caFile:config.caFile});
  const repository=new DinnersRepository(database.pool),service=new DinnersService(repository);
  // Fail clearly on unavailable databases or incompatible schemas; no local-data fallback.
  await repository.transaction(config.demoStudentId,async db=>{
    await db.query('SELECT id,dinner_id,student_id,status,family_seats,dietary_notes,family_dietary_notes,created_at,status_changed_at FROM dinner_app.registrations LIMIT 0');
    await db.query('SELECT id,host_id,title,topic_category,description,address,arrival_instructions,starts_at,ends_at,signup_deadline,guest_capacity,status,updated_at FROM dinner_app.dinners LIMIT 0');
    await db.query('SELECT id,kind,body,created_at FROM dinner_app.dinner_updates LIMIT 0');
  },{readOnly:true});
  if(config.authMode==='demo')for(const id of [config.demoStudentId,config.demoHostId]){
    if(!await service.actor(id))throw new Error('Configured sample profile was not found. Set the sample IDs in backend/.env.');
  }
  const server=createApp({service,config}).listen(config.port,config.host,()=>console.log(`Dinner app: http://${config.host}:${config.port}\nDatabase: PostgreSQL\nIdentity: ${config.authMode==='demo'?'local sample student / host':'Supabase Auth'}`));
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close(async()=>{await database.close();process.exit(0);}));
}catch(error){
  console.error('Startup failed:',error.code || (/DATABASE_URL|AUTH_MODE|Supabase Auth|Sample identity|sample profile|PORT|HTTPS|SECURE_COOKIES/.test(error.message)?error.message:'Check the database connection, SSL certificate, schema, and backend database permissions.'));
  if(database)await database.close().catch(()=>{});process.exitCode=1;
}
