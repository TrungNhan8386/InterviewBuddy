import {reportKey} from './replan.mjs';
import { createHash } from 'node:crypto';
import { planningInput, validatePlan, PlanError } from './contract.mjs';
import { todayInVietnam } from '../interview/session-contract.mjs';
export function createPlanningService({repository,provider,consume,today=()=>todayInVietnam()}) {
 return {async generate(body,{signal}={}) {
  if(signal?.aborted)throw new PlanError('REQUEST_CANCELLED',408);
  const report=await repository.context(body?.sourceSessionId,body?.targetPosition);
  const context=planningInput(body,today(),report);
  const previous=repository.read?await repository.read():null;
  const meta={reportKey:reportKey(report),handledMissed:[]};
  const fingerprint=createHash('sha256').update(JSON.stringify({context,reportKey:meta.reportKey})).digest('hex');
  const claim=await (repository.claimVersioned?repository.claimVersioned(fingerprint,previous?.id??null,previous?.progressVersion??0):repository.claim(fingerprint));
  if(claim.kind==='ready')return {plan:claim.plan,alreadySaved:true};
  if(claim.kind!=='claimed')throw new PlanError('GENERATION_IN_PROGRESS',409);
  let release=true;
  try {
   const timeout=AbortSignal.timeout(20000);
   const lifetime=signal?AbortSignal.any([signal,timeout]):timeout;
   const check=()=>{if(signal?.aborted)throw new PlanError('REQUEST_CANCELLED',408);if(timeout.aborted)throw new PlanError('AI_TIMEOUT',504);};
   for(let attempt=0;attempt<2;attempt++) {
    check();
    await consume();check();
    let tasks;
    try {tasks=validatePlan(await provider.generate(context,{signal:lifetime}),context);}catch(e){check();if(e.code==='INVALID_OUTPUT'&&attempt===0&&!lifetime.aborted)continue;throw e;}
    check();
    release=false;
    const plan=await (repository.finishContext?repository.finishContext(claim.token,fingerprint,{...context,tasks},meta):repository.finish(claim.token,fingerprint,{...context,tasks}));
    return {plan,alreadySaved:false};
   }
  } finally {if(release)await repository.release(claim.token).catch(()=>{});}
 }};
}
