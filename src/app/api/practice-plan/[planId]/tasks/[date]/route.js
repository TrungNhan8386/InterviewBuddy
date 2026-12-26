import {planningAuth} from '@/lib/planning/auth';
import {operation,readSmallJson} from '@/lib/planning/route-utils.mjs';
import {callRpc,progressInput} from '@/lib/planning/operations.mjs';
export const runtime='nodejs';
export const PATCH=(r,c)=>operation(async()=>{const db=await planningAuth(r);const {planId,date}=await c.params;return {plan:await callRpc(db,'update_practice_plan_task',progressInput(planId,date,await readSmallJson(r)))};});
