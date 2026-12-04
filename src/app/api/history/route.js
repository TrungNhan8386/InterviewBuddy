import {planningAuth} from '@/lib/planning/auth';
import {operation} from '@/lib/planning/route-utils.mjs';
import {callRpc,historyInput} from '@/lib/planning/operations.mjs';
export const runtime='nodejs';
export const GET=(r)=>operation(async()=>callRpc(await planningAuth(r),'read_interview_history',historyInput(r.url)));
