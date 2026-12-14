// EIP-1193 injected wallet; no private keys, signing service or automatic retries.
const DIAMOND='0xa99c4b08201f2913db8d28e71d020c4298f29dbf',FORGE='0x50af2d63b839aa32b4166fd1cb247129b715186c';
const word=n=>BigInt.asUintN(256,BigInt(n)).toString(16).padStart(64,'0');
const addressWord=a=>a.slice(2).toLowerCase().padStart(64,'0');
const words=s=>{if(!/^0x(?:[0-9a-f]{64})+$/i.test(s))throw Error('Invalid contract response');return s.slice(2).match(/.{64}/g).map(x=>BigInt('0x'+x));};
async function identity(provider,owner){
 const [chain,accounts]=await Promise.all([provider.request({method:'eth_chainId'}),provider.request({method:'eth_accounts'})]);
 if(BigInt(chain)!==8453n)throw Error('Switch wallet to Base (8453)');
 if(!accounts[0]||accounts[0].toLowerCase()!==owner.toLowerCase())throw Error('Connect the captured owner wallet');
}
async function state(provider,g,owner){
 await identity(provider,owner);
 const block=await provider.request({method:'eth_blockNumber'});
 const read=async(to,data)=>words(await provider.request({method:'eth_call',params:[{to,data},block]}));
 const id=word(g.id);
 const [who,locked,current,base,available,count,balance,approved,modified]=await Promise.all([
 read(DIAMOND,'0x6352211e'+id),read(DIAMOND,'0xe0fa4945'+id),read(DIAMOND,'0xfa5f5295'+id),read(DIAMOND,'0xaed69215'+id),read(DIAMOND,'0xa4c366fe'+id),read(DIAMOND,'0xa6555cdf'+id),read(FORGE,'0x00fdd58e'+addressWord(owner)+word(1000000001)),read(FORGE,'0xe985e9c5'+addressWord(owner)+addressWord(DIAMOND)),read(DIAMOND,'0xfffebb41'+id)]);
 const raw=current.map(x=>Number(BigInt.asIntN(16,x))),equipped=modified.slice(0,6).map(x=>Number(BigInt.asIntN(16,x)));
 const loadout=equipped.map((v,i)=>v-raw[i]);loadout.push(Number(modified[6])-equipped.reduce((sum,t)=>sum+(t<50?50-t:t-49),0));
 return {block,loadout,owner:'0x'+who[0].toString(16).padStart(40,'0'),locked:locked[0]!==0n,current:current.map(x=>Number(BigInt.asIntN(16,x))),base:base.map(x=>Number(BigInt.asIntN(16,x))),available:Number(available[0]),respecCount:Number(count[0]),essenceBalance:Number(balance[0]),essenceApproved:approved[0]!==0n};
}
function validate(g,s){
 if(s.owner.toLowerCase()!==g.owner.toLowerCase())throw Error('Ownership changed');
 if(s.locked)throw Error('Gotchi is locked');
 if(!g.loadout||JSON.stringify(s.loadout)!==JSON.stringify(g.loadout))throw Error('Equipment effects changed or missing: refresh the roster');
 for(const key of ['current','base'])if(JSON.stringify(s[key])!==JSON.stringify(g[key]))throw Error('Traits changed: refresh the roster before executing');
 if(s.available!==g.available||s.respecCount!==g.respecCount)throw Error('Points/reset count changed: refresh the roster');
}
function expected(run){
 const g=JSON.parse(JSON.stringify(run.gotchi));
 for(const t of run.plan.transactions.slice(0,run.index)){
  if(t.data.startsWith('0x4dbf60d2')){g.current=[...g.base];g.available=g.used+g.available;g.used=0;g.respecCount++;}
  if(t.data.startsWith('0xc889dfc4')){g.current=g.base.map((v,i)=>i<4?v+run.plan.allocation[i]:v);const cost=run.plan.allocation.reduce((s,v)=>s+Math.abs(v),0);g.available-=cost;g.used+=cost;}
 }
 return g;
}
async function next(provider,run,save){
 await identity(provider,run.plan.transactions[0]?.from||run.gotchi.owner);
 if(run.pending){
  if(run.pending==='submitting')throw Error('Previous submission outcome unknown. Check wallet activity; do not retry this plan.');
  const receipt=await provider.request({method:'eth_getTransactionReceipt',params:[run.pending]});
  if(!receipt)return {pending:run.pending};
  if(receipt.status!=='0x1'){run.failed=true;save(run);throw Error('Transaction reverted. Plan stopped; inspect the receipt before recovery.');}
  const t=run.plan.transactions[run.index];
  const mined=await provider.request({method:'eth_getTransactionByHash',params:[run.pending]});
  if(!mined||mined.from.toLowerCase()!==t.from.toLowerCase()||mined.to?.toLowerCase()!==t.to.toLowerCase()||mined.input.toLowerCase()!==t.data.toLowerCase()||BigInt(mined.value)!==0n)throw Error('Mined transaction does not match the plan');
  run.receipts.push({hash:run.pending,blockNumber:receipt.blockNumber});run.pending=null;run.index++;save(run);
  return {confirmed:true,complete:run.index===run.plan.transactions.length};
 }
 if(run.failed)throw Error('Plan stopped after a revert');
 if(run.index>=run.plan.transactions.length)return {complete:true};
 const t=run.plan.transactions[run.index],s=await state(provider,run.gotchi,t.from);
 validate(expected(run),s);
 if(t.data.startsWith('0x4dbf60d2')&&s.respecCount>0&&(!s.essenceApproved||s.essenceBalance<50))throw Error('Reset needs approval and 50 Essence');
 await provider.request({method:'eth_call',params:[{from:t.from,to:t.to,data:t.data,value:'0x0'},'latest']});
 const gas=await provider.request({method:'eth_estimateGas',params:[{from:t.from,to:t.to,data:t.data,value:'0x0'}]});
 await identity(provider,t.from);
 run.pending='submitting';save(run);
 try{
  const hash=await provider.request({method:'eth_sendTransaction',params:[{from:t.from,to:t.to,data:t.data,value:'0x0',gas:'0x'+(BigInt(gas)*120n/100n).toString(16)}]});
  if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('Unknown submission result');
  run.pending=hash;save(run);return {pending:hash};
 }catch(e){if(e.code===4001){run.pending=null;save(run);}throw e;}
}
module.exports={identity,state,validate,expected,next};
