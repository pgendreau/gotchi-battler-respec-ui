const {calculateStatsFromOnchainTraits:calc}=require('../scripts/onchain-stats-v5');
const DIAMOND='0xa99c4b08201f2913db8d28e71d020c4298f29dbf';
const FORGE='0x50af2d63b839aa32b4166fd1cb247129b715186c';
const strength=t=>t<50?50-t:t-49;
// Strongest equipped trait strength; ties unlock all corresponding classes.
// Cross-checked against all 33 availableClasses sets in the supplied API export.
function classes(traits){
 const sides=[['enlightened','ninja'],['tank','cleaver'],['healer','cursed'],['troll','mage']];
 const strengths=traits.slice(0,4).map(strength),max=Math.max(...strengths);
 return strengths.flatMap((v,i)=>v===max?[sides[i][traits[i]<50?0:1]]:[]);
}
function preview(g,allocation){
 if(allocation.length!==4||!allocation.every(Number.isInteger))throw Error('Four integer allocations required');
 const budget=g.used+g.available,spent=allocation.reduce((a,b)=>a+Math.abs(b),0);
 if(spent>budget)throw Error('Point budget exceeded');
 const raw=g.base.map((v,i)=>i<4?v+allocation[i]:v);
 if(raw.some(v=>v < -32768||v>32767))throw Error('Trait out of contract range');
 const traits=raw.map((v,i)=>v+g.equipped[i]-g.current[i]);
 const brs=g.brs+traits.reduce((sum,v,i)=>sum+strength(v)-strength(g.equipped[i]),0);
 return {classes:classes(traits),currentClasses:classes(g.equipped),allocation,raw,traits,brs,budget,spent,remaining:budget-spent,battler:calc(brs,traits)};
}
// Exhaustive dynamic programming over attainable maximum strength and point cost.
// Objective is explicit: max equipped BRS or minimum allocated points; not win rate.
function optimize(g,targets,{mode='brs',exact=true,boost=false}={}){
 const names=[['enlightened','ninja'],['tank','cleaver'],['healer','cursed'],['troll','mage']];
 if(!Array.isArray(targets)||!targets.length||targets.some(x=>!names.flat().includes(x)))throw Error('Choose at least one valid class');
 targets=[...new Set(targets)];
 if(names.some(pair=>pair.every(x=>targets.includes(x))))throw Error('Opposite classes on the same trait cannot coexist');
 if(!['brs','points'].includes(mode))throw Error('Unknown optimization objective');
 const budget=g.used+g.available;
 if(!Number.isSafeInteger(budget)||budget<0||budget>200)throw Error('Unsupported point budget');
 const base=g.base.slice(0,4).map((v,i)=>v+g.equipped[i]-g.current[i]);
 const current=g.current.slice(0,4).map((v,i)=>v-g.base[i]);
 const options=base.map((b,i)=>Array.from({length:2*budget+1},(_,j)=>j-budget).filter(a=>g.base[i]+a>=-32768&&g.base[i]+a<=32767).map(a=>({a,cost:Math.abs(a),power:strength(b+a),name:names[i][b+a<50?0:1],change:Math.abs(a-current[i])})));
 let best=null;
 const better=(a,b)=>!b||(mode==='points'?(a.cost<b.cost||a.cost===b.cost&&(a.power>b.power||a.power===b.power&&a.change<b.change)):(a.power>b.power||a.power===b.power&&(a.cost<b.cost||a.cost===b.cost&&a.change<b.change)));
 const max=Math.max(...options.flat().map(x=>x.power));
 for(let peak=1;peak<=max;peak++){
  let states=new Map([[0,{cost:0,power:0,change:0,allocation:[]}]]);
  for(let i=0;i<4&&states.size;i++){
   const target=names[i].find(x=>targets.includes(x));
   const allowed=options[i].filter(x=>target?x.name===target&&x.power===peak:x.power<peak||!exact&&x.power===peak);
   const next=new Map();
   for(const state of states.values())for(const o of allowed){
    const cost=state.cost+o.cost;if(cost>budget)continue;
    const n={cost,power:state.power+o.power,change:state.change+o.change,allocation:[...state.allocation,o.a]};
    const old=next.get(cost);if(!old||n.power>old.power||n.power===old.power&&n.change<old.change)next.set(cost,n);
   }
   states=next;
  }
  for(const candidate of states.values()){candidate.peak=peak;if(boost ? (!best||candidate.power>best.power||candidate.power===best.power&&(candidate.peak>best.peak||candidate.peak===best.peak&&better(candidate,best))) : better(candidate,best))best=candidate;}
 }
 if(!best)return null;
 return {...preview(g,best.allocation),objective:mode,exact,targets};
}
// Global BRS first: enumerate every possible exact class set (3^4 - 1).
function optimizeBuild(g, strategy='multiclass'){
 if(!['multiclass','dominant'].includes(strategy))throw Error('Unknown strategy');
 const sides=[['enlightened','ninja'],['tank','cleaver'],['healer','cursed'],['troll','mage']];
 const results=[];
 function visit(i,targets){
  if(i===4){if(targets.length){const p=optimize(g,targets,{boost:strategy==='dominant'});if(p)results.push(p);}return;}
  visit(i+1,targets);for(const c of sides[i])visit(i+1,[...targets,c]);
 }
 visit(0,[]);
 if(!results.length)throw Error('No feasible allocation');
 const maxBrs=Math.max(...results.map(p=>p.brs));
 let options=results.filter(p=>p.brs===maxBrs);
 if(strategy==='multiclass'){
  const count=Math.max(...options.map(p=>p.classes.length));options=options.filter(p=>p.classes.length===count);
 }else{
  const peak=p=>Math.max(...p.traits.slice(0,4).map(strength));
  const maximum=Math.max(...options.map(peak));options=options.filter(p=>peak(p)===maximum);
 }
 return {maxBrs,strategy,options};
}
function optimizationStatus(g){
 const multi=optimizeBuild(g,'multiclass'),dominant=optimizeBuild(g,'dominant');
 const currentClasses=classes(g.equipped),peak=Math.max(...g.equipped.slice(0,4).map(strength));
 const maxBrs=multi.maxBrs,brsOptimal=g.brs===maxBrs;
 return {maxBrs,brsGain:maxBrs-g.brs,brsOptimal,currentClasses,
 multiclassOptimal:brsOptimal&&currentClasses.length===multi.options[0].classes.length,
 maxClasses:multi.options[0].classes.length,
 dominantOptimal:brsOptimal&&peak===Math.max(...dominant.options[0].traits.slice(0,4).map(strength))};
}
const word=n=>BigInt.asUintN(256,BigInt(n)).toString(16).padStart(64,'0');
function prepare(g,a,roster){
 const p=preview(g,a);
 if(g.locked)throw Error('Gotchi is locked; unlock through the dapp and refresh first');
 if(g.owner.toLowerCase()!==roster.owner.toLowerCase())throw Error('Owner changed');
 const unchanged=p.raw.every((v,i)=>v===g.current[i]);
 const reset=!unchanged&&g.used>0;
 const fee=reset&&g.respecCount>0?50:0;
 if(fee>roster.essenceBalance)throw Error('Insufficient Essence for reset');
 const tx=[];
 const push=(label,to,data)=>tx.push({order:tx.length+1,label,chainId:8453,from:roster.owner,to,value:'0x0',data});
 const needsApproval=fee>0&&!roster.essenceApproved;
 const approvalData=flag=>'0xa22cb465'+DIAMOND.slice(2).padStart(64,'0')+word(flag);
 if(needsApproval)push('Approve Forge operator (all Forge tokens; revoke after reset)',FORGE,approvalData(1));
 if(reset)push('Reset earned skill-point allocation',DIAMOND,'0x4dbf60d2'+word(g.id));
 if(!unchanged&&p.spent)push('Allocate skill points',DIAMOND,'0xc889dfc4'+word(g.id)+a.map(word).join(''));
 if(needsApproval)push('Revoke newly granted Forge operator approval',FORGE,approvalData(0));
 return {format:'gotchi-respec-plan-v1',status:'unsigned-not-execution-simulated',gotchiId:g.id,capturedBlock:roster.block,capturedAt:roster.fetchedAt,essenceCost:fee,gas:'Not estimated; ETH required',transactions:tx,allocation:a,predictedClasses:p.classes,currentClasses:p.currentClasses,predictedStats:p.battler.stats,notes:['Execute in order, waiting for each successful receipt. Stop on failure.','Refresh owner, points, lock, fees, approval and equipment before signing.','Non-atomic reset/spend: if allocation fails after reset, points remain unallocated.','Preview assumes unchanged wearables/set bonuses. Battler uses its next snapshot, not immediate live updates.']};
}
module.exports={preview,prepare,classes,optimize,optimizeBuild,optimizationStatus};
