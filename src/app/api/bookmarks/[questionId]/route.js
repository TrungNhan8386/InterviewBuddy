import {planningAuth} from '@/lib/planning/auth';
import {operation} from '@/lib/planning/route-utils.mjs';
import {callRpc} from '@/lib/planning/operations.mjs';
import {isUuid} from '@/lib/interview/session-contract.mjs';
import {PlanError} from '@/lib/planning/contract.mjs';
export const runtime='nodejs';
async function change(r,ctx,completed){return operation(async()=>{const db=await planningAuth(r);const {questionId}=await ctx.params;if(!isUuid(questionId))throw new PlanError('BAD_INPUT');return callRpc(db,'set_question_bookmark',{p_question_id:questionId,p_completed:completed});});}
export const PUT=(r,c)=>change(r,c,true);export const DELETE=(r,c)=>change(r,c,false);
