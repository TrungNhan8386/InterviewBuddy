import {PlanError} from './contract.mjs';
import {errorResponse,readSmallJson} from './route-utils.mjs';
export function planningHandlers({authenticate,makeService,makeRepository}){
 const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 async function handle(request,generate){
  try{
   const auth=await authenticate(request);if(!auth)throw new PlanError('UNAUTHORIZED',401);
   if(!generate)return json({plan:await makeRepository(auth).read()});
   const result=await makeService(auth).generate(await readSmallJson(request),{signal:request.signal});
   return json(result,result.alreadySaved?200:201);
  }catch(error){return errorResponse(error);}
 }
 return {GET:r=>handle(r,false),POST:r=>handle(r,true)};
}
