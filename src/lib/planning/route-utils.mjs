import {PLAN_ERRORS} from './errors.mjs';
import {PlanError} from './contract.mjs';
export async function readSmallJson(request){
 if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')throw new PlanError('BAD_INPUT');
 const reader=request.body?.getReader();if(!reader)throw new PlanError('BAD_INPUT');
 let chunks=[],size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2048){await reader.cancel();throw new PlanError('BAD_INPUT');}chunks.push(value);}const bytes=new Uint8Array(size);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
 catch(e){if(e instanceof PlanError)throw e;throw new PlanError('BAD_INPUT');}finally{reader.releaseLock();}
}
export function errorResponse(error){
 const expected=error instanceof PlanError||error?.name==='AiLimitError';
 const code=expected&&Object.hasOwn(PLAN_ERRORS,error.code)?error.code:'SERVER_ERROR';
 const [status,message]=PLAN_ERRORS[code];
 return Response.json({error:{code,message}},{status,headers:{'Cache-Control':'no-store'}});
}
export async function operation(run){
 try{return Response.json(await run(),{headers:{'Cache-Control':'no-store'}});}
 catch(error){return errorResponse(error);}
}
