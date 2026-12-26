import {planningAuth} from '@/lib/planning/auth';
import {operation} from '@/lib/planning/route-utils.mjs';
import {callRpc} from '@/lib/planning/operations.mjs';
export const runtime='nodejs';
export const GET=(r)=>operation(async()=>callRpc(await planningAuth(r),'read_question_bookmarks'));
