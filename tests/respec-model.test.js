const assert=require('node:assert/strict');
const {preview,prepare}=require('../ui/respec-model');
const owner='0x1111111111111111111111111111111111111111';
const g={id:'1',owner,base:[80,10,80,10,10,90],current:[82,8,80,10,10,90],equipped:[85,8,80,10,10,90],used:4,available:2,brs:530,respecCount:0,locked:false};
const r={owner,block:1,fetchedAt:'test',essenceBalance:50,essenceApproved:false};
assert.equal(preview(g,[2,-2,0,0]).brs,530);
assert.equal(preview(g,[0,0,0,0]).remaining,6);
assert.throws(()=>preview(g,[7,0,0,0]),/budget/);
assert.throws(()=>preview(g,[1.5,0,0,0]),/integer/);
assert.equal(prepare(g,[2,-2,0,0],r).transactions.length,0);
let p=prepare(g,[0,-6,0,0],r);
assert.equal(p.essenceCost,0);assert.equal(p.transactions.length,2);
assert.equal(p.transactions[1].data.slice(0,10),'0xc889dfc4');
assert.equal(p.transactions[1].data.slice(138,202),'f'.repeat(63)+'a');
p=prepare({...g,respecCount:1},[0,-6,0,0],r);
assert.equal(p.essenceCost,50);assert.equal(p.transactions.length,4);
assert.equal(p.transactions[0].to,p.transactions[3].to);
assert.equal(p.transactions[3].data.slice(-64),'0'.repeat(64));
assert.throws(()=>prepare({...g,respecCount:1},[0,-6,0,0],{...r,essenceBalance:49}),/Essence/);
assert.throws(()=>prepare({...g,locked:true},[0,0,0,0],r),/locked/);
assert.throws(()=>prepare(g,[0,0,0,0],{...r,owner:'0x2222'}),/Owner/);
assert.equal(prepare(g,[0,0,0,0],r).transactions.length,1);
assert.equal(prepare({...g,current:g.base,equipped:g.base,used:0,available:6},[0,-6,0,0],r).transactions.length,1);
console.log('Respec model tests passed');
const {classes}=require('../ui/respec-model');
assert.deepEqual(classes([101,101,-2,101,0,0]),['ninja','cleaver','healer','mage']);
assert.deepEqual(classes([-4,103,-4,92,0,0]),['enlightened','cleaver','healer']);
assert.deepEqual(classes([49,50,49,50,0,0]),['enlightened','cleaver','healer','mage']);
assert.deepEqual(classes([80,-17,90,70,0,0]),['tank']);
assert.deepEqual(preview(g,[0,0,0,0]).classes,classes(preview(g,[0,0,0,0]).traits));
const {optimize}=require('../ui/respec-model');
// Independent exhaustive oracle on a small budget, including ties and opposite sides.
const small={...g,base:[48,51,48,51,10,90],current:[48,51,48,51,10,90],equipped:[48,51,48,51,10,90],used:0,available:4,brs:400};
for(const targets of [['ninja'],['ninja','mage'],['enlightened','tank','healer','mage']])for(const exact of [true,false])for(const mode of ['brs','points']){
 let best=null;
 for(let a=-4;a<=4;a++)for(let b=-4;b<=4;b++)for(let c=-4;c<=4;c++)for(let d=-4;d<=4;d++){
  const allocation=[a,b,c,d],spent=allocation.reduce((x,y)=>x+Math.abs(y),0);if(spent>4)continue;
  const p=preview(small,allocation);
  if(!targets.every(x=>p.classes.includes(x))||exact&&p.classes.length!==targets.length)continue;
  if(!best||(mode==='brs'?(p.brs>best.brs||p.brs===best.brs&&p.spent<best.spent):(p.spent<best.spent||p.spent===best.spent&&p.brs>best.brs)))best=p;
 }
 const actual=optimize(small,targets,{exact,mode});
 assert.equal(actual?.brs,best?.brs);assert.equal(actual?.spent,best?.spent);
}
assert.throws(()=>optimize(g,['ninja','enlightened']),/Opposite/);
assert.throws(()=>optimize(g,[]),/Choose/);
assert.equal(optimize({...small,available:0},['ninja'],{exact:true}),null);
console.log('Optimizer matches exhaustive oracle for 12 target/objective combinations');
const {optimizeBuild}=require('../ui/respec-model');
let oracleBrs=-Infinity,oracleCount=0,oraclePeak=0;
for(let a=-4;a<=4;a++)for(let b=-4;b<=4;b++)for(let c=-4;c<=4;c++)for(let d=-4;d<=4;d++){
 const allocation=[a,b,c,d];if(allocation.reduce((s,v)=>s+Math.abs(v),0)>4)continue;
 const p=preview(small,allocation),peak=Math.max(...p.traits.slice(0,4).map(t=>t<50?50-t:t-49));
 if(p.brs>oracleBrs){oracleBrs=p.brs;oracleCount=0;oraclePeak=0;}
 if(p.brs===oracleBrs){oracleCount=Math.max(oracleCount,p.classes.length);oraclePeak=Math.max(oraclePeak,peak);}
}
for(const strategy of ['multiclass','dominant']){
 const result=optimizeBuild(small,strategy);assert.equal(result.maxBrs,oracleBrs);
 for(const p of result.options){assert.equal(p.brs,oracleBrs);assert.equal(strategy==='multiclass'?p.classes.length:Math.max(...p.traits.slice(0,4).map(t=>t<50?50-t:t-49)),strategy==='multiclass'?oracleCount:oraclePeak);}
}
assert.equal(optimizeBuild(small,'multiclass').options[0].classes.length,4);
assert.equal(optimizeBuild(small,'dominant').options.length,4);
console.log('Global BRS-first strategies match exhaustive oracle; four tied dominant choices retained');
const {optimizationStatus}=require('../ui/respec-model');
for(const strategy of ['multiclass','dominant']){
 const p=optimizeBuild(small,strategy).options[0];
 const installed={...small,current:p.raw,equipped:p.traits,brs:p.brs,used:p.spent,available:p.remaining};
 const status=optimizationStatus(installed);
 assert.equal(status.brsOptimal,true);assert.equal(status.brsGain,0);
 assert.equal(status[strategy==='multiclass'?'multiclassOptimal':'dominantOptimal'],true);
}
assert.equal(optimizationStatus(small).brsOptimal,false);
const gradeBuild=optimizeBuild(small,'smart').options[0];
const gradeInstalled={...small,current:gradeBuild.raw,equipped:gradeBuild.traits,brs:gradeBuild.brs,used:gradeBuild.spent,available:gradeBuild.remaining};
assert.equal(optimizationStatus(gradeInstalled).gradeOptimal,true);
assert.ok(optimizationStatus(small).maxGradeScore>=optimizationStatus(small).currentGradeScore);
console.log('PASS current-allocation optimal badges');
const {allocationPath,gradeScore}=require('../ui/respec-model');
const paid={...g,respecCount:2};
for(const [target,delta] of [[[2,-3,0,0],[0,-1,0,0]],[[3,-2,0,-1],[1,0,0,-1]]]){
 const plan=prepare(paid,target,{...r,essenceBalance:0});
 assert.equal(plan.transactions.length,1);assert.equal(plan.essenceCost,0);
 assert.equal(plan.transactions[0].data,'0xc889dfc4'+[1,...delta].map(x=>BigInt.asUintN(256,BigInt(x)).toString(16).padStart(64,'0')).join(''));
}
for(const target of [[1,-2,0,0],[2,-1,1,0],[-1,-2,0,0]])assert.equal(prepare(paid,target,r).essenceCost,50);
for(const sample of [small,paid,{...paid,available:0}]){
 const smart=optimizeBuild(sample,'smart');
 const score=p=>p.brs*1000+gradeScore(p)*5+p.classes.length;
 let best=-Infinity,direct=-Infinity;
 function brute(a,left){
  if(a.length<4){for(let x=-left;x<=left;x++)brute([...a,x],left-Math.abs(x));return;}
  const n=score(preview(sample,a));best=Math.max(best,n);
  if(!allocationPath(sample,a).reset)direct=Math.max(direct,n);
 }
 brute([],sample.used+sample.available);
 assert.equal(score(smart.options[0]),best);
 assert.equal(score(smart.direct),direct);
 if(best===direct)assert.ok(!allocationPath(sample,smart.options[0].allocation).reset);
}
console.log('PASS signed top-ups, reset-only changes and exhaustive Smart ranking');
