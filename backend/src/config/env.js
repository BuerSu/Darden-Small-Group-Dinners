import {resolve} from 'node:path';
import {requireUuid} from '../errors.js';
export function loadConfig(env=process.env) {
  const authMode=env.AUTH_MODE || 'demo';
  if(!['demo','supabase'].includes(authMode))throw new Error('AUTH_MODE must be demo or supabase.');
  if(!env.DATABASE_URL)throw new Error('Set DATABASE_URL in backend/.env. This application requires PostgreSQL and never falls back to browser data.');
  const host=env.HOST || (authMode==='demo'?'127.0.0.1':'0.0.0.0');
  if(authMode==='demo' && (env.NODE_ENV==='production' || !['127.0.0.1','localhost','::1'].includes(host)))throw new Error('Sample identity is local-only. Use Supabase Auth for deployment.');
  if(authMode==='supabase' && (!env.SUPABASE_URL || !(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY)))throw new Error('Supabase Auth needs SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.');
  if(authMode==='supabase' && new URL(env.SUPABASE_URL).protocol!=='https:')throw new Error('Use HTTPS for Supabase Auth.');
  if(env.NODE_ENV==='production' && env.SECURE_COOKIES!=='true')throw new Error('Set SECURE_COOKIES=true in production.');
  const port=Number(env.PORT || 3000);
  if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid PORT.');
  return {authMode,host,port,databaseUrl:env.DATABASE_URL,databaseSsl:env.DATABASE_SSL!=='false',
    caFile:env.DATABASE_CA_FILE?resolve(env.DATABASE_CA_FILE):undefined,
    demoStudentId:requireUuid(env.DEMO_STUDENT_ID || 'd4de0000-1000-4000-8000-000000000002','Sample student'),
    demoHostId:requireUuid(env.DEMO_HOST_ID || 'd4de0000-1000-4000-8000-000000000001','Sample host'),
    supabaseUrl:env.SUPABASE_URL?.replace(/\/$/,''),supabaseKey:env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY,
    secureCookies:env.SECURE_COOKIES==='true'};
}
