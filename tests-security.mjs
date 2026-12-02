import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {defaults,validate} from './model.js';

test('PostgreSQL: RLS, RPC, conflictos y borrado aíslan los datos de dos usuarios',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
 grant usage on schema auth,public to anon,authenticated;
 grant execute on function auth.uid(),auth.jwt() to anon,authenticated;
 insert into auth.users values ('11111111-1111-1111-1111-111111111111'),('22222222-2222-2222-2222-222222222222');`);
 await db.exec(await readFile('supabase/migrations/202612030001_user_progress.sql','utf8'));
 const doc=validate(defaults());
 const login=async id=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.query("select set_config('request.jwt.claims',$1,false)",['{}']);await db.exec('set role authenticated')};
 const save=(value,revision)=>db.query('select public.save_progress($1::jsonb,$2) as result',[JSON.stringify(value),revision]);
 await db.exec('set role anon');await assert.rejects(()=>db.query('select * from public.user_progress'),/permission denied/);await assert.rejects(()=>save(doc,0),/permission denied/);
 await login('11111111-1111-1111-1111-111111111111');assert.equal((await save(doc,0)).rows[0].result.revision,1);
 await assert.rejects(()=>save(doc,0),/VF_CONFLICT/);
 await assert.rejects(()=>db.query('update public.user_progress set document=null'),/permission denied/);
 await assert.rejects(()=>db.query('delete from public.user_progress'),/permission denied/);
 await login('22222222-2222-2222-2222-222222222222');assert.equal((await db.query('select * from public.user_progress')).rows.length,0);
 await assert.rejects(()=>save(doc,1),/VF_CONFLICT/);
 const b={...doc,cravings:[123]};await save(b,0);
 assert.deepEqual((await db.query('select document from public.user_progress')).rows.map(r=>r.document.cravings),[[123]]);
 await login('11111111-1111-1111-1111-111111111111');assert.deepEqual((await db.query('select document from public.user_progress')).rows[0].document.cravings,[]);
 const deleted=await db.query('select public.save_progress(null,1) as result');assert.equal(deleted.rows[0].result.document,null);assert.equal(deleted.rows[0].result.revision,2);
 await assert.rejects(()=>save(doc,1),/VF_CONFLICT/);
 await db.query("select set_config('request.jwt.claims',$1,false)",['{"is_anonymous":true}']);await assert.rejects(()=>save(doc,2),/Authentication required/);
 await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub','',false)");await db.query("select set_config('request.jwt.claims','{}',false)");await db.exec('set role authenticated');await assert.rejects(()=>save(doc,0),/Authentication required/);
 }finally{await db.close()}
});
