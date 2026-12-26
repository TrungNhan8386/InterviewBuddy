import {planningAuth} from '@/lib/planning/auth';
import {operation} from '@/lib/planning/route-utils.mjs';
import {createPlanningRepository} from '@/lib/planning/repository.mjs';
import {createPlanningProvider} from '@/lib/planning/provider.mjs';
import {createAiCallCounter} from '@/lib/ai/daily-limit.mjs';
import {createReplanningService} from '@/lib/planning/replan-service.mjs';
export const runtime='nodejs';export const maxDuration=60;
export const POST=r=>operation(async()=>{const db=await planningAuth(r);const service=createReplanningService({repository:createPlanningRepository(db),provider:createPlanningProvider(),consume:createAiCallCounter(db)});return service.replan({signal:r.signal});});
