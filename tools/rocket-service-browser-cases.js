'use strict';
const assert=require('node:assert/strict');
const cases=['service-assembly','service-camera','service-flight','service-landing'];
async function run(name,{click,call,shot,wait,label}){
  const act=code=>call('const c=app.controller,f=c.state.flight,s=app.getScene();'+code);
  const until=(code,why)=>wait(()=>act('return '+code),why);
  const photo=()=>shot(label+'-'+name);
  async function measureRelease(){
    await act(`const samples=window.releaseSamples={};
      const mesh=s.rocket,parts=mesh.userData.parts;
      const sceneSet=s.setData,draw=s.draw;
      s.setData=function(data){
        if(!data.mission?.releasedService)return sceneSet.call(this,data);
        const start=performance.now();
        s.draw=function(){samples.setup=performance.now()-start;return draw.call(this);};
        try{sceneSet.call(this,data);}
        finally{s.draw=draw;s.setData=sceneSet;}
        samples.total=performance.now()-start;
        samples.cabin=mesh===s.rocket;
        samples.module=parts.some(p=>p===s.serviceDrop||p.parent===s.serviceDrop);
      };`);
  }
  async function verifyRelease(){
    const sample=await act('return window.releaseSamples');
    console.log(name+' release ms',sample);
    assert(sample.cabin&&sample.module,'Keep the existing capsule and module meshes');
    assert(await act(`return !document.querySelector('dialog[open]')&&s.rocket.userData.underbody.visible&&
      (!f.lunar||s.rocket.userData.lunarLegs.length===4)&&s.rocket.userData.flame.children.length===2&&
      s.serviceDrop.parent===s.scene&&!s.serviceDrop.userData.flame.visible&&
      s.rocket.userData.parts.length===1&&!s.rocket.deploy`));
  }
  if(name==='service-assembly'){
    for(const part of ['engine-0','large','capsule','service'])await click('[data-part="'+part+'"]');
    await until("c.state.craft.service==='standard'",'service attachment');
    assert(await act("return document.querySelector('[data-kit=standard]').getAttribute('aria-pressed')==='true'"));
    await click('[data-kit="deep"]');
    await until("c.state.craft.service==='deep'&&!s.hangar.rig.active",'service replacement');
    assert.equal(await act('return s.rocket.userData.height'),16.1);
    await photo();
    await click('#kitRemove');
    assert(await act('return !c.state.craft.service&&RocketParts.hasCapsule(c.state.craft)'));
    await click('#deepMission');
    await until("document.getElementById('deepOptions').open",'launch settings');
    await shot(label+'-service-dialog');
    await click('#launchDeep');
    // The first launch-pad render can be compiling shaders on software WebGL.
    await wait(()=>act("return !!f?.lunar?.carrier||(!document.getElementById('launchDeep').disabled&&!document.getElementById('deepError').hidden)"),'guided launch',60000);
    assert(await act("return !!f?.lunar?.carrier"),await act("return document.getElementById('deepError').textContent+' / '+c.notice+' / '+c.state.phase"));
    assert(await act("c.pause();return f.service.key==='standard'&&!f.service.wing&&!c.state.craft.service"));
    await shot(label+'-service-launch');
    assert(await act(`c.play();c.tick(438905-f.t,200000);c.pause();
      return f.lunar.handoff==='ready'&&f.service.wing===1&&f.capsule.fuel===260`));
    await shot(label+'-service-arrival');
    // A one-stage Earth flight retains the jettisoned boosters in its design.
    // Split during reentry and verify the hot vehicle keeps one effect.
    assert(await act(`const craft={...RocketParts.emptyCraft(0),capsule:true,boosters:2,service:'deep',
        stages:[{engine:0,large:2,small:0}]};
      const ship=RocketModel.flight(craft,'own',[RocketParts.R+80000,0,0,0,7600,0]);
      ship.status='flying';ship.boosters.status='jettisoned';
      c.state={...RocketModel.fresh(),craft,flight:ship,phase:'coast'};
      if(!c.command({type:'capsule-separate'}))return false;
      c.play();c.tick(5.2,300);c.pause();app.view('follow');
      window.earthGlow=s.rocket.userData.reentryEffects;
      return !!window.earthGlow&&s.rocket.userData.height===10&&RocketParts.canRelease(c.state.flight)`));
    await measureRelease();
    await click('#separateButton');
    await verifyRelease();
    assert(await act(`return !c.running&&f.capsule.fuel===30&&s.rocket.userData.height===4.4&&
      s.rocket.userData.reentryEffects===window.earthGlow&&window.earthGlow.parent===s.rocket`));
    return;
  }
  await click('#deepMission');
  await until("document.getElementById('deepOptions').open",'mission settings');
  if(name!=='service-landing')await click('[data-module="deep"]');
  await click('#startDeep');
  await until("f?.service&&s.rocket?.deploy&&!!s.flightReady",'service orbit');
  assert(await act("return !c.running&&f.capsule.fuel===260&&f.lunar.handoff==='ready'"));
  if(name==='service-camera'){
    await photo();
    await click('#viewButton');
    await until("document.getElementById('viewChoices').classList.contains('open')",'open camera menu');
    await click('#cameraLockToggle');
    await until("!document.getElementById('cameraLockMenu').hidden",'first tap opens targets');
    assert(await act(`const b=document.querySelector('[data-camera-lock="moon"]'),r=b.getBoundingClientRect();
      return r.height>=44&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));`));
    await shot(label+'-service-lock-menu');
    await click('[data-camera-lock="moon"]');
    await until("s.cameraLock==='moon'&&!document.getElementById('viewChoices').classList.contains('open')",'lock the Moon');
    assert(await act("return s.cameraLock==='moon'&&!c.running&&f.lunar.handoff==='ready'"));
    await click('#viewButton');
    await until("document.getElementById('viewChoices').classList.contains('open')",'reopen camera menu');
    await click('#cameraFollow');
    await until("!s.cameraLock",'return to free follow');
    assert(await act("return !s.cameraLock&&s.view==='follow'&&!c.running"));
    assert(await act(`const start=s.camera.quaternion.clone(),q=s.camera.quaternion;
      if(s.followFreedom!==1)return false;
      s.rotate(0,Math.PI/.006);
      if(s.camera.up.y>=0||Math.abs(start.angleTo(q)-Math.PI)>1e-6)return false;
      s.rotate(0,Math.PI/.006);
      if(start.angleTo(q)>1e-6)return false;
      s.rotate(0,Math.PI/.006);
      const inverted=q.clone(),h=f.moon.surface.height,clock=s.effectClock;
      try{
        for(const [height,amount] of [[20000,1],[12500,.5],[5000,0]]){
          f.moon.surface.height=height;s.draw();
          if(Math.abs(s.followFreedom-amount)>1e-6||inverted.angleTo(q)>1e-6)return false;
        }
        s.effectClock=performance.now();
        for(let i=0;i<160;i++){
          const last=s.orbitOrientation.clone();
          s.animateEffects(s.effectClock+16,false);
          if(last.angleTo(s.orbitOrientation)>.03201)return false;
        }
        s.draw();
        if(s.camera.up.y<=0)return false;
      }finally{s.effectClock=clock;f.moon.surface.height=h;s.orbitOrientation.copy(start);s.draw();}
      return true;`),'Lunar follow can traverse both poles without an altitude snap');
    assert(await act(`const r=s.rocket,base=r.scale.y;for(const z of [.4,2.5,1]){
      s.setZoom(z);s.draw();if(s.zoom!==z||r.scale.y!==base)return false;
    }return app.diagnostics().view==='follow'&&f.service.wing===1`));
    await click('#lunarTakeover');
    await act('c.play()');
    await until("RocketParts.canRelease(f)&&!document.getElementById('separateButton').disabled",'coasting release');
    await measureRelease();
    await click('#separateButton');
    await until('!!f.releasedService','live release');
    await verifyRelease();
    assert(await act('return c.running&&f.capsule.fuel===260&&!f.controls.lit'));
    return;
  }
  if(name==='service-flight'){
    await click('#lunarTakeover');
    assert(await act("return f.lunar.handoff==='manual'&&!c.running"));
    await act("app.command({type:'control',key:'throttle',value:1})");
    await click('#igniteButton');
    assert(await act("c.play();c.tick(2,100);c.pause();return f.service.fuel<4000&&f.capsule.fuel===260"));
    await photo();
    await click('#igniteButton');
    await until("!f.controls.lit",'engine shutdown');
    await act("c.play();c.tick(12,300);c.pause()");
    await until("RocketParts.canRelease(f)&&!document.getElementById('separateButton').disabled",'safe release');
    await measureRelease();
    await click('#separateButton');
    await until('!!f.releasedService','one-tap separation');
    await verifyRelease();
    assert(await act("return !c.running&&!f.controls.lit&&!f.service"));
    await act('c.play();c.tick(6,200);c.pause()');
    await click('[data-watch="service"]');
    assert(await act("return s.data.watching?.id==='service'&&!app.command({type:'ignite'})"));
    await click('#watchReturn');
    assert(await act("return !s.data.watching&&!!f.releasedService"));
    return;
  }
  assert(await act(`const b=document.getElementById('lunarAutoLand');
    b.click();b.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    return !document.querySelector('dialog[open]')&&b.textContent==='分離並自動登月'&&!!f.service&&!c.running`));
  await measureRelease();
  await click('#lunarAutoLand');
  await until('!!f.releasedService','verified separation');
  await verifyRelease();
  await photo();
  assert.equal(await act("c.play();c.tick(10000,250000);c.pause();return f.lunar.outcome"),'moon-landed');
}
module.exports={cases,run};
