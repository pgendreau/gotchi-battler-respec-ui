// EIP-1193 injected wallet; no private keys, signing service or automatic retries.
const DIAMOND='0xa99c4b08201f2913db8d28e71d020c4298f29dbf',FORGE='0x50af2d63b839aa32b4166fd1cb247129b715186c';
const word=n=>BigInt.asUintN(256,BigInt(n)).toString(16).padStart(64,'0');
const addressWord=a=>a.slice(2).toLowerCase().padStart(64,'0');
const words=s=>{if(!/^0x(?:[0-9a-f]{64})+$/i.test(s))throw Error('Invalid contract response');return s.slice(2).match(/.{64}/g).map(x=>BigInt('0x'+x));};
function executionMatches(run,owner,gotchiId,connectedAccount=null){
 if(!run||String(run.gotchi?.id)!==String(gotchiId))return false;
 const planOwner=run.owner||run.plan?.transactions?.[0]?.from||run.gotchi?.owner||'';
 return !!owner&&planOwner.toLowerCase()===owner.toLowerCase()&&(!connectedAccount||planOwner.toLowerCase()===connectedAccount.toLowerCase());
}
async function identity(provider,owner){
 const [chain,accounts]=await Promise.all([provider.request({method:'eth_chainId'}),provider.request({method:'eth_accounts'})]);
 if(BigInt(chain)!==8453n)throw Error('Switch wallet to Base (8453)');
 if(!accounts[0]||accounts[0].toLowerCase()!==owner.toLowerCase())throw Error('Connect the captured owner wallet');
}
async function state(provider,g,owner,at){
 await identity(provider,owner);
 const block=at||await provider.request({method:'eth_blockNumber'});
 const read=async(to,data)=>words(await provider.request({method:'eth_call',params:[{to,data},block]}));
 const id=word(g.id);
 if(g.gear){
  const lent=await read(DIAMOND,'0xd731d44e'+id);
  if(lent[0]!==0n)throw Error('Active loan');
  // getAavegotchi: dynamic tuple header, then 5 scalar fields and two int16[6].
  const info=await read(DIAMOND,'0x37c1d569'+id);
  if(info[0]!==32n||info[1]!==BigInt(g.id)||info[5]!==3n||
     info.slice(18,34).map(Number).join()!==g.gear.join()||Number(info[42])!==g.used)
    throw Error('Equipment or points changed; refresh the roster');
 }
 const [who,locked,current,base,available,count,balance,approved,modified]=await Promise.all([
 read(DIAMOND,'0x6352211e'+id),read(DIAMOND,'0xe0fa4945'+id),read(DIAMOND,'0xfa5f5295'+id),read(DIAMOND,'0xaed69215'+id),read(DIAMOND,'0xa4c366fe'+id),read(DIAMOND,'0xa6555cdf'+id),read(FORGE,'0x00fdd58e'+addressWord(owner)+word(1000000001)),read(FORGE,'0xe985e9c5'+addressWord(owner)+addressWord(DIAMOND)),read(DIAMOND,'0xfffebb41'+id)]);
 const raw=current.map(x=>Number(BigInt.asIntN(16,x))),equipped=modified.slice(0,6).map(x=>Number(BigInt.asIntN(16,x)));
 const loadout=equipped.map((v,i)=>v-raw[i]);loadout.push(Number(modified[6])-equipped.reduce((sum,t)=>sum+(t<50?50-t:t-49),0));
 return {block,equipped,loadout,owner:'0x'+who[0].toString(16).padStart(40,'0'),locked:locked[0]!==0n,current:current.map(x=>Number(BigInt.asIntN(16,x))),base:base.map(x=>Number(BigInt.asIntN(16,x))),available:Number(available[0]),respecCount:Number(count[0]),essenceBalance:Number(balance[0]),essenceApproved:approved[0]!==0n};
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
  if(t.data.startsWith('0xc889dfc4')){g.current=g.base.map((v,i)=>i<4?v+run.plan.allocation[i]:v);const cost=(run.plan.spend||run.plan.allocation).reduce((s,v)=>s+Math.abs(v),0);g.available-=cost;g.used+=cost;}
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
 if(run.index===0&&!run.plan.spend)throw Error('Legacy plan: review the allocation again before signing');
 if(run.failed)throw Error('Plan stopped after a revert');
 if(run.index>=run.plan.transactions.length)return {complete:true};
 const t=run.plan.transactions[run.index],snapshot=expected(run);
 const s=await state(provider,snapshot,t.from);
 validate(snapshot,s);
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
const graph='https://api.goldsky.com/api/public/project_cmh3flagm0001r4p25foufjtt/subgraphs/aavegotchi-core-base/prod/gn';
async function load(provider,owner,progress=()=>{}){
 if(!/^0x[0-9a-f]{40}$/i.test(owner))throw Error('Invalid address');
 owner=owner.toLowerCase();
 await identity(provider,owner);
 const rows=[];
 for(let skip=0;;skip+=100){
  const query=`{aavegotchis(first:100,skip:${skip},orderBy:id,where:{owner:"${owner}"}){id name numericTraits modifiedNumericTraits equippedWearables withSetsNumericTraits withSetsRarityScore usedSkillPoints level}}`;
  const response=await fetch(graph,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query})});
  if(!response.ok)throw Error('Roster service unavailable');
  const json=await response.json();
  if(json.errors||!Array.isArray(json.data?.aavegotchis))throw Error('Cannot read indexed roster');
  rows.push(...json.data.aavegotchis);
  if(json.data.aavegotchis.length<100)break;
 }
 const block=await provider.request({method:'eth_blockNumber'});
 const result={owner,block,fetchedAt:new Date().toISOString(),gotchis:[],skipped:0};
 for(const row of rows){
  progress(rows.indexOf(row)+1,rows.length);
  const g={id:String(row.id),name:String(row.name),level:Number(row.level),used:Number(row.usedSkillPoints),gear:row.equippedWearables.map(Number)};
  let live;
  try{live=await state(provider,g,owner,block);}
  catch(e){
   if(!['Active loan','Equipment or points changed; refresh the roster'].includes(e.message))throw e;
   result.skipped++;continue;
  }
  const equipped=row.withSetsNumericTraits.map(Number),brs=Number(row.withSetsRarityScore);
  if(live.owner!==owner||row.numericTraits.map(Number).join()!==live.current.join()||
     row.modifiedNumericTraits.map(Number).join()!==live.equipped.join()||
     equipped.length!==6||!equipped.every(Number.isSafeInteger)||!Number.isSafeInteger(brs)||brs<=0){
   result.skipped++;continue;
  }
  result.essenceBalance=live.essenceBalance;
  result.essenceApproved=live.essenceApproved;
  result.gotchis.push({...g,...live,equipped,brs});
 }
 await identity(provider,owner);
 result.gotchis.sort((a,b)=>b.brs-a.brs||a.name.localeCompare(b.name));
 return result;
}
module.exports={identity,state,validate,expected,next,load,executionMatches};
