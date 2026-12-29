import {AU,DAY,solarFrame} from './solar-state.js';

export function installDeparture(ui,controller,command){
  const flight=()=>controller.state.flight;
  const set=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
  const go=type=>{if(command({type}))controller.play();};
  ui.departureWait.onclick=()=>{
    if(flight()?.departure?.stage==='wait')command({type:'departure-cancel'});
    else go('departure-wait');
  };
  ui.departureCancel.onclick=()=>command({type:'departure-cancel'});
  ui.departureNext.onclick=()=>{
    const f=flight(),d=f?.departure;
    if(!d)return;
    switch(ui.departureNext.dataset.action){
      case 'aim':
        if(controller.running||!['turn','free','ignite'].includes(d.stage))return;
        for(const [key,value] of [['reference','local'],['angle',90],['throttle',1]])
          if(!command({type:'control',key,value}))break;
        break;
      case 'play':if(!controller.running)controller.play();break;
      case 'coast':
        if(command({type:'departure-coast'})){
          if(!ui.solarView.hidden&&ui.solarView.getAttribute('aria-pressed')!=='true')ui.solarView.click();
          controller.play();
        }
        break;
      case 'normal':command({type:'departure-cancel'});break;
      case 'map':
        ui.solarView.click();
        set(ui.departureNext,ui.solarView.getAttribute('aria-pressed')==='true'?'返回視角':'日心圖');
        break;
    }
  };
  const au=v=>Number.isFinite(v)?(v/AU).toFixed(4):'—';
  return f=>{
    const d=f?.departure,active=!!d&&controller.state.phase!=='ended';
    const ready=active&&f.lunar.handoff==='ready';
    const manual=active&&!ready&&f.moon.surface.height>RocketLunar.approachHeight;
    ui.departureGuide.hidden=!manual;
    ui.app.classList.toggle('departure-manual',manual);
    ui.app.classList.toggle('departure-ready',ready);
    ui.departureWait.hidden=!ready||!['start','wait'].includes(d.stage);
    if(!active){if(d)d.readings=null;return;}
    const elapsed=f.t-d.start;
    if(ready){
      set(ui.departureWait,d.stage==='wait'?'取消指引':'等候接手');
      d.message=d.stage==='start'?'目標 < 0.67 AU · 等候 5,200 秒或立即接手':
        d.stage==='wait'?'離月窗口 · 尚餘 '+Math.ceil(5200-elapsed).toLocaleString('en-US')+' 秒':
        d.stage==='window'?'已等候 5,200 秒 · 接手後設定方向及油門':'已過建議時刻 · 可以自行接手';
      return;
    }
    d.readings=null;
    if(!manual)return;
    const angle=Math.round(RocketLunar.localPitch(f))%360;
    const aim=f.controls.mode==='tilt'&&f.controls.angle===90&&f.controls.throttle===1;
    const running=controller.running;
    const orbit=solarFrame(f,controller.lunarTable,RocketLunar,RocketCelestial).orbit;
    if(f.moon.height>8e7&&f.orbit.height>2e7&&orbit){
      const speed=v=>(v/1000).toFixed(2)+' km/s';
      d.readings={range:au(orbit.r)+' AU',speed:speed(orbit.speed),radial:speed(orbit.radial),
        tangent:speed(Math.sqrt(Math.max(0,orbit.speed**2-orbit.radial**2))),
        peri:orbit.peri==null?'—':au(orbit.peri)+' AU',best:au(d.minimum)+' AU'};
    }
    const summary='目前最近 '+au(d.minimum)+' AU';
    const estimate='瞬時估算 '+au(orbit?.peri)+' AU';
    let title,note,button='',action='';
    switch(d.stage){
      case 'free':
      case 'turn':
      case 'ignite':{
        const turn=d.stage==='turn',seconds=Math.max(0,Math.ceil(5220-elapsed));
        title=turn?(running?'轉向中 · '+seconds+' 秒後暫停':'對月 90° · 油門 100%'):d.stage==='ignite'?'已到建議點火時刻':'自行離月 · 建議對月 90°';
        note='實際 '+angle+'° · '+(turn?(running?'目標 '+Math.round(f.controls.angle)+'°':'繼續後轉向 '+seconds+' 秒'):aim?'可手動點火':'可自行調整');
        if(!running&&!aim){button='套用建議';action='aim';}
        else if(!running&&turn){button='開始轉向';action='play';}
        break;
      }
      case 'burn':
        title=f.controls.throttle?'離月推進 · '+Math.round(f.controls.throttle*100)+'%':'油門為零 · 請增加推力';
        note='可選 20× · 燃料用盡時暫停';
        break;
      case 'cutoff':
        if(f.moon.bound){title='仍在月球引力束縛內';note=f.capsule.fuel?'可再次點火':'燃料已用盡';}
        else{
          title='已離開束縛軌道';note='固定慣性方向，滑行至近日點';
          button='定向快進';action='coast';
        }
        break;
      case 'cruise':
      case 'approach':
        title=d.readings?'離月飛行 · 第 '+Math.floor((f.t-d.ignition)/DAY+1)+' 日':summary;
        note=d.readings?'日心徑向回升至零即近日點':estimate;
        button='退出指引';action='normal';
        break;
      case 'near':
        title='即將到達近日點';note=summary;button='繼續飛行';action='coast';break;
      case 'arrived':
      case 'missed':
        title=(d.minimum<.67*AU?'達標 · ':'近日點 · ')+au(d.minimum)+' AU';
        note='離月後 '+((d.closest-(d.ignition??d.start))/DAY).toFixed(1)+' 日 · 目標 < 0.67';
        break;
      default:title='已停止快進';note='請檢查航向及地月距離';
    }
    if(!button&&!ui.solarView.hidden){
      button=ui.solarView.getAttribute('aria-pressed')==='true'?'返回視角':'日心圖';action='map';
    }
    set(ui.departureStep,title);set(ui.departureNote,note);
    ui.departureNext.hidden=!button;ui.departureCancel.hidden=action==='normal';
    ui.departureNext.dataset.action=action;set(ui.departureNext,button);
  };
}
