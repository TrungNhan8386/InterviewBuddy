import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createTestDatabase,USER_B} from './interview-next-db.mjs';
import {savedPlanPayload} from './planning-fixtures.mjs';
test('progress RPC persists, rejects foreign/stale plans, honours lease and does not consume quota',async t=>{
 const s=await createTestDatabase();t.after(()=>s.db.close());await s.db.exec('reset role');
 for(const f of ['20261107000000_settings_data.sql','20261125000000_practice_plans.sql','20261204000000_planning_progress.sql'])await s.db.exec(await readFile(new URL('../supabase/migrations/'+f,import.meta.url),'utf8'));
 await s.user();const rpc=async(n,a=[])=>(await s.db.query(`select public.${n}(${a.map((_,i)=>'$'+(i+1)).join(',')}) r`,a)).rows[0].r;
 const claim=await rpc('claim_practice_plan',['a'.repeat(64)]);
 const p=await rpc('finish_practice_plan',[claim.token,'a'.repeat(64),savedPlanPayload()]);
 const updated=await rpc('update_practice_plan_task',[p.id,'2026-11-25',true]);assert.equal(updated.tasks[0].completed,true);
 assert.equal((await rpc('read_practice_plan')).tasks[0].completed,true);
 assert.equal((await rpc('update_practice_plan_task',[p.id,'2026-11-25',true])).progressVersion,1);
 await s.user(USER_B);assert.equal((await rpc('update_practice_plan_task',[p.id,'2026-11-25',false])).error,'NOT_FOUND');
 await s.user();assert.equal((await rpc('update_practice_plan_task',['00000000-0000-4000-8000-000000000099','2026-11-25',false])).error,'PLAN_CHANGED');
 assert.equal((await rpc('claim_practice_plan_versioned',['b'.repeat(64),p.id,0])).error,'PLAN_CHANGED');
 const next=await rpc('claim_practice_plan_versioned',['b'.repeat(64),p.id,1]);assert.equal(next.kind,'claimed');
 assert.equal((await rpc('update_practice_plan_task',[p.id,'2026-11-25',false])).error,'GENERATION_IN_PROGRESS');
 await rpc('release_practice_plan',[next.token]);
 assert.equal((await rpc('update_practice_plan_task',[p.id,'2026-11-25',false])).tasks[0].completed,false);
 await s.db.exec('reset role');
 const usage=(await s.db.query('select count from public.practice_plan_usage')).rows[0].count;assert.equal(usage,2);
});

test('RPC boundary rejects a missing plan identity and a stored task without a criterion',async t=>{
 const s=await createTestDatabase();t.after(()=>s.db.close());await s.db.exec('reset role');
 for(const f of ['20261107000000_settings_data.sql','20261125000000_practice_plans.sql','20261204000000_planning_progress.sql'])await s.db.exec(await readFile(new URL('../supabase/migrations/'+f,import.meta.url),'utf8'));
 const follow=new URL('../supabase/migrations/20261204020000_planning_review_fixes.sql',import.meta.url);
 await s.db.exec(await readFile(follow,'utf8'));
 await s.user();const rpc=async(n,a=[])=>(await s.db.query(`select public.${n}(${a.map((_,i)=>'$'+(i+1)).join(',')}) r`,a)).rows[0].r;
 const claim=await rpc('claim_practice_plan',['a'.repeat(64)]);
 const p=await rpc('finish_practice_plan',[claim.token,'a'.repeat(64),savedPlanPayload()]);
 await t.test('null identity cannot mutate a task',async()=>{
 assert.equal((await rpc('update_practice_plan_task',[null,p.dates[0],true])).error,'BAD_INPUT');
 assert.equal((await rpc('read_practice_plan')).tasks[0].completed,false);
 });
 await t.test('stored payload validator requires the actual criterion',async()=>{
 const missing={...savedPlanPayload(),general:false,weakCriteria:['clarity'],sourceSessionId:'00000000-0000-4000-8000-000000000011'};
 delete missing.tasks[0].criterion;
 await s.db.exec('reset role');assert.equal(await rpc('valid_practice_plan_payload',[missing]),false);
 });
});

test('replan SQL protects completed work and internal RPC, and permits changed priorities',async t=>{
 const s=await createTestDatabase();t.after(()=>s.db.close());await s.db.exec('reset role');
 for(const f of ['20261107000000_settings_data.sql','20261125000000_practice_plans.sql','20261204000000_planning_progress.sql'])await s.db.exec(await readFile(new URL('../supabase/migrations/'+f,import.meta.url),'utf8'));
 await s.user();const rpc=async(n,a=[])=>(await s.db.query(`select public.${n}(${a.map((_,i)=>'$'+(i+1)).join(',')}) r`,a)).rows[0].r;
 const dates=(await s.db.query("select to_char((now() at time zone 'Asia/Ho_Chi_Minh')::date+i,'YYYY-MM-DD') d from generate_series(-1,1) i")).rows.map(r=>r.d);
 const payload={...savedPlanPayload(),dates,interviewDate:dates[2],remainingDays:3,tasks:dates.map(date=>({...savedPlanPayload().tasks[0],date}))};
 const c=await rpc('claim_practice_plan',['a'.repeat(64)]);const p=await rpc('finish_practice_plan_context',[c.token,'a'.repeat(64),payload,{},false]);assert.ok(p.id);
 await rpc('update_practice_plan_task',[p.id,dates[0],true]);
 const source=await s.session();await s.db.query("update public.interview_sessions set status='completed' where id=$1",[source]);
 const next=await rpc('claim_practice_plan_versioned',['b'.repeat(64),p.id,1]);
 const changed={...payload,general:false,weakCriteria:['content'],sourceSessionId:source,tasks:payload.tasks.map((t,i)=>i===0?{...t,completed:true}:{...t,criterion:'content',task:'Updated task'})};
 const bad=structuredClone(changed);bad.tasks[0].task='Overwrite completed work';
 assert.equal((await rpc('finish_practice_plan_context',[next.token,'b'.repeat(64),bad,{},true])).error,'INVALID_OUTPUT');
 assert.equal((await rpc('read_practice_plan')).id,p.id);
 const result=await rpc('finish_practice_plan_context',[next.token,'b'.repeat(64),changed,{handledMissed:[]},true]);
 assert.ok(result.id);assert.notEqual(result.id,p.id);assert.equal(result.tasks[0].completed,true);assert.equal(result.tasks[0].criterion,'clarity');
 assert.equal((await rpc('update_practice_plan_task',[p.id,dates[1],true])).error,'PLAN_CHANGED');
 await assert.rejects(rpc('finish_practice_plan_internal',[next.token,'b'.repeat(64),changed]),{code:'42501'});
});
