import {createHash} from 'node:crypto';
import {PlanError} from './contract.mjs';
export const reportKey=report=>createHash('sha256').update(JSON.stringify(report?{sessionId:report.sessionId,criteria:Object.fromEntries(Object.entries(report.criteria).sort(([a],[b])=>a.localeCompare(b)))}:null)).digest('hex');
export function assessReplan(plan,meta={},report,today){
 const missed=plan.tasks.filter(t=>t.date<today&&!t.completed).map(t=>t.date),reasons=[];
 if(plan.interviewDate<today)return {needed:false,reasons:[],missed,expired:true};
 if(missed.some(d=>!(meta.handledMissed??[]).includes(d)))reasons.push('missed_days');
 if(meta.reportKey!==reportKey(report))reasons.push('scores_changed');
 const pendingDates=plan.tasks.filter(t=>t.date>=today&&!t.completed).map(t=>t.date);
 return {needed:reasons.length>0&&pendingDates.length>0,reasons,missed,pendingDates};
}
export function mergeReplan(plan,tasks,today){
 const dates=plan.tasks.filter(t=>t.date>=today&&!t.completed).map(t=>t.date);
 if(tasks.length!==dates.length||tasks.some((t,i)=>t.date!==dates[i]||t.completed!==false))throw new PlanError('INVALID_OUTPUT',502);
 return plan.tasks.map(t=>t.completed||t.date<today?t:tasks.find(n=>n.date===t.date));
}
