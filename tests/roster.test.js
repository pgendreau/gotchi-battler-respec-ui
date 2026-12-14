const assert=require('node:assert/strict'),flow=require('../ui/wallet-flow');
async function fixture(flow){
 const owner='0x'+'12'.repeat(20),traits=[85,23,69,10,22,80];
 const rows=['1','2','3','4'].map(id=>({id,name:'Test '+id,level:12,usedSkillPoints:0,
  numericTraits:traits,modifiedNumericTraits:traits,equippedWearables:Array(16).fill(0),
  withSetsNumericTraits:[86,...traits.slice(1)],withSetsRarityScore:500+Number(id)}));
 globalThis.fetch=async()=>({ok:true,json:async()=>({data:{aavegotchis:rows}})});
 const provider={async request({method,params}){
  if(method==='eth_accounts'||method==='eth_requestAccounts')return [owner];
  if(method==='eth_chainId')return '0x2105';
  if(method==='eth_blockNumber')return '0x10';
  if(method!=='eth_call'||params[1]!=='0x10')throw Error(method);
  const data=params[0].data,id=BigInt('0x'+data.slice(10,74));
  const info=Array(49).fill(0);info[0]=32;info[1]=id;info[5]=3;
  if(id===4n)info[18]=8;
  const values={'0xd731d44e':[id===2n?1:0],'0x37c1d569':info,'0x6352211e':[owner],
   '0xe0fa4945':[0],'0xfa5f5295':traits,'0xaed69215':traits,'0xa4c366fe':[4],
   '0xa6555cdf':[0],'0x00fdd58e':[50],'0xe985e9c5':[1],'0xfffebb41':[...traits,490]};
  return '0x'+values[data.slice(0,10)].map(x=>BigInt(x).toString(16).padStart(64,'0')).join('');
 }};
 if(typeof window!=='undefined'){window.ethereum=provider;return;}
 const d=await flow.load(provider,owner);
 assert.deepEqual(d.gotchis.map(g=>g.id),['3','1']);
 assert.equal(d.skipped,2);assert.equal(d.gotchis[0].equipped[0],86);
 console.log('PASS public roster: lending, stale gear, set bonus and sorting');
}
fixture(flow);
