import test from 'node:test';
import assert from 'node:assert/strict';
import {savedPlanPayload} from './planning-fixtures.mjs';
import {toPracticePlanView} from '../lib/planning/ui-adapter.mjs';
test('saved completion survives validation and UI conversion',()=>{
 const plan={...savedPlanPayload(),id:'00000000-0000-4000-8000-000000000021'};
 plan.tasks[0].completed=true;
 assert.equal(toPracticePlanView({plan}).tasks[0].done,true);
});
test('reading a stored plan preserves the exact completed task text',()=>{
 const plan={...savedPlanPayload(),id:'00000000-0000-4000-8000-000000000021'};
 plan.tasks[0]={...plan.tasks[0],completed:true,task:'  Original task.  ',rationale:'  Original rationale.  '};
 const view=toPracticePlanView({plan});assert.equal(view.tasks[0].task,plan.tasks[0].task);assert.equal(view.tasks[0].reason,plan.tasks[0].rationale);
});
test('replan detects score changes without ranking changes, preserves done tasks and handles missed days once',async()=>{
 const {assessReplan,mergeReplan,reportKey}=await import('../lib/planning/replan.mjs');
 const report={sessionId:'00000000-0000-4000-8000-000000000011',criteria:{content:4,clarity:5}};
 const plan={...savedPlanPayload(),id:'00000000-0000-4000-8000-000000000021'};
 plan.tasks[0].completed=true;
 const meta={reportKey:reportKey(report),handledMissed:[]};
 assert.equal(assessReplan(plan,meta,report,'2026-11-26').needed,false);
 const changed={...report,criteria:{content:5,clarity:6}};
 assert.deepEqual(assessReplan(plan,meta,changed,'2026-11-26').reasons,['scores_changed']);
 const merged=mergeReplan(plan,[{...plan.tasks[1],task:'New task'}],'2026-11-26');
 assert.deepEqual(merged[0],plan.tasks[0]);assert.equal(merged[1].task,'New task');
 plan.tasks[0].completed=false;
 assert.equal(assessReplan(plan,meta,report,'2026-11-26').needed,true);
 assert.equal(assessReplan(plan,{...meta,handledMissed:['2026-11-25']},report,'2026-11-26').needed,false);
 assert.throws(()=>mergeReplan(plan,[],'2026-11-26'),{code:'INVALID_OUTPUT'});
});
