import test from 'node:test';import assert from 'node:assert/strict';
import {historyInput,progressInput} from '../lib/planning/operations.mjs';
import {readSmallJson,operation} from '../lib/planning/route-utils.mjs';
const id='00000000-0000-4000-8000-000000000021';
test('progress input rejects malformed values, extra fields and impossible dates',()=>{
 for(const body of [{completed:'true'},{completed:1},{},{completed:true,userId:id},null,[]])assert.throws(()=>progressInput(id,'2026-12-04',body),{code:'BAD_INPUT'});
 assert.throws(()=>progressInput(id,'2026-02-30',{completed:true}),{code:'BAD_INPUT'});
 assert.throws(()=>progressInput('bad','2026-12-04',{completed:true}),{code:'BAD_INPUT'});
 assert.equal(progressInput(id,'2026-12-04',{completed:false}).p_completed,false);
});
test('operation maps quota infrastructure errors and safely handles unknown thrown values',async()=>{
 const {AiLimitError}=await import('../lib/ai/daily-limit.mjs');
 assert.equal((await operation(()=>{throw new AiLimitError('DATABASE_NOT_READY');})).status,503);
 const response=await operation(()=>{throw null;});assert.equal(response.status,500);assert.equal((await response.json()).error.code,'SERVER_ERROR');
});
test('history filters reject duplicates, unknown fields and reversed dates',()=>{
 for(const query of ['?type=hr&type=technical','?userId=x','?from=2026-02-30','?from=2026-12-05&to=2026-12-04'])assert.throws(()=>historyInput('http://local/'+query),{code:'BAD_INPUT'});
 assert.deepEqual(historyInput('http://local/?type=hr'),{p_type:'hr',p_from:null,p_to:null});
});
test('JSON input is bounded and errors do not reveal upstream data',async()=>{
 const request=body=>new Request('http://local',{method:'PATCH',headers:{'Content-Type':'application/json'},body});
 await assert.rejects(readSmallJson(request('x'.repeat(2049))),{code:'BAD_INPUT'});
 await assert.rejects(readSmallJson(request('{')), {code:'BAD_INPUT'});
 assert.deepEqual(await readSmallJson(request('{"completed":true}')),{completed:true});
 const r=await operation(()=>{throw new Error('private provider details');});assert.equal(r.status,500);assert.equal((await r.text()).includes('private'),false);
});
