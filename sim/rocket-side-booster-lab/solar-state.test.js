'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
test('ICRF state difference and ecliptic orientation',async()=>{
  const {AU,plane,relative,solarFrame,elements}=await import('./solar-state.js');
  const q=[1,2,3,4,5,6],s=[3,3,3,1,1,1];
  const frame=solarFrame({eci:q,t:10},{body(t,i){assert.equal(t,210);return i?s:q}},{epoch:()=>200},{SUN:100});
  assert.deepEqual(frame.ship,[-2,-1,0,3,4,5]);assert.deepEqual(frame.earth,[-3,-3,-3,-1,-1,-1]);
  assert.deepEqual(frame.moon,frame.ship);assert.deepEqual(relative(q,q),Array(6).fill(0));
  assert.deepEqual(plane(AU,0,0),[1,0]);assert(Math.abs(plane(0,0,AU)[1]-.3977771559)<1e-9);
  assert(Math.abs(plane(0,-AU,0)[1]+.9174820621)<1e-9);
  assert.equal(elements(Array(6).fill(0),1),null);
});
test('Circular, eccentric, escaping and degenerate solar states',async()=>{
  const {elements}=await import('./solar-state.js');
  const at=v=>elements([1,0,0,0,v,0],1);
  for(const v of [1,-1]){
    assert.equal(at(v).peri,1);assert.equal(at(v).apo,1);assert.equal(at(v).period,2*Math.PI);
  }
  assert(Math.abs(at(Math.sqrt(1.5)).apo-3)<1e-10);
  for(const v of [Math.sqrt(2-1e-9),Math.sqrt(2),2,0])assert.equal(at(v).period,null);
  assert.equal(at(0).peri,null);assert.equal(elements([2,0,0,-1,1,0],1).radial,-1);
});
