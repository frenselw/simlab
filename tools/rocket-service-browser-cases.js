'use strict';
const assert=require('node:assert/strict');
const cases=['service-assembly','service-camera','service-flight','service-landing'];
async function run(name,{click,call,shot,wait,label}){
  const act=code=>call('const c=app.controller,f=c.state.flight,s=app.getScene();'+code);
  const until=(code,why)=>wait(()=>act('return '+code),why);
  const photo=()=>shot(label+'-'+name);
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
    assert(await act(`const r=s.rocket,base=r.scale.y;for(const z of [.4,2.5,1]){
      s.setZoom(z);s.draw();if(s.zoom!==z||r.scale.y!==base)return false;
    }return app.diagnostics().view==='follow'&&f.service.wing===1`));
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
    await click('#separateButton');
    await click('#releaseDialog [value="cancel"]');
    assert(await act("return !c.running&&!!f.service"));
    await click('#separateButton');
    await click('#confirmRelease');
    await until('!!f.releasedService','confirmed separation');
    assert(await act("return !c.running&&!f.controls.lit&&!f.service"));
    await act('c.play();c.tick(6,200);c.pause()');
    await click('[data-watch="service"]');
    assert(await act("return s.data.watching?.id==='service'&&!app.command({type:'ignite'})"));
    await click('#watchReturn');
    assert(await act("return !s.data.watching&&!!f.releasedService"));
    return;
  }
  await click('#lunarAutoLand');
  await until('!!f.releasedService','verified separation');
  await photo();
  assert.equal(await act("c.play();c.tick(10000,250000);c.pause();return f.lunar.outcome"),'moon-landed');
}
module.exports={cases,run};
