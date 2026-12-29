(function(root,factory){const node=typeof module==='object'&&module.exports,api=factory(node?require('./parts.js'):root.RocketParts,node?require('./model.js'):root.RocketModel,node?require('./orbit.js'):root.RocketOrbit,node?require('./recovery.js'):root.RocketRecovery,node?()=>require('./lunar-flight.js'):()=>root.RocketLunar);if(node)module.exports=api;root.RocketRuntime=api;})(typeof window==='undefined'?globalThis:window,function(P,M,O,R,lunar){
  'use strict';
  const IGNITION_HOLD=1.5, REALTIME_LAUNCH=6;
  const SEPARATION_LEAD=2, SEPARATION_TAIL=6;
  const separations=new Set(['jettison','separate','capsule-separate']);
  function separationPlayback(f){
    if(!f)return {active:false,boundary:Infinity};
    const scheduled=f.lunar?lunar().nextSeparation(f):undefined;
    if(f.pendingSeparation)return {active:true,boundary:f.pendingSeparation.at};
    if(f.t<(f.separationUntil??0)-1e-8)return {active:true,boundary:f.separationUntil};
    if(scheduled===undefined)return {active:false,boundary:Infinity};
    const start=scheduled-SEPARATION_LEAD,active=f.t>=start-1e-8;
    return {active,boundary:active?scheduled:start};
  }
  class Controller{
    constructor(render=()=>{},canLaunch=()=>true){
      this.render=render;this.canLaunch=canLaunch;this.state=M.fresh();this.running=false;this.notice='';this.events=[];this.ignitionHold=0;
      this.record=(type,t,f)=>{
        const mission=this.state.flight;
        if(separations.has(type)||type==='service-release')mission.separationUntil=t+SEPARATION_TAIL;
        const body=f===mission.lowerStage?'lower':f===mission.upperStage?(mission.craft.stages.length===1?'core':'upper'):f.capsule?.detached?'capsule':f.separated?'upper':'rocket';
        this.events=[{type,t,body},...this.events].sort((a,b)=>b.t-a.t).slice(0,2);
      };
    }
    get editable(){return true;}
    emit(){this.render(this);}
    start(){this.state=M.fresh();this.events=[];this.running=false;this.notice='';this.ignitionHold=0;this.emit();}
    queueSeparation(type){
      const f=this.state.flight;
      if(!f||f.pendingSeparation||!separations.has(type)||this.state.phase==='ended')return false;
      const possible=f.lunar?lunar().canRequestSeparation(f,type):
        JSON.stringify(M.change(this.state,{type}))!==JSON.stringify(this.state);
      if(!possible)return false;
      f.pendingSeparation={type,at:f.t+SEPARATION_LEAD};
      this.play();
      return true;
    }
    command(action){
      try{
        if(action.type==='orbit-practice'||action.type==='stage-practice'){
          if(this.state.phase!=='workshop'||!this.canLaunch())return false;
          // Fly a disposable two-stage craft. Never replace the workshop design.
          let demo=M.fresh();
          for(const stage of [0,1]){
            if(stage)demo=M.change(demo,{type:'separator'});
            demo=M.change(demo,{type:'part',stage,part:'engine',value:stage});
            demo=M.change(demo,{type:'part',stage,part:'large',value:stage?1:4});
          }
          for(const type of ['capsule','launch','ignite'])demo=M.change(demo,{type});
          for(let i=0;i<1800&&demo.phase!=='ended';i++){
            const f=demo.flight;
            if(!f.separated&&f.fuel[0]===0){
              if(action.type==='stage-practice')break;
              demo=M.change(M.change(demo,{type:'separate'}),{type:'ignite'});
            }
            demo=M.change(demo,{type:'control',key:'angle',value:Math.min(95,Math.max(0,(f.t-5)/175*95))});
            M.advance(demo,.5);
            const o=O.elements(demo.flight.state);
            if(o.hp>=200000&&o.ha<=400000&&o.e<=.03)break;
          }
          const flight=demo.flight;
          if(demo.phase==='ended'||(action.type==='orbit-practice'?!O.safe(flight.state):flight.fuel[0]!==0))return false;
          if(flight.controls.lit)demo=M.change(demo,{type:'stop'});
          demo.flight.preview=true;
          this.state={...this.state,phase:demo.phase,flight:demo.flight};
          this.running=false;this.events=[];this.ignitionHold=0;this.notice='';
          this.emit();return true;
        }
        if(action.type==='preview-pad'){
          if(this.state.phase!=='workshop'||!this.canLaunch())return false;
          const preview=[{type:'part',stage:0,part:'engine',value:0},
            {type:'part',stage:0,part:'large',value:3},{type:'boosters'},{type:'capsule'},{type:'launch'}]
            .reduce((state,step)=>M.change(state,step),M.fresh());
          if(!preview.flight)return false;
          preview.flight.preview=true;
          this.state={...this.state,phase:'pad',flight:preview.flight};
          this.running=false;this.events=[];this.ignitionHold=0;this.notice='';
          this.emit();return true;
        }
        if(action.type==='lunar-loadout'&&this.state.phase==='workshop'){
          this.state.craft=lunar().preset();
          this.emit();
          return true;
        }
        if(['launch-lunar','lunar-transfer','lunar-return','lunar-return-launch','lunar-landing-launch','lunar-orbit-start'].includes(action.type)&&this.state.phase==='workshop'&&this.canLaunch()){
          const landing=action.type==='lunar-landing-launch';
          const orbit=action.type==='lunar-orbit-start';
          const groundReturn=action.type==='lunar-return-launch';
          const transfer=action.type==='lunar-transfer'||action.type==='lunar-return';
          this.state.flight=orbit?lunar().openMoonOrbit(this.lunarTable,action.service,action.departure):landing?lunar().openLanding(this.lunarTable,undefined,action.service):transfer?lunar().transfer(this.lunarTable,action.type==='lunar-return'):
            lunar().open(groundReturn?lunar().preset():this.state.craft,this.lunarTable,groundReturn);
          this.state.phase=transfer||orbit?'coast':'pad';
          this.running=false;
          this.ignitionHold=0;
          this.events=[];
          this.notice='';
          if(landing){
            lunar().command(this.state,{type:'ignite'},this.lunarTable,this.record,true);
            this.ignitionHold=IGNITION_HOLD;
            this.running=true;
          }
          if(transfer)this.record(action.type,this.state.flight.t,this.state.flight);
          this.emit();
          return true;
        }
        if(this.state.flight?.lunar&&action.type!=='workshop'){
          const changed=lunar().command(this.state,action,this.lunarTable,this.record);
          if(changed){
            const d=this.state.flight.departure;
            if(d?.pause){delete d.pause;this.running=false;}
            if((d&&action.type==='moon-takeover')||action.type==='departure-cancel')this.running=false;
            // Start the verified landing before emitting so release draws only once.
            if(action.type==='service-land')this.running=true;
            if(action.type==='ignite'&&this.state.flight.status==='pad')this.ignitionHold=IGNITION_HOLD;
            this.emit();
          }
          return changed;
        }
        if(action.type==='launch'&&!this.canLaunch())return false;
        const before=this.state.flight,next=M.change(this.state,action);
        if(JSON.stringify(next)===JSON.stringify(this.state))return false;
        this.state=next;this.notice='';
        const f=next.flight;
        if(!f||!before||!M.thrust(f))this.ignitionHold=0;
        else if(action.type==='ignite'&&before.status==='pad'&&before.t===0&&!M.thrust(before))this.ignitionHold=IGNITION_HOLD;
        if(!f||!before)this.events=[];
        else{
          const body=R.selected(f),oldBody=R.selected(before);
          if(action.type==='ignite'&&body.controls.lit&&!oldBody.controls.lit)this.record('ignite',f.t,body);
          if(action.type==='jettison'&&f.boosters?.status==='jettisoned'&&before.boosters?.status!=='jettisoned')this.record('jettison',f.t,f);
          if(action.type==='separate'&&f.separated&&!before.separated)this.record('separate',f.t,f);
          if(action.type==='service-release'&&before.service&&!f.service)this.record('service-release',f.t,f);
          if(action.type==='capsule-separate'&&f.capsule.detached&&!before.capsule.detached)this.record('capsule-separate',f.t,f);
        }
        if(!['service-release','control','stop','separate','jettison','capsule-separate','chute-arm','select-body','auto-dispose'].includes(action.type))this.running=false;
        this.emit();return true;
      }catch(_){this.notice='這個操作未能完成，請再試一次。';this.emit();return false;}
    }
    tick(seconds,budget){
      if(!this.running)return null;
      const flight=this.state.flight,before=flight?.status,pending=flight?.pendingSeparation;
      const duration=pending?Math.min(seconds,Math.max(0,pending.at-flight.t)):seconds;
      const result=flight?.lunar?lunar().advance(this.state,duration,budget,this.lunarTable,this.record):M.advance(this.state,duration,budget,this.record);
      if(flight.departure?.pause){delete flight.departure.pause;this.pause();}
      if(this.state.serviceHold){delete this.state.serviceHold;this.pause();}
      if(before==='flying'&&this.state.flight.status==='landed'||this.state.phase==='ended')this.running=false;
      if(pending&&(!this.running||flight.t>=pending.at-1e-8)){
        delete flight.pendingSeparation;
        if(this.running&&!this.command({type:pending.type})){
          this.notice='飛行狀態已改變，未能分離。';
          this.emit();
        }
      }
      return result;
    }
    pause(){this.running=false;this.emit();}
    play(){
      if(!this.state.flight||['ended','workshop'].includes(this.state.phase))return;
      const d=this.state.flight.departure;
      if(d?.stage==='start')d.stage='wait';
      if(d?.stage==='window')d.stage='free';
      if(d?.stage==='near')d.stage='approach';
      this.running=true;this.emit();
    }
  }
  function warpLimit(flight,playback=separationPlayback(flight)){if(playback.active||!P.clear(flight))return 1;if(flight.lunar)return lunar().warpLimit(flight);
    if(flight.capsule?.detached&&flight.capsule.chute.armed&&flight.capsule.chute.phase==='stowed'){
      const wait=R.chuteWait(flight,M.atmosphere(O.elements(flight.state).height));
      if(wait&&wait!=='ready')return 1;
    }
    const lower=flight.lowerStage;
    if(lower&&!R.terminal(lower)&&(lower.controls.lit||flight.controlled==='lower'&&O.elements(lower.state).height<120000))return 20;
    if(flight.capsule?.detached){
      const upper=flight.upperStage;
      const activeUpper=upper&&!R.terminal(upper);
      const underChute=flight.status==='flying'&&flight.capsule.chute.phase!=='stowed';
      // A background disposal burn may run at parachute warp. Protect a
      // pilot's burn even after control switches back to the descending pod.
      if(underChute&&flight.controlled!=='upper'){
        return activeUpper&&upper.auto?.mode==='manual'&&upper.controls.lit?20:1000;
      }
      const needsFineRate=body=>body.controls.lit||O.elements(body.state).height<120000;
      if(activeUpper&&(needsFineRate(upper)||['waiting','turning','burning'].includes(upper.auto?.mode)))return 20;
      return !underChute&&!R.terminal(flight)&&needsFineRate(flight)?20:1000;
    }
    const {height}=O.elements(flight.state);
    if(flight.source==='own'&&!flight.separated&&flight.t<REALTIME_LAUNCH-1e-8&&height<20000&&['pad','flying'].includes(flight.status))return 1;
    return flight.controls.lit||P.burning(flight)||height<120000?20:1000;}
  function advanceFrame(controller,seconds,warp){
    if(!controller.running)return 0;
    // Leave time to display the descent even after a slow frame.
    let remaining=controller.state.flight.lunar?.handoff==='auto'?Math.min(seconds,.1):seconds;
    let elapsed=0,steps=0;
    if(controller.ignitionHold>0&&controller.state.flight.status==='pad'){
      const held=Math.min(remaining,controller.ignitionHold);
      controller.ignitionHold-=held;remaining-=held;
    }
    const deadline=controller.state.flight.departure||warp>10000?performance.now()+2:
      controller.state.flight.craft?.service?performance.now()+3:Infinity;
    while(controller.running&&remaining>1e-9&&steps<800){
      if(steps&&deadline!==Infinity&&performance.now()>=deadline)break;
      const f=controller.state.flight,o=f.orbit||O.elements(f.state),playback=separationPlayback(f);
      const limit=warpLimit(f,playback),rate=Math.min(f.departure?lunar().departureRate(f,warp):warp,limit);
      let request=Math.min(remaining*rate,playback.boundary-f.t);
      if(limit===1&&warp>1&&f.t<REALTIME_LAUNCH)request=Math.min(request,REALTIME_LAUNCH-f.t);
      // Approach the atmosphere boundary before rechecking the rate for the remaining wall time.
      if(rate>20&&f.status==='flying'&&o.height>120000&&o.radial<0)request=Math.min(request,Math.max(.001,(o.height-120000)/-o.radial));
      const result=controller.tick(request,1);if(!result||result.elapsed<=0||!result.steps)break;
      elapsed+=result.elapsed;remaining=Math.max(0,remaining-result.elapsed/rate);steps+=result.steps;
    }
    return seconds>0?elapsed/seconds:0;
  }
  return Object.freeze({Controller,separationPlayback,warpLimit,advanceFrame});
});
