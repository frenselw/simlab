'use strict';
const assert=require('node:assert/strict'),I=require('./interaction'),M=require('./model'),O=require('./orbit'),T=require('./test-support');
assert.equal(I.nearest([{x:10,y:10,visible:true},{x:30,y:30,visible:false}],15,15,14),0);assert.equal(I.nearest([{x:10,y:10,visible:true}],40,10,24),null);
let s=M.change(T.reachOrbit(),{type:"workshop"});
s=M.change(s,{type:'part',stage:0,part:'engine',value:1});
console.log('rocket interaction: visible snap geometry, workshop edits and cancel paths passed');

assert.equal(I.nearest([{x:10,y:10,visible:true,compatible:false}],10,10,30),null);assert.equal(I.nearest([{x:90,y:50,bodyX:40,bodyY:50,visible:true,compatible:true}],40,50,30),0);assert.equal(I.nearest([{x:90,y:50,bodyX:40,bodyY:50,visible:true,compatible:false}],40,50,30),null);

assert.equal(I.wheelFactor(1,1,400),I.wheelFactor(16,0,400));
assert.equal(I.wheelFactor(1,2,400),I.wheelFactor(400,0,400));
assert.equal(I.wheelFactor(0,0,400),1);
assert.equal(I.wheelFactor(NaN,0,400),1);
assert.equal(I.wheelFactor(Infinity,0,400),1);
assert.equal(I.wheelFactor(-6000,0,400),I.wheelFactor(-600,0,400));
assert(I.wheelFactor(-20,0,400)>1&&I.wheelFactor(20,0,400)<1);

{
 const P=require('./parts'),before=JSON.stringify(s),cleared=M.change(s,{type:'clear-craft'});
 assert.equal(JSON.stringify(s),before);assert.deepEqual(cleared.craft,P.emptyCraft(0));assert.equal(cleared.phase,'workshop');assert.equal(cleared.flight,null);
 const restored=cleared;
 let rebuilt=M.change(restored,{type:'part',stage:0,part:'engine',value:0});rebuilt=M.change(rebuilt,{type:'part',stage:0,part:'small',value:1});rebuilt=M.change(M.change(rebuilt,{type:'capsule'}),{type:'launch'});T.validate(rebuilt);assert.equal(rebuilt.phase,'pad');
 for(const locked of [rebuilt,T.launched()])assert.deepEqual(M.change(locked,{type:'clear-craft'}),locked);
 console.log('rocket workshop: clear design preserves the design and rebuilds; flight rejects clearing');
}

{
  const P=require('./parts');
  let work=M.fresh();
  const apply=action=>{work=M.change(work,action);};
  apply({type:'part',stage:0,part:'engine',value:0});
  apply({type:'part',stage:0,part:'small',value:1});
  apply({type:'boosters'});
  apply({type:'separator'});
  const blocked=(from,part,to,reason)=>{
    assert.equal(P.transferBlock(work.craft,from,part,to),reason);
    assert.deepEqual(M.change(work,{type:'transfer',from,to,part,ordinal:0}),work);
  };
  assert(P.canFit(work.craft,1,'engine-0'));
  for(const to of [null,1])blocked(0,'engine-0',to,'boosters');
  apply({type:'part',stage:1,part:'engine',value:1});
  blocked(1,'separator',null,'separator');
  assert(P.canFit(work.craft,1,'small'));
  for(const to of [null,1])blocked(0,'small',to,'boosters');
  apply({type:'part',stage:0,part:'medium',value:1});
  assert.equal(P.transferBlock(work.craft,0,'small',0),null);
  apply({type:'transfer',from:0,to:0,part:'small',ordinal:0,at:2});
  assert.deepEqual(P.tanks(work.craft.stages[0]),['medium','small']);
  assert.equal(P.transferBlock(work.craft,0,'small',1),null);
  apply({type:'transfer',from:0,to:1,part:'small',ordinal:0,at:0});
  assert.equal(work.craft.stages[1].small,1);
  blocked(0,'medium',null,'boosters');
  apply({type:'transfer',from:0,to:null,part:'boosters'});
  apply({type:'capsule'});
  apply({type:'transfer',from:0,to:null,part:'medium',ordinal:0});
  assert(P.hasCapsule(work.craft)&&!P.complete(work.craft));
  assert(!P.canFit(work.craft,0,'medium'));
  apply({type:'transfer',from:1,to:null,part:'capsule'});
  assert(P.canFit(work.craft,0,'medium'));
  apply({type:'part',stage:0,part:'medium',value:1});
  apply({type:'capsule'});
  assert(P.complete(work.craft));
  console.log('Workshop source constraints, tank reordering and capped-stage repair passed.');
}
