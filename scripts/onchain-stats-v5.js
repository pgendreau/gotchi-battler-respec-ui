#!/usr/bin/env node
// Data supplied by project lead via maintainer, 2026-12-13. Uncapped base stats only.
const maps = require('../data/v5/traitMaps.json');
const curve = require('../data/v5/playerGradeCurve.json');
const baseline = require('../data/v5/traitValueCurve.json');
const values = require('../data/v5/gradeValues.json');
function interpolate(anchors, level, get) {
  if (!Number.isFinite(level)) throw new Error('Finite level required');
  if (level <= anchors[0].level) return get(anchors[0]);
  for (let i=1;i<anchors.length;i++) {
    if (level <= anchors[i].level) {
      const a=anchors[i-1], b=anchors[i];
      return get(a)+(get(b)-get(a))*(level-a.level)/(b.level-a.level);
    }
  }
  return get(anchors[anchors.length-1]);
}
function gradeStrength(grade, level) {
  if (grade === '0') return Math.round(interpolate(baseline.anchors,level,a=>a.traitValue))*values['0'].mult;
  const index=curve.grades.indexOf(grade);
  if(index<0) throw new Error('Unknown grade: '+grade);
  return interpolate(curve.anchors,level,a=>a.values[index]);
}
const strength = t => t<50 ? 50-t : t-49;
function calculateStatsFromOnchainTraits(brs, traits, options={}) {
  if (!Number.isFinite(brs) || !Array.isArray(traits) || traits.length!==6 || !traits.every(Number.isFinite)) throw new Error('BRS and six finite traits required');
  if (options.levelCap != null) throw new Error('Level-cap conversion not yet validated; use a capped game export');
  const deviation=Math.max(0,100-strength(traits[4])-strength(traits[5]));
  const eyePenalty=Math.round(20*deviation/(deviation+30));
  const combatBrs=brs-eyePenalty, effectiveLevel=Math.round((combatBrs-300)/6.5)+1;
  const stats={}, grades={};
  for (const [stat,m] of Object.entries(maps)) {
    const raw=traits[m.traitKey];
    let grade='0';
    if ((raw<50)===m.isNegative) {
      let distance=Infinity;
      for (const g of curve.grades) {
        const delta=Math.abs(gradeStrength(g,effectiveLevel)-strength(raw));
        if (delta<=distance) {distance=delta;grade=g;}
      }
    }
    grades[stat]=grade;
    const v=m.baseValue+combatBrs*m.brsMultiplier+gradeStrength(grade,effectiveLevel)*m.multiplier;
    stats[stat]=stat==='health'?Math.round(v):Math.round(v*10)/10;
  }
  return {balanceVersion:'v5',brs,level:Math.round((brs-300)/6.5)+1,combatBrs,eyePenalty,effectiveLevel,grades,stats};
}
module.exports={gradeStrength,calculateStatsFromOnchainTraits};
if(require.main===module){
 const fs=require('fs');const input=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
 const roster=input.onchainGotchis || input;
 if(!Array.isArray(roster)) throw new Error('Expected API export or array');
 console.log(JSON.stringify(roster.map(g=>({id:g.id,name:g.name,snapshotBlock:g.snapshotBlock,...calculateStatsFromOnchainTraits(g.brs,[g.nrg,g.agg,g.spk,g.brn,g.eys,g.eyc])})),null,2));
}
