import {createHash} from 'node:crypto';
import {planningInput,validatePlan,validateSavedPlan,PlanError} from './contract.mjs';
import {assessReplan,mergeReplan,reportKey} from './replan.mjs';
import {todayInVietnam} from '../interview/session-contract.mjs';
export function createReplanningService({repository,provider,consume,today=()=>todayInVietnam()}){
 async function inspect(){
 const raw=await repository.read();if(!raw)return {plan:null,replan:{needed:false,reasons:[]}};
 const plan=validateSavedPlan(raw),report=await repository.context(undefined,plan.targetPosition);
 return {plan,report,replan:assessReplan(plan,plan.contextMeta??{},report,today())};
 }
 return {async status(){const {plan,replan}=await inspect();return {plan,replan};},async replan({signal}={}){
 if(signal?.aborted)throw new PlanError('REQUEST_CANCELLED',408);
 const state=await inspect();if(!state.plan)throw new PlanError('NOT_FOUND',404);
 if(!state.replan.needed)return {plan:state.plan,alreadySaved:true,changes:[]};
 const {plan,report,replan}=state;
 const base=planningInput({interviewDate:plan.interviewDate,language:plan.language,targetPosition:plan.targetPosition,acceptGeneralPlan:plan.general},today(),report);
 const context={...base,dates:replan.pendingDates,remainingDays:replan.pendingDates.length};
 const metadata={reportKey:reportKey(report),handledMissed:replan.missed,reasons:replan.reasons};
 const fingerprint=createHash('sha256').update(JSON.stringify({context,metadata,planId:plan.id})).digest('hex');
 const claim=await repository.claimVersioned(fingerprint,plan.id,plan.progressVersion??0);
 if(claim.kind==='ready')return {plan:claim.plan,alreadySaved:true,changes:[]};
 if(claim.kind!=='claimed')throw new PlanError('GENERATION_IN_PROGRESS',409);
 let release=true;
 try{
 const timeout=AbortSignal.timeout(20000),lifetime=signal?AbortSignal.any([signal,timeout]):timeout;
 const check=()=>{if(signal?.aborted)throw new PlanError('REQUEST_CANCELLED',408);if(timeout.aborted)throw new PlanError('AI_TIMEOUT',504);};
 let tasks;
 for(let attempt=0;attempt<2;attempt++){
 check();await consume();check();
 try{tasks=validatePlan(await provider.generate(context,{signal:lifetime}),context);check();break;}
 catch(e){check();if(e.code!=='INVALID_OUTPUT'||attempt===1)throw e;}
 }
 const payload={...base,dates:plan.dates,remainingDays:plan.dates.length,tasks:mergeReplan(plan,tasks,today())};
 validateSavedPlan(payload);check();release=false;
 const saved=await repository.finishContext(claim.token,fingerprint,payload,metadata,true);
 return {plan:saved,alreadySaved:false,changes:replan.reasons};
 }finally{if(release)await repository.release(claim.token).catch(()=>{});}
 }};
}
