const assert=require('node:assert/strict');const flow=require('../ui/wallet-flow');const model=require('../ui/respec-model');
const owner='0x1111111111111111111111111111111111111111',hash='0x'+'ab'.repeat(32);
const otherOwner='0x2222222222222222222222222222222222222222';
const saved={owner,gotchi:{id:'1',owner},plan:{transactions:[{from:owner}]}};
assert.equal(flow.executionMatches(saved,owner,'1'),true);
assert.equal(flow.executionMatches(saved,owner,'2'),false);
assert.equal(flow.executionMatches(saved,otherOwner,'1'),false);
assert.equal(flow.executionMatches(saved,owner,'1',otherOwner),false);
assert.equal(flow.executionMatches(saved,owner,'1',owner),true);
const g={id:'1',owner,base:[80,10,80,10,10,90],current:[82,8,80,10,10,90],equipped:[85,8,80,10,10,90],used:4,available:2,brs:530,respecCount:0,locked:false,loadout:[3,0,0,0,0,0,0]};
const plan=model.prepare(g,[0,-6,0,0],{owner,block:1,essenceBalance:50,essenceApproved:true});
let liveUsed=0,liveGear=7;
let run,sends,receipt,chain,account,reject;
const encode=values=>'0x'+values.map(x=>BigInt.asUintN(256,BigInt(x)).toString(16).padStart(64,'0')).join('');
const provider={request:async({method,params})=>{
 if(method==='eth_chainId')return chain;
 if(method==='eth_accounts')return [account];
 if(method==='eth_blockNumber')return '0x1';
 if(method==='eth_estimateGas')return '0x10000';
 if(method==='eth_getTransactionReceipt')return receipt;
 if(method==='eth_getTransactionByHash'){const t=run.plan.transactions[run.index];return {...t,input:t.data,value:'0x0'};}
 if(method==='eth_sendTransaction'){sends++;if(reject)throw Object.assign(Error('Rejected'),{code:4001});return hash;}
 if(method==='eth_call'){
 const state=flow.expected(run),sel=params[0].data.slice(0,10);
 if(sel==='0xd731d44e')return encode([0]);
 if(sel==='0x37c1d569'){
  const info=Array(43).fill(0);info[0]=32;info[1]=1;info[5]=3;info[18]=liveGear;info[42]=liveUsed;return encode(info);
 }
 const values={'0x6352211e':[BigInt(owner)],'0xe0fa4945':[0],'0xfa5f5295':state.current,'0xaed69215':state.base,'0xa4c366fe':[state.available],'0xa6555cdf':[state.respecCount],'0x00fdd58e':[50],'0xe985e9c5':[1],'0xfffebb41':(()=>{const t=state.current.map((v,i)=>v+g.loadout[i]);return [...t,t.reduce((sum,v)=>sum+(v<50?50-v:v-49),0)];})()};return values[sel]?encode(values[sel]):'0x';
 }throw Error(method);
}};
(async()=>{
 chain='0x2105';account=owner;sends=0;run={gotchi:g,plan,index:0,receipts:[],pending:null};const save=()=>{};
 await flow.next(provider,run,save);assert.equal(sends,1);assert.equal(run.pending,hash);
 await flow.next(provider,run,save);assert.equal(sends,1); // pending does not resend
 receipt={status:'0x1',blockNumber:'0x2'};await flow.next(provider,run,save);assert.equal(run.index,1);assert.deepEqual(flow.expected(run).current,g.base);
 run=JSON.parse(JSON.stringify(run));
 run.gotchi.gear=[7,...Array(15).fill(0)];
 liveUsed=4;await assert.rejects(()=>flow.next(provider,run,save),/Equipment or points changed/);
 liveUsed=0;liveGear=8;await assert.rejects(()=>flow.next(provider,run,save),/Equipment or points changed/);
 liveGear=7;assert.equal(sends,1);
 await flow.next(provider,run,save);assert.equal(sends,2);await flow.next(provider,run,save);assert.equal(run.index,2);
 assert.deepEqual(flow.expected(run).current,[80,4,80,10,10,90]);
 chain='0x1';await assert.rejects(()=>flow.identity(provider,owner),/Base/);chain='0x2105';account='0x222';await assert.rejects(()=>flow.identity(provider,owner),/owner/);account=owner;
 assert.throws(()=>flow.validate(g,{...g,available:3}),/Points/);assert.throws(()=>flow.validate(g,{...g,locked:true}),/locked/);
 run={gotchi:g,plan,index:0,receipts:[],pending:'submitting'};await assert.rejects(()=>flow.next(provider,run,save),/unknown/);
 run.pending=hash;receipt={status:'0x0'};await assert.rejects(()=>flow.next(provider,run,save),/reverted/);assert.equal(run.failed,true);
 run={gotchi:g,plan,index:0,receipts:[],pending:null};reject=true;await assert.rejects(()=>flow.next(provider,run,save),/Rejected/);assert.equal(run.pending,null);
 reject=false;receipt={status:'0x1',blockNumber:'0x3'};
 const topUp=model.prepare({...g,respecCount:2},[2,-3,0,0],{owner,essenceBalance:0,essenceApproved:false});
 run={gotchi:{...g,respecCount:2},plan:topUp,index:0,receipts:[],pending:null};sends=0;
 await flow.next(provider,run,save);await flow.next(provider,run,save);
 assert.equal(sends,1);assert.equal(run.index,1);
 const after=flow.expected(run);assert.equal(after.used,5);assert.equal(after.available,1);assert.equal(after.current[1],7);
 console.log('PASS wallet orchestration: chain/owner guards, sequential receipts, pending no-resend, rejection, ambiguity, revert');
})().catch(e=>{console.error(e);process.exit(1)});
