import test from 'node:test';import assert from 'node:assert/strict';
import {savedPlanPayload} from './planning-fixtures.mjs';
test('replan keeps completed tasks, consumes once, saves changed scores and then replays',async()=>{
 const {createReplanningService}=await import('../lib/planning/replan-service.mjs');
 let plan={...savedPlanPayload(),id:'00000000-0000-4000-8000-000000000021',progressVersion:1,contextMeta:{}};
 plan.tasks[0].completed=true;let calls=0,quota=0;
 const report={sessionId:'00000000-0000-4000-8000-000000000011',targetPosition:'Developer',criteria:{content:5,clarity:6}};
 const repository={read:async()=>plan,context:async()=>report,claimVersioned:async()=>({kind:'claimed',token:'token'}),release:async()=>{},
 finishContext:async(_t,_f,p,meta)=>{plan={...p,id:plan.id,progressVersion:0,contextMeta:meta};return plan;}};
 const service=createReplanningService({repository,today:()=> '2026-11-26',consume:async()=>{quota++;},provider:{generate:async c=>{calls++;assert.deepEqual(c.dates,['2026-11-26']);return {tasks:[{...plan.tasks[1],task:'New task'}]};}}});
 const original=structuredClone(plan.tasks[0]);await service.replan();assert.deepEqual(plan.tasks[0],original);
 assert.equal(quota,1);assert.equal(calls,1);assert.equal((await service.replan()).alreadySaved,true);assert.equal(calls,1);
});
test('generation cancellation during quota check does not call AI and releases the claim',async()=>{
 const {createPlanningService}=await import('../lib/planning/service.mjs');
 const controller=new AbortController();let calls=0,released=0;
 const service=createPlanningService({today:()=> '2026-11-25',repository:{context:async()=>null,claim:async()=>({kind:'claimed',token:'t'}),release:async()=>{released++;}},consume:async()=>controller.abort(),provider:{generate:async()=>{calls++;return {};}}});
 await assert.rejects(service.generate({interviewDate:'2026-11-26',acceptGeneralPlan:true,targetPosition:'Developer'},{signal:controller.signal}),{code:'REQUEST_CANCELLED'});
 assert.equal(calls,0);assert.equal(released,1);
});
test('replan failure and quota exhaustion preserve the plan and release its lease',async()=>{
 const {createReplanningService}=await import('../lib/planning/replan-service.mjs');
 const {PlanError}=await import('../lib/planning/contract.mjs');
 const {AiLimitError}=await import('../lib/ai/daily-limit.mjs');
 for(const limited of [false,true]){
 const plan={...savedPlanPayload(),id:'00000000-0000-4000-8000-000000000021'};const before=structuredClone(plan);
 let saved=0,released=0,calls=0;
 const repository={read:async()=>plan,context:async()=>null,claimVersioned:async()=>({kind:'claimed',token:'token'}),release:async()=>{released++;},finishContext:async()=>{saved++;}};
 const service=createReplanningService({repository,today:()=> '2026-11-26',consume:async()=>{if(limited)throw new AiLimitError('AI_DAILY_LIMIT');},provider:{generate:async()=>{calls++;throw new PlanError('INVALID_OUTPUT',502);}}});
 await assert.rejects(service.replan(),{code:limited?'AI_DAILY_LIMIT':'INVALID_OUTPUT'});
 assert.equal(saved,0);assert.equal(released,1);assert.equal(calls,limited?0:2);assert.deepEqual(plan,before);
 }
});
