import 'server-only';
import {getSignedInClient,isSupabaseConfigured} from '@/lib/interview/http';
import {PlanError} from './contract.mjs';
export async function planningAuth(request:Request){
 if(!isSupabaseConfigured)throw new PlanError('DATABASE_NOT_READY',503);
 const auth=await getSignedInClient(request);if(!auth)throw new PlanError('UNAUTHORIZED',401);return auth.supabase;
}
