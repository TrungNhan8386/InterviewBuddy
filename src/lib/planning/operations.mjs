import {statusForPlanCode} from './errors.mjs';
import {isUuid} from '../interview/session-contract.mjs';
import {PlanError} from './contract.mjs';
export const validDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export async function callRpc(db,name,args={}){
 const {data,error}=await db.rpc(name,args);
 if(error)throw new PlanError(['PGRST202','42883','42P01'].includes(error.code)?'DATABASE_NOT_READY':'SERVER_ERROR',503);
 if(data?.error)throw new PlanError(data.error,statusForPlanCode(data.error));
 return data;
}
export function progressInput(id,date,body){
 if(!isUuid(id)||!validDay(date)||!body||Array.isArray(body)||Object.keys(body).length!==1||typeof body.completed!=='boolean')throw new PlanError('BAD_INPUT');
 return {p_plan_id:id,p_date:date,p_completed:body.completed};
}
export function historyInput(url){
 const p=new URL(url).searchParams;
 if([...p.keys()].some(k=>!['type','from','to'].includes(k))||[...new Set(p.keys())].some(k=>p.getAll(k).length!==1))throw new PlanError('BAD_INPUT');
 const type=p.get('type'),from=p.get('from'),to=p.get('to');
 if(type&&!['technical','behavioral','hr'].includes(type)||from!==null&&!validDay(from)||to!==null&&!validDay(to)||from&&to&&from>to)throw new PlanError('BAD_INPUT');
 return {p_type:type,p_from:from,p_to:to};
}
