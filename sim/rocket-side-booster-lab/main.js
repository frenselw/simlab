
import {installFlightDeck} from './flight-deck.js';
import {installLunarControls} from './lunar-controls.js';
const P=window.RocketParts,M=window.RocketModel,O=window.RocketOrbit,Sky=window.RocketSky;
const d=Object.fromEntries([...document.querySelectorAll('[id]')].map(e=>[e.id,e])),fmt=(n,digits=1)=>Number.isFinite(n)?n.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits}):'—';
const sound=new RocketAudio.Sound();
// Align the fixed workbench with the visible area after browser UI or history changes.
// At pinch zoom the browser owns panning. Keep the unzoomed layout intact.
let viewportFrame=0;
function fitViewport(){
  viewportFrame=0;
  const viewport=window.visualViewport;
  const full=document.fullscreenElement||document.webkitFullscreenElement;
  if(!full&&viewport&&Math.abs(viewport.scale-1)>.01)return;
  const top=full?0:Math.max(0,viewport?.offsetTop||0);
  const height=full?innerHeight:viewport?.height||innerHeight;
  if(!(height>0))return;
  if(d.app.style.top!==top+'px')d.app.style.top=top+'px';
  if(d.app.style.height!==height+'px')d.app.style.height=height+'px';
}
function scheduleViewport(){
  if(!viewportFrame)viewportFrame=requestAnimationFrame(fitViewport);
}
fitViewport();
for(const event of ['resize','orientationchange','pageshow'])window.addEventListener(event,scheduleViewport);
for(const event of ['resize','scroll'])window.visualViewport?.addEventListener(event,scheduleViewport);
for(const event of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(event,scheduleViewport);

const launchAllowed=()=>Boolean(scene?.flightReady&&!scene.lost&&!renderLost);
const controller=new RocketRuntime.Controller(render,launchAllowed);
const renderLunar=installLunarControls(d,{controller,launchAllowed,command,setView,fmt,openProbe});
function openProbe(mount){
  interaction?.cancel();closeSound();controller.pause();
  controller.probe=mount(d,controller,scene,()=>{
    controller.probe=null;lastFrame=physicsTime=0;
    scene.resize();render();d.practiceMenu.focus({preventScroll:true});
  });
  syncSound();
}
let returnCamera=null,separationCamera=null,forecastJob=null,markerFrame=-1,lastLunarTrailSize=0,lastLunarHandoff=null;
let skyData=null,skyStart=Sky.DEFAULT_START;
const cameraLockLabels={sun:'太陽',moon:'月球',earth:'地球'};
let followLockReady=false;
let autoView=true;
const departure=()=>Sky.departure(d.skyDate.value,d.skyTime.value);
let assemblyWarningTimer=null,dialGesture=null;
let scene=null,view='factory',flightView='follow',selectedPart=null,selectedStage=0,assemblyDrag=null,selectedInstalled=null,lastPaths=-Infinity,lastHud=0,lastFrame=0,physicsTime=0,warp=1,actualWarp=1,warpSeconds=0,warpElapsed=0,trail=[],trailTime=-1,renderLost=false,renderMessage='',interaction=null,frameCount=0,targetFrame=-1,targetUpdates=0;
const EDIT_PHASE=()=>controller.state?.phase;
const separationTypes=new Set(['jettison','separate','capsule-separate']);
const stageName=part=>({service:'服務艙','engine-0':'大推力引擎','engine-1':'高效率引擎','engine-2':'均衡型引擎',medium:'中燃料箱',boosters:'固體助推器',small:'小燃料箱',large:'大燃料箱',separator:'分離器',capsule:'太空艙'}[part]||'零件');
const wideFlightEvents=matchMedia('(min-width: 1200px) and (not (any-pointer: coarse))');
const eventNames={ignite:'點火',liftoff:'火箭離地','booster-spent':'助推器燃盡',jettison:'助推器分離',separate:'級間分離','capsule-separate':'太空艙分離','drogue-opening':'減速傘開始張開','main-opening':'主傘開始張開',landed:'安全着陸',impact:'撞地',destroyed:'隔熱防護耗盡',
  'service-release':'服務艙分離','service-return':'抵達大氣層','lunar-transfer':'進入奔月軌道','lunar-return':'開始自由返回示範','return-coast':'飛掠後繼續滑行','return-entry':'進入地球大氣層',cutoff:'精準關機',injection:'奔月點火','correction-start':'航線修正點火','correction-stop':'航線修正關機',
  'lunar-closest':'最近月球','flyby':'完成月球飛掠','lunar-pass':'飛離近月區域','moon-impact':'撞擊月球',
  'moon-align':'近月轉向','moon-capture':'近月制動點火','moon-cutoff':'制動關機','moon-verify':'確認穩定環月','moon-landed':'安全着陸月面','moon-hard-landing':'月面硬着陸','moon-orbit-failed':'未能確認環月軌道','earth-impact':'撞擊地球','ephemeris-end':'到達日月星曆終點',
  'moon-auto-deorbit':'開始自動離軌','moon-auto-coast':'離軌關機','moon-auto-brake':'制動減速','moon-auto-descent':'自動下降',
  'moon-auto-survey':'懸停勘察落點','moon-auto-translate':'側向 RCS 改道','moon-auto-final':'垂直下降','moon-auto-no-site':'附近未找到安全落點'};
let renderedEvents=null,eventsExpanded=false;
function eventText({type,t,body}){
  const name={capsule:'太空艙',lower:'一級',upper:'二級',core:'主級'}[body]||'';
  const showBody=['ignite','landed','impact','destroyed'].includes(type);
  return 'T+ '+fmt(t)+' s　'+(showBody?name:'')+eventNames[type];
}
function renderFlightEvents(){
  const events=controller.events,[latest,previous]=events;
  if(renderedEvents!==events){
    const fresh=events.filter(event=>!renderedEvents?.includes(event));
    if(fresh.some(event=>separationTypes.has(event.type)))sound.cue('separate');
    d.latestEvent.textContent=latest?eventText(latest):'';
    d.previousEvent.textContent=previous?eventText(previous):'';
    if(fresh.length||!latest)d.flightEventAnnouncement.textContent=fresh.reverse().map(eventText).join('。');
    if(!latest)eventsExpanded=false;
    renderedEvents=events;
  }
  d.flightEvents.hidden=!latest;
  d.flightEventsToggle.hidden=!previous||wideFlightEvents.matches;
  d.flightEventsToggle.setAttribute('aria-expanded',String(eventsExpanded));
  d.flightEventsToggle.setAttribute('aria-label',eventsExpanded?'收合上一件飛行事件':'展開上一件飛行事件');
  d.previousEvent.hidden=!previous||!(wideFlightEvents.matches||eventsExpanded);
}
wideFlightEvents.addEventListener('change',renderFlightEvents);
d.flightEventsToggle.addEventListener('click',()=>{eventsExpanded=!eventsExpanded;renderFlightEvents();});

async function prepareFlight(){
  if(!scene||scene.flightReady||d.retryFlightPreparation.disabled)return;
  d.retryFlightPreparation.disabled=true;d.retryFlightPreparation.hidden=true;
  d.flightPreparation.textContent='正在準備飛行地形…';
  try{
    await scene.prepareFlight();
    d.flightPreparation.textContent='飛行地形已就緒。';
  }catch(error){
    console.warn('Flight preparation failed',error);
    d.flightPreparation.textContent='未能載入飛行地形。你可以繼續組裝，或重試。';
    d.retryFlightPreparation.hidden=false;
  }finally{
    d.retryFlightPreparation.disabled=false;render();
  }
}
d.retryFlightPreparation.addEventListener('click',prepareFlight);
let toastTimer;
function clearToast(){
  clearTimeout(toastTimer);
  d.toast.hidden=true;
}
function toast(message){
  clearToast();
  d.toast.textContent=message;
  d.toast.hidden=false;
  toastTimer=setTimeout(clearToast,3000);
}
function command(action,options){
  selectedInstalled=null;interaction?.cancel();
  // A camera-only copy never owns flight commands, including chute-arm.
  if(watching&&action.type!=='select-body'&&action.type!=='workshop')return false;
  if(watching&&action.type==='select-body'&&action.value===(controller.state.flight.controlled||'main')){
    watchStage(action.value);
    return true;
  }
  if(['select-body','workshop'].includes(action.type))watching=null;
  const before=controller.state;
  // Controller renders synchronously. Only a committed craft change can
  // start a job; transient drag previews never change mission data.
  const assembly=scene&&before?.phase==='workshop'&&['part','insert','transfer','boosters','separator','capsule','service'].includes(action.type);
  if(assembly)scene.assemblyCommand={action,chime:()=>sound.cue('snap')};
  try{
    if(!controller.command(action,options))return false;
  }finally{if(assembly)scene.assemblyCommand=null;}
  clearToast();
  if(assembly&&scene.hangar.rig.active)sound.cue('servo');
  else if(!separationTypes.has(action.type))sound.action(action,before,controller.state);
  if(['capsule-separate','select-body','service-release','service-land'].includes(action.type))lastPaths=-Infinity;
  if(action.type==='moon-takeover'||action.type==='moon-interrupt'||action.type==='manual'){
    if(action.type==='manual')releaseReturnCamera();warp=actualWarp=1;warpSeconds=warpElapsed=0;render();
  }
  if(action.type==='departure-cancel'){warp=actualWarp=1;warpSeconds=warpElapsed=0;render();}
  if(action.type==='select-body'){d.controlPanel.scrollTop=0;assemblyHint('');trail=[];trailTime=-1;lastPaths=-Infinity;}
  if(['launch-lunar','lunar-transfer','lunar-return','lunar-return-launch','lunar-landing-launch','lunar-orbit-start'].includes(action.type)){
    warp=action.service&&action.type==='lunar-orbit-start'?1:action.type==='launch-lunar'?1:action.type==='lunar-orbit-start'?100:RocketLunar.FAST_WARP;
    warpSeconds=warpElapsed=0;
  }
  if(['orbit-practice','stage-practice','launch','preview-pad','launch-lunar','lunar-transfer','lunar-return','lunar-return-launch','lunar-landing-launch','lunar-orbit-start','workshop'].includes(action.type)){
    d.controlPanel.scrollTop=0;trail=[];trailTime=-1;lastPaths=-Infinity;releaseReturnCamera();
    separationCamera=null;autoView=true;deck.reset();
    if(action.type==='lunar-return-launch')returnCamera='ascent';
    else if(action.type==='lunar-return')returnCamera='outbound';
  }
  return true;
}
function setView(next,reset=false,lock=null){
  if(watching&&next!=='follow'){watching=null;lastPaths=-Infinity;render();}
  interaction?.resetPan();if(['orbit','plane'].includes(next)&&!scene?.flightReady)return;closeCameraLockMenu();if(next!=='follow')followLockReady=false;else if(lock)followLockReady=true;if(controller.state?.flight)flightView=next;view=next;scene?.setView(next,reset,lock);renderScene();
  const f=controller.state?.flight;
  if(f?.lunar?.landingMission)renderLunar(currentForecast(f));
}
function releaseReturnCamera(){autoView=false;deck.closeDiagram();deck.updateViews();returnCamera=null;if(separationCamera)separationCamera.restore=false;}
function directReturnCamera(f){
  if(!f)return;
  if(autoView&&f.lunar?.landingMission&&f.lunar.handoff==='auto'&&view!=='follow')setView('follow',true);
  if(f?.lunar?.landingMission){
    if(f.lunar.handoff==='ready'&&lastLunarHandoff!==f){
      lastLunarHandoff=f;cancelDial();closeWarpMenu();
      setControlsCollapsed(false);
      if(f.departure){d.departureWait.focus({preventScroll:true});return;}
      if(f.service){d.lunarTakeover.focus({preventScroll:true});return;}
      d.lunarAutoLand.focus({preventScroll:true});
      d.lunarAutoLand.scrollIntoView({block:'nearest'});
    }
    if(f.lunar.handoff)return;
  }
  if(!autoView)return;
  if(f&&controller.state.phase!=='ended'&&RocketRuntime.separationPlayback(f).active){
    if(!separationCamera){
      separationCamera={view,lock:scene?.cameraLock,restore:view!=='follow'||Boolean(scene?.cameraLock)};
      if(separationCamera.restore)setView('follow',true);
    }
    return;
  }
  if(separationCamera){
    const camera=separationCamera;
    separationCamera=null;
    if(camera.restore&&autoView&&f&&controller.state.phase!=='ended')setView(camera.view,true,camera.lock);
  }
  if(!f.lunar&&f.status==='flying'){
    const coasting=!f.capsule.detached&&!f.controls.lit&&O.safe(f.state);
    if(coasting&&view!=='plane')setView('plane',true);
    else if(!coasting&&view==='plane')setView('follow',true);
  }
  if(!returnCamera||!scene||!f?.lunar?.freeReturn)return;
  if(f.lunar.manual){releaseReturnCamera();return;}
  if(f.lunar.entry){returnCamera=null;setView('follow',true);}
  else if(returnCamera==='ascent'&&f.capsule.detached&&!RocketLunar.guidanceLocked(f)){returnCamera='outbound';setView('orbit',true);}
  else if(returnCamera==='outbound'&&f.moon.height<22000000&&!f.lunar.returning){returnCamera='moon';setView('follow',true,'moon');}
  else if((returnCamera==='moon'||returnCamera==='outbound')&&f.lunar.returning){returnCamera='earth';setView('orbit',true);}
}
const forecastFuel=f=>f.capsule.detached?P.podFuel(f):f.fuel[f.active];
function canForecast(f){
  const l=f?.lunar;
  if(!l||P.burning(f)||l.entry||l.outcome||f.orbit.height<120000)return false;
  if(f.controls.lit&&!(l.handoff==='manual'&&RocketLunar.localForecast(f)))return false;
  return l.landingMission?l.handoff!=='auto'&&(f.capsule.detached||f.t>=l.transferCutoff):
    !RocketLunar.guidanceLocked(f);
}
function matchesForecast(f,job){
  return job?.flight===f&&job.service===f.service?.key&&job.active===f.active&&job.detached===f.capsule.detached&&
    job.local===RocketLunar.localForecast(f)&&(job.local||job.fuel===forecastFuel(f));
}
function currentForecast(f){
  if(!canForecast(f)||!matchesForecast(f,forecastJob))return null;
  const result=forecastJob.result;
  return result?.times.at(-1)>f.t?result:null;
}
function updateForecast(frameInterval){
  const f=controller.state?.flight;
  if(!canForecast(f)||controller.running&&f?.departure?.stage==='cruise'&&f.moon.height>8e7){forecastJob=null;return false;}
  if(!matchesForecast(f,forecastJob))forecastJob=null;
  const local=RocketLunar.localForecast(f),fuel=forecastFuel(f),now=performance.now();
  const rapid=local&&(f.controls.lit||f.lunar.braking);
  const job=forecastJob;
  // Retain the last complete curve while a fresh cutoff prediction is sliced
  // across frames. A short burn entirely between frames still changes fuel.
  const changed=job&&local&&(job.rapid!==rapid||job.fuel!==fuel);
  const expired=job&&!job.steps&&(f.t-job.t>=(local?60:f.lunar.landingMission?300:21600)||
    local&&(job.result?.times.at(-1)<=f.t||Object.values(job.result?.events||{}).some(event=>event.t<=f.t)));
  if(!job||changed&&(!rapid||!job.steps&&now-job.started>=100)||expired){
    forecastJob={flight:f,service:f.service?.key,t:f.t,active:f.active,detached:f.capsule.detached,fuel,rapid,local,started:now,
      steps:RocketLunar.forecast(f,controller.lunarTable,rapid),result:currentForecast(f)};
  }
  if(!forecastJob.steps)return false;
  // On a slow renderer a second slice could leave a whole frame of lag.
  // Keep the usual 3 ms on fast devices and allow up to 10 ms during burns.
  const budget=f.departure ? .5 : f.craft.service ? .7 : rapid?Math.min(10,Math.max(3,frameInterval*.15)):3;
  const deadline=performance.now()+budget;
  do{
    const next=forecastJob.steps.next();
    if(next.done){
      forecastJob.result=next.value;forecastJob.steps=null;
      return true;
    }
  }while(performance.now()<deadline);
  return false;
}
function resetView(){
  if(solar.active){interaction?.cancel();solar.home();return;}
  if(!scene||renderLost)return;
  interaction?.cancel();
  if(scene.cameraLock)releaseReturnCamera();
  if(!controller.state?.flight){setView(view,true);return;}
  interaction?.resetPan();
  closeCameraLockMenu();
  scene.returnToDefault();
  renderScene();
}
d.resetView.addEventListener('click',resetView);
function updateNavigationMarkers(){
  if(solar.active)return;
  const drift=controller.state?.flight?.moon?.surface?.driftSurface;
  const arrow=drift&&d.hudHorizontal.dataset.grade&&!renderLost?scene?.driftArrow(drift):'';
  if(d.hudHorizontalLabel.dataset.arrow!==arrow)d.hudHorizontalLabel.dataset.arrow=arrow||'';
  const adjusted=scene&&(scene.orbitOrientation||scene.orbitFocus||scene.cameraLock||scene.zoom!==1);
  d.resetView.dataset.returning=String(!!scene?.cameraReturn);
  d.resetView.hidden=!adjusted||renderLost||!controller.state?.flight;
  const markers=!renderLost&&scene?scene.mapMarkers():[];
  const place=(element,point)=>{element.style.left=point.x+'px';element.style.top=point.y+'px';};
  const events=!renderLost&&scene&&d.missionOverlay.hidden?scene.lunarMarkers():{};
  let previous;
  for(const [key,label] of [['contact',d.mapContact],['peri',d.mapPeri],['apo',d.mapApo]]){
    const point=events[key],contact=key==='contact';
    label.hidden=!point?.visible;
    if(label.hidden)continue;
    const seconds=Math.max(0,Math.ceil(point.t-controller.state.flight.t));
    const value=contact?'預計接地 '+Math.floor(seconds/60)+'分'+seconds%60+'秒':
      (key==='peri'?'Pe ':'Ap ')+fmt(point.height/1000,1)+' km';
    if(label.textContent!==value)label.textContent=value;
    const edge=contact?76:52,width=d.stage.clientWidth,height=d.stage.clientHeight;
    const x=Math.max(edge,Math.min(width-edge,point.x));
    const above=point.y>height*.5;
    const y=point.y+(above?-1:1)*(point.nearShip?40:22);
    label.classList.toggle('near-ship',point.nearShip);
    if(previous&&Math.abs(x-previous.x)<112&&Math.abs(y-previous.y)<28){label.hidden=true;continue;}
    previous={x,y};
    label.dataset.above=String(above);
    label.style.setProperty('--label-tick',point.x-x+'px');
    place(label,{x,y:point.y});
  }
  for(const [i,label] of [d.mapMoon,d.mapEncounter].entries()){
    const point=markers[i];
    label.hidden=!point?.visible||i===0&&scene?.moonMap;
    if(!label.hidden){
      const x=Math.max(54,Math.min(d.stage.clientWidth-54,point.x));
      label.dataset.above=String(point.y>d.stage.clientHeight-60);
      label.style.setProperty('--label-tick',point.x-x+'px');
      place(label,{x,y:point.y});
    }
  }
}
function orbitHTML(q,o=O.elements(q),body='地'){return `<div>近${body}點 <span class="math"><i>h</i><sub>p</sub></span><b>${o.bound?fmt(o.hp/1000)+' km':'—'}</b></div><div>遠${body}點 <span class="math"><i>h</i><sub>a</sub></span><b>${o.bound?fmt(o.ha/1000)+' km':'非束縛軌道'}</b></div><div>偏心率 <span class="math"><i>e</i></span><b>${fmt(o.e,3)}</b></div><div>周期 <span class="math"><i>T</i></span><b>${o.bound?fmt(o.period/60)+' min':'—'}</b></div>`;}
function selectedFlight(){return RocketRecovery.selected(controller.state?.flight);}
const assemblyName=index=>controller.state.craft.stages.length===1?'主級':index?'上級':'下級';
function assemblyHint(message){d.partSelection.hidden=!message;d.partSelection.textContent=message;}
function assemblyWarning(message='',hold=false){clearTimeout(assemblyWarningTimer);d.assemblyWarning.hidden=!message;d.assemblyWarning.textContent=message;if(message&&!hold)assemblyWarningTimer=setTimeout(()=>{d.assemblyWarning.hidden=true;},2600);}
d.kitRemove.onclick=()=>transfer({part:'service',ordinal:0,stage:controller.state.craft.stages.length-1},null);
let selectedKit='standard';
function partAction(part,index,at){if(part==='service')return {type:'service',value:selectedKit};if(part==='separator'||part==='capsule'||part==='boosters')return {type:part};if(at!==undefined&&!part.startsWith('engine-'))return {type:'insert',stage:index,part,at};return part.startsWith('engine-')?{type:'part',stage:index,part:'engine',value:Number(part.slice(-1))}:{type:'part',stage:index,part,value:(controller.state.craft.stages[index][part]||0)+1};}
function selectStage(index){if(!controller.editable||controller.state?.phase!=='workshop'||!controller.state.craft.stages[index])return;selectedStage=index;assemblyWarning();assemblyHint('正在裝配'+assemblyName(index)+'。');render();}
function attach(index=selectedStage,at){const s=controller.state;if(selectedPart==='service'){
    index=s.craft.stages.length-1;
    if(!P.canFit(s.craft,index,'service'))return assemblyWarning('請先完成各級引擎和油箱。');
    const value=selectedKit;
    if(s.craft.service===value)return assemblyHint('已裝好，可選另一款更換。');
    import('./service-art.js').then(()=>{
      if(controller.state===s&&value===selectedKit&&command({type:'service',value}))assemblyHint(P.services[value].name+'服務艙已接合。');
    }).catch(()=>assemblyWarning('服務艙載入失敗，請再試。'));
    return;
  }
  if(selectedPart==='capsule')index=s.craft.stages.length-1;if(['separator','boosters'].includes(selectedPart))index=0;if(!selectedPart||s.phase!=='workshop'||!s.craft.stages[index])return;const engine=selectedPart.startsWith('engine-');if(!P.canFit(s.craft,index,selectedPart)){let message;if(selectedPart==='capsule')message=P.hasCapsule(s.craft)?'太空艙已安裝；每枚火箭只需一個。':'先完成每一級的引擎和燃料箱，最後再裝太空艙。';else if(selectedPart==='separator')message=s.craft.separator?'已安裝分離器；本模擬最多兩級。':P.hasCapsule(s.craft)?'先取下太空艙，再加裝分離器和上級。':'先裝好下級引擎和燃料箱，再在頂部安裝分離器。';else if(selectedPart==='boosters')message=(s.craft.boosters||0)>=4?'最多安裝兩對助推器；只可裝在最下級。':'先完成最下級引擎和燃料箱。';else message=engine?'引擎位已有零件，請先取出。':P.hasCapsule(s.craft)?'先取下太空艙，再加裝燃料箱。':s.craft.stages[index].engine===null?'先安裝這一級的引擎，再向上加燃料箱。':assemblyName(index)+'最多四個燃料箱。';assemblyWarning(message);assemblyHint(message);render();return;}const changed=command(partAction(selectedPart,index,at));if(changed&&selectedPart!=='boosters')selectedStage=selectedPart==='separator'?1:index;assemblyHint(changed?(selectedPart==='separator'?'分離器已接在下級頂部，接着裝上級引擎。':selectedPart==='capsule'?'太空艙已裝好，可以前往發射台。':stageName(selectedPart)+'已裝到'+assemblyName(index)+'。'):controller.notice||'未能加入這件零件，請再試。');render();}

function removalHint(source){
  if(!source)return '';
  const block=P.transferBlock(controller.state.craft,source.stage,source.part,null);
  if(block==='separator')return '先取下太空艙及上級零件，再移除分離器。';
  if(block==='boosters')return '先取下助推器，才能移走'+assemblyName(0)+(source.part.startsWith('engine-')?'引擎。':'最後一個燃料箱。');
  return '';
}
function transfer(source,to,at){
  if(!source)return;
  const warning=to!==source.stage&&removalHint(source);
  if(warning){assemblyWarning(warning);assemblyHint(warning);return;}
  selectedStage=to??source.stage;
  if(to===source.stage&&at===undefined){assemblyHint('零件已放回原位。');return;}
  const changed=command({type:'transfer',from:source.stage,to,part:source.part,ordinal:source.ordinal,at});
  assemblyHint(changed?stageName(source.part)+(to===null?'已放回元件箱。':'已移至'+assemblyName(to)+'。'):'這個位置未能接合，零件已放回原位。');
  render();
}

function setControlsCollapsed(collapsed){
  d.app.classList.toggle('controls-collapsed',collapsed);
  if(!collapsed)d.controlPanel.scrollTop=0;
  d.controlPanel.hidden=collapsed;
  d.dataButton.hidden=collapsed||!controller.state?.flight;

  d.toggleFlightControls.setAttribute('aria-expanded',String(!collapsed));
  d.toggleFlightControls.textContent=collapsed?'操控':'專注';
  d.toggleFlightControls.setAttribute('aria-label',collapsed?'操控模式':'專注模式');
  d.toggleFlightControls.title=collapsed?'顯示儀表和操控':'隱藏儀表和操控';
}

function updateBuildGuide(craft,complete,twr){
  const stage=craft.stages[selectedStage],upper=selectedStage===1;
  const missingEngine=stage.engine===null,missingTank=!missingEngine&&!P.stageComplete(stage);
  const next=craft.stages.findIndex(st=>!P.stageComplete(st));
  const capped=P.hasCapsule(craft)&&craft.stages.some(st=>!P.tanks(st).length);
  d.launchButton.hidden=!complete;
  d.buildStep.textContent=complete?'組裝完成':capped?'先取下太空艙':missingEngine?(upper?'裝上級引擎':'先選引擎'):
    missingTank?'加裝燃料箱':next>=0?'組裝'+assemblyName(next):'安裝太空艙';
  d.buildGuide.textContent=complete?(twr<=1?'推重比不足，建議調整':'推重比 '+fmt(twr,2)):
    capped?'點選太空艙並取出，再補裝燃料箱':
    missingEngine?'點按安裝，或拖動零件圖':missingTank?'選擇容量，可疊加至四個':
    next>=0?'先點選'+assemblyName(next)+'，再補裝'+(craft.stages[next].engine===null?'引擎':'燃料箱'):
      craft.separator?'最後裝上太空艙':'或加分離器，組裝兩級火箭';
  for(const b of d.partsGrid.querySelectorAll('[data-part]')){
    const part=b.dataset.part;
    const to=part==='capsule'||part==='service'?craft.stages.length-1:['separator','boosters'].includes(part)?0:selectedStage;
    const fits=P.canFit(craft,to,part);
    b.classList.toggle('fits',fits);
    b.classList.toggle('suggested',fits&&!complete&&!capped&&(missingEngine?part.startsWith('engine-'):
      missingTank?['small','medium','large'].includes(part):next<0&&part==='capsule'));
  }
  const installed=craft.service;
  for(const b of d.serviceKit.querySelectorAll('[data-kit]')){
    const kit=b.dataset.kit;
    b.setAttribute('aria-pressed',String(installed===kit));
    b.dataset.installed=String(installed===kit);
  }
  d.kitRemove.hidden=!installed;
  d.kitHint.textContent=P.bodyComplete(craft)?
    (installed?'已裝'+P.services[installed].name+' · 點另一款更換':
    '推重比預估 · '+Object.entries(P.services).map(([service,s])=>s.name+' '+fmt(P.twr({...craft,service,capsule:true}),2)).join(' ／ ')):
    '完成各級引擎和油箱後可選裝';
  return capped;
}

function render(){
  if(controller.probe)return;
  if(!controller.running){physicsTime=0;warpSeconds=warpElapsed=0;}else if(!physicsTime)physicsTime=performance.now();
  const s=controller.state,editable=controller.editable,phase=EDIT_PHASE();
  d.notice.hidden=!controller.notice;d.notice.textContent=controller.notice;
  const invalidSky=Boolean(skyData&&departure()===null);
  d.skyDate.setAttribute('aria-invalid',String(invalidSky));d.skyTime.setAttribute('aria-invalid',String(invalidSky));d.skyError.hidden=!invalidSky;
  d.practiceStages.disabled=d.practiceOrbit.disabled=d.padPreview.disabled=!launchAllowed();
  d.designStatus.textContent=s?.flight?.preview?'示範試飛，保留原設計':'保留火箭設計';
  d.workshopPanel.hidden=!s||phase!=='workshop';d.flightPanel.hidden=!s||phase==='workshop';d.flightDeck.hidden=d.flightReadoutBar.hidden=d.flightPanel.hidden;if(d.flightDeck.hidden){closeWarpMenu();closeBodyMenu();}d.learningNotes.hidden=!s;
  d.toggleFlightControls.hidden=!s?.flight;
  if(d.toggleFlightControls.hidden&&d.controlPanel.hidden)setControlsCollapsed(false);
  d.partsGrid.querySelectorAll('[data-part]:not([data-kit])').forEach(b=>b.setAttribute('aria-pressed',String(selectedPart===b.dataset.part)));
  if(s){d.payloadMass.textContent=210;
    if(!d.workshopPanel.hidden){selectedStage=Math.min(selectedStage,s.craft.stages.length-1);const complete=P.complete(s.craft),mass=P.mass({capsule:RocketRecovery.fresh(),craft:s.craft,separated:false,boosters:s.craft.boosters?{status:'ready',fuel:P.BOOSTER.fuel}:null,fuel:s.craft.stages.map(P.capacity)}),twr=P.twr(s.craft);const capped=updateBuildGuide(s.craft,complete,twr);d.massValue.textContent=fmt(mass,0)+' kg';d.launchThrustValue.textContent=complete?fmt((P.ENGINES[s.craft.stages[0].engine].thrust+((s.craft.boosters||0)*P.BOOSTER.thrust))/1000,0)+' kN':'—';d.twrValue.textContent=complete?fmt(twr,2):'—';d.launchButton.disabled=!complete||!launchAllowed();d.clearCraft.disabled=renderLost||!s.craft.separator&&!P.hasCapsule(s.craft)&&s.craft.stages.every(st=>st.engine===null&&st.small+(st.medium||0)+st.large===0);const missing=s.craft.stages.findIndex(st=>!P.stageComplete(st));d.designHint.textContent=capped?'先取下太空艙，再加裝燃料箱。':missing>=0?(assemblyName(missing)+(s.craft.stages[missing].engine===null?'：先安裝引擎。':'：向上加至少一個燃料箱。')):!P.hasCapsule(s.craft)?(s.craft.stages.length===1?'可加燃料箱或分離器；最後裝太空艙。':'上級已齊備；最後裝上太空艙即可發射。'):twr<=1?'推力暫時未能克服重量。可以照樣試點火，或調整設計。':'可以試飛了！燃料更多亦會令火箭更重，試試找平衡。';}
    const f=RocketRecovery.selected(s.flight);
    const separation=RocketRuntime.separationPlayback(s.flight);
    const limit=s.flight?RocketRuntime.warpLimit(s.flight,separation):20;
    if(!f?.lunar&&!separation.active)warp=Math.min(warp,limit);
    const warpDisabled=!f||!editable||phase==='ended'||f?.departure?.stage==='window';if(d.timeWarp.disabled!==warpDisabled)d.timeWarp.disabled=warpDisabled;
    const requested=f?.departure?RocketLunar.departureRate(f,warp):warp;
    const clock=f?.departure&&controller.running&&requested>1000&&actualWarp>1;
    const limited=!warpDisabled&&requested>limit||clock,warpLabel=requested+'×',
      limitLabel=clock?'實 '+Math.round(actualWarp)+'×':'限 '+limit+'×';
    if(d.timeWarp.value!==String(requested))d.timeWarp.value=requested;
    if(d.timeWarpLabel.textContent!==warpLabel)d.timeWarpLabel.textContent=warpLabel;
    if(d.timeWarpLimit.textContent!==limitLabel)d.timeWarpLimit.textContent=limitLabel;
    d.timeWarpLimit.hidden=!limited;
    const warpName='所選時間倍率 '+requested+'倍'+(limited?'，暫時上限 '+limit+'倍':'');
    if(d.timeWarp.getAttribute('aria-label')!==warpName)d.timeWarp.setAttribute('aria-label',warpName);
    for(const option of d.timeWarpMenu.querySelectorAll('[data-time-warp]')){const disabled=warpDisabled||((!f?.lunar||separation.active)&&Number(option.value)>limit),label=option.value+'×',pressed=String(Number(option.value)===requested);option.hidden=Number(option.value)>(f?.departure?200000:f?.lunar?50000:1000);if(option.disabled!==disabled)option.disabled=disabled;if(option.textContent!==label)option.textContent=label;if(option.getAttribute('aria-pressed')!==pressed)option.setAttribute('aria-pressed',pressed);}
    if(warpDisabled||d.flightDeck.hidden)closeWarpMenu();
    const separationHint='分離前後以 1× 播放，之後回復所選倍率。';
    const lunarHint='接近月球、轉向或點火時會暫時減速，所選倍率會保留。';
    const chuteHold=limit===1&&!separation.active&&!s.flight?.lunar&&s.flight?.capsule?.detached;
    const earthHint=chuteHold?'暫緩開傘期間使用 1×，請查看開傘提示。':
      '一般飛行上限 20×。真空關機滑行或開傘後可用 1000×，手控點火仍限 20×。';
    d.timeWarpHint.textContent=(limited?'所選 '+warpLabel+'，現時上限 '+limit+'×。':'')+
      (separation.active?separationHint:f?.lunar?lunarHint:earthHint);
    const warpTitle=separation.active?'分離播放 · 1×':f?.lunar?'目前上限 '+limit+'×':
      chuteHold?earthHint:limit===1?'發射初段使用實時 1×。':limit===20?earthHint:'可用全部倍率，最高1000×。';
    if(d.timeWarp.title!==warpTitle)d.timeWarp.title=warpTitle;
    d.warpStatus.hidden=!f||!editable;
    if(d.warpStatus.title!==warpTitle)d.warpStatus.title=warpTitle;
    const lunarStatus=(clock?'實際 '+fmt(actualWarp,0)+'× · ':'')+(controller.running?'':'已暫停 · ')+'所選 '+warpLabel+(limited?' · 暫限 '+limit+'×':'');
    const warpText=separation.active?'分離 · 1×':f?.lunar?lunarStatus:
      controller.running?'實際 '+fmt(actualWarp,1)+'×':chuteHold?'開傘待命 · 1×':limit===1?'發射 · 1×':limit===20?'上限 20×':'最高 '+limit+'×';
    if(d.warpStatus.textContent!==warpText)d.warpStatus.textContent=warpText;
    if(f&&editable){syncReference(f);d.timeValue.textContent=fmt(f.t)+' s';const stageLabel=f===s.flight?.lowerStage?'一級':f.capsule?.detached?(f.lunar?.landingMission?'登月艙':'太空艙'):s.flight?.upperStage?remainingStageName(s.flight):f.craft.stages.length===1?'主級':f.active?'上級':'下級';d.playButton.textContent=controller.running?'暫停':'繼續';const flightState=controller.ignitionHold>0&&f.status==='pad'?(controller.running?'點火 · 準備離台':'點火程序已暫停'):phase==='pad'?'待發射 · 點火後開始':phase==='ended'?'試飛已結束':controller.running?'飛行中'+(P.burning(f)?' · 固體燃燒中':!f.controls.lit?' · 主引擎關閉，滑行中':''):'已暫停';d.flightState.textContent=stageLabel+' · '+flightState;d.flightState.title=d.flightState.textContent;d.throttleValue.textContent=fmt(f.controls.throttle*100,0)+'%';d.throttleSlider.value=Math.round(f.controls.throttle*100);d.throttleSlider.style.setProperty('--level',d.throttleSlider.value+'%');if(dialGesture&&(!flightControlAllowed('angle')||dialGesture.target!==controlTarget()))cancelDial();paintDial(dialGesture?.angle??currentAngle(),Boolean(dialGesture));d.boosterStatus.textContent=f.boosters?({ready:'固體就緒；首次點火會同時點燃助推器。',burning:'固體燃燒中，可提早全部分離；分離後繼續燃燒。',spent:'固體已燃盡，可全部分離；附著乾重 '+(f.craft.boosters*P.BOOSTER.dry)+' kg。',jettisoned:'全部側助推器已分離。'})[f.boosters.status]:'';const useMoon=f.lunar?.landingMission&&f.moon.height<20000000;
      const restLabel=f.status==='pad'?'待發射':f.status==='landed'?'已着陸':
        f.status==='impact'?(f.lunar?.outcome==='moon-hard-landing'?'硬着陸':'已撞擊'):'';
      const resting=Boolean(restLabel);
      d.orbitReadout.hidden=resting;
      if(!resting)d.orbitReadout.innerHTML=orbitHTML(f.state,useMoon?f.moon:f.orbit,useMoon?'月':'地');
      const o=f.orbit||O.elements(f.state),potential=!f.lunar&&f.status==='flying'&&O.safe(f.state),near=potential&&o.e<=.03+1e-9;
      const readoutOrbit=useMoon?f.moon:o;
      d.periapsisValue.textContent=restLabel||(!readoutOrbit.bound?'—':
        useMoon&&readoutOrbit.hp<0?'月面以下':fmt(readoutOrbit.hp/1000)+' km');
      d.apoapsisValue.textContent=resting?'—':readoutOrbit.bound?fmt(readoutOrbit.ha/1000)+' km':'非束縛';
      d.orbitStatus.textContent=potential?(near?'安全近圓軌道':'安全軌道 · 待圓化')+(f.controls.lit?' · 推進中':''):'尚未建立安全軌道';d.orbitStatus.dataset.state=near?'near':potential?'safe':'pending';
      d.flightHint.textContent=f.status==='impact'?'火箭已撞毀。可以返回工廠，調整設計或發射路線再試。':f.status==='escaped'?'飛船已離開模擬範圍，可以返回工廠重新出發。':f.status==='pad'?(controller.ignitionHold>0?'引擎已點火，火箭準備離台。':'先點火；升空後逐漸轉向，讓水平速度增加。'):near?'已進入接近圓形的軌道！可以關機觀察，或練習分艙返航。':potential?'目前軌道已避開稠密大氣層；可關機觀察，或繼續圓化。':!o.bound?'目前路徑未形成束縛軌道；留意速度，避免離開地球。':o.hp<150000-1?'近地點仍低於 150 km。除了升高，也要增加水平速度。':'留意軌道最高點與最低點，逐步調整水平速度。';}


  }
  renderFlightEvents();renderRecovery();renderScene();renderLunar(currentForecast(s?.flight));directReturnCamera(s?.flight);deck.sync();
}

function renderRecovery(){const f=controller.state?.flight,c=f?.capsule,detached=c?.detached,body=RocketRecovery.selected(f),editable=controller.editable;
  d.recoveryControls.hidden=!editable||!f||(!detached&&!RocketRecovery.canSeparate(f));
  d.chuteArm.hidden=false;d.chuteArm.disabled=!detached||f.controlled!=='main'||Boolean(c?.chute.armed)||RocketRecovery.terminal(f||{});d.chuteArm.title=!detached?'分離太空艙後可令降落傘待命':f.controlled==='upper'?'切換至太空艙以操控降落傘':'待命後，下降至合適高度、速度及姿態才會展開';d.chuteArm.textContent=c?.chute.armed?'降落傘已待命':'降落傘待命';d.autoDispose.hidden=!detached||f.controlled!=='upper';const manual=f?.upperStage?.auto.mode==='manual';d.autoDispose.disabled=!manual||Boolean(f?.upperStage&&RocketRecovery.terminal(f.upperStage));d.autoDispose.textContent=manual?'恢復自動離軌':'自動離軌已啟用';
  for(const button of document.querySelectorAll('[data-throttle],[data-pitch]'))button.disabled=!flightControlAllowed(button.hasAttribute('data-pitch')?'angle':'throttle');d.throttleSlider.disabled=!flightControlAllowed('throttle');const dialDisabled=!flightControlAllowed('angle');d.pitchDial.setAttribute('aria-disabled',String(dialDisabled));d.pitchDial.tabIndex=dialDisabled?-1:0;if(dialDisabled)cancelDial();
  const modes={waiting:'等待安全距離',turning:'逆行轉向',burning:'離軌燃燒',coasting:'已進入再入軌道','no-fuel':'燃料不足，離軌未完成',manual:'手動操控',done:'已結束'};
  d.recoveryStatus.textContent=detached?'太空艙：'+({landed:'安全着陸',impact:'硬着陸／撞毀',destroyed:'隔熱防護耗盡',escaped:'離開範圍'}[f.status]||'飛行中')+' · 隔熱盾 '+fmt((1-c.heat)*100,0)+'% · '+remainingStageName(f)+'：'+(modes[f.upperStage?.auto.mode]||'已分離')+(c.touchdown?' · 接地總速率 '+fmt(Math.hypot(c.touchdown.normal,c.touchdown.tangent),2)+' m/s':''):c?'內置返航引擎、隔熱盾及兩階段降落傘；關機後可分艙。':'舊試飛沿用原設定，重新試飛使用新版太空艙。';
  d.reentryHint.hidden=!detached||f.controlled!=='main';
  if(detached){const e=RocketRecovery.reentry(f,M.atmosphere),o=O.elements(f.state);d.reentryHint.textContent=RocketRecovery.terminal(f)?'熱防護餘量 '+fmt((1-c.heat)*100,0)+'%（非溫度）':c.chute.phase!=='stowed'?'降落傘減速中，氣流與傘繩穩定艙身；返航引擎已鎖定。':c.chute.armed&&o.radial>=0?'上升中，降落傘已待命；下降至安全高度及速度才會展開。':'隔熱盾迎風偏角 '+(o.speed>1?fmt(e.shieldAngle,0)+'°':'—')+' · 路徑角 γ '+fmt(e.pathAngle,1)+'°（負值下降）\n'+(o.speed>1?'用角度掣調至約 '+fmt(e.targetAngle,0)+'°，令艙底迎風；減速燃燒後關機。':'用角度掣調整艙身朝向。')+(e.flux>.001&&!e.protected?' 隔熱盾偏離來流，熱防護消耗較快。':'')+' 再入期間隨速度方向微調，路徑斜度由軌道決定。';}
  renderCommandZones(f,body);
}

function separationAction(f){
  const flying=f.status==='flying',base=flying?'可分離，餘油不限':f.status==='pad'?(f.controls.lit||P.burning(f)?'離台後可分離':'先點火升空'):'試飛已結束';
  if(P.attached(f))return {type:'jettison',label:'分離助推器',enabled:flying&&['burning','spent'].includes(f.boosters.status),reason:flying?'全部助推器一齊分離':base};
  if(f.craft.stages.length===2&&!f.separated)return {type:'separate',label:'分離下級',enabled:flying,reason:base};
  if(P.feeding(f))return {type:'service-release',label:'分離服務艙',enabled:flying&&P.canRelease(f)&&f.controlled==='main',reason:f.controls.lit?'請先關機':f.carrierClose?'與上級太近，請先飛離':!P.canRelease(f)?'等候姿態及距離穩定':'拋下服務艙及餘油'};
  if(f.capsule&&!f.capsule.detached)return {type:'capsule-separate',label:f.service?'分離'+remainingStageName(f):'分離太空艙',enabled:RocketRecovery.canSeparate(f),reason:!flying?base:RocketRecovery.canSeparate(f)?'可分離，毋須入軌':'先關閉引擎'};
  return {type:null,label:'分離完成',enabled:false,reason:f.capsule?'已完成所有分離':'已完成所有分離'};
}
const remainingStageName=mission=>mission?.craft.stages.length===1?'主級':'二級';
function renderCommandZones(f,body){if(!f)return;const phase=EDIT_PHASE(),dead=RocketRecovery.terminal(body),detached=f.capsule?.detached,fuel=body.capsule?.detached?P.podFuel(body):body.fuel[body.active],mainName=P.feeding(f)?'服務艙':detached?(f.lunar?.landingMission?'登月艙':'太空艙'):f.craft.stages.length===1?'主級':f.active?'二級':'一級';
  d.bodyControl.hidden=false;const selected=f.controlled||'main',bodyLabel=selected==='lower'?'一級':selected==='upper'?remainingStageName(f):mainName;d.bodySelect.value=selected;d.bodySelectLabel.textContent=bodyLabel;d.bodySelect.setAttribute('aria-label','操控：'+bodyLabel);d.bodySelect.disabled=!f.upperStage&&!f.lowerStage||renderLost;for(const option of d.bodyMenu.querySelectorAll('[data-control-body]')){const lower=option.dataset.controlBody==='lower',upper=option.dataset.controlBody==='upper',name=lower?'一級':upper?remainingStageName(f):mainName;if(option.textContent!==name)option.textContent=name;option.hidden=lower?(!f.lowerStage||stageEnded(f.lowerStage)):upper&&!f.upperStage;option.setAttribute('aria-pressed',String(option.dataset.controlBody===selected));}if(d.bodySelect.disabled)closeBodyMenu();
  d.recoveryControls.hidden=!controller.editable||!detached;
  d.igniteButton.hidden=d.separateButton.hidden=false;
  const bodyName=bodyLabel;d.igniteButton.textContent=body.controls.lit?'關機':'點火';d.igniteButton.setAttribute('aria-label',bodyName+d.igniteButton.textContent);
  const capsule=body.capsule?.detached?body.capsule:null;
  d.igniteButton.disabled=dead||!P.clear(body)||(!body.controls.lit&&(fuel<=0||Boolean(capsule&&capsule.chute.phase!=='stowed')))||renderLost;
  const text=dead?'引擎已停止':fuel<=0&&P.feeding(body)?'服務艙已空，分離後可用備用燃料':fuel<=0?(capsule?'返航引擎燃料已用盡'+(capsule.chute.phase==='stowed'?' · RCS 仍可轉向':''):'燃料已用盡'):
    body.controls.lit&&body.controls.throttle===0?(P.burning(body)?'主引擎油門 0%，固體繼續燃燒':'油門 0%，增加油門才有推力'):
    body.controls.lit?'引擎已點火 · 油門 '+fmt(body.controls.throttle*100,0)+'%':P.burning(body)?'主引擎已關閉，固體繼續燃燒':'引擎已關閉';
  if(d.engineStatus.textContent!==text)d.engineStatus.textContent=text;
  const action=separationAction(f),pending=controller.state.flight?.pendingSeparation;
  d.separateButton.textContent=pending?'準備分離':action.label;
  d.separateButton.disabled=Boolean(pending)||!action.enabled||phase==='ended'||renderLost;
  d.separateButton.setAttribute('aria-describedby','separationReason');
  d.separationReason.textContent=d.separateButton.title=pending?'即將分離 · 1×':action.reason;
  d.playButton.hidden=false;d.playButton.disabled=phase==='pad'||phase==='ended'||renderLost;
}

function recoveryHUD(){const f=selectedFlight();if(!f?.capsule?.detached)return;if(f.status==='landed'){d.orbitStatus.textContent='返航完成';}const c=f.capsule.chute;d.flightHint.textContent=f.status==='landed'?'安全着陸！可以回到工廠，換個設計再出發。':f.status==='destroyed'?'隔熱防護耗盡，太空艙再入解體。下次嘗試讓隔熱盾迎向來流。':f.status==='impact'?'硬着陸／撞毀。':c.phase!=='stowed'?({'drogue-opening':'小減速傘展開中',drogue:'小減速傘已開，等待主傘條件','main-opening':'主降落傘展開中',main:'主降落傘已開，正在下降'})[c.phase]:c.armed?'降落傘已待命。下降至離地 8 km 內、速度 ≤250 m/s，關閉推力，盾偏 ≤60°、轉速 ≤8°/s 且動壓合適才會開小傘。':RocketSurface.clearance(f.state,f.t)<1000?'低空分艙後請及時點火；分離只提供輕微彈出速度，仍受重力影響。':'返航：逆行減速，把近地點降至50–70 km後關機，並按降落傘待命。';}
d.chuteArm.addEventListener('click',()=>command({type:'chute-arm'}));d.autoDispose.addEventListener('click',()=>command({type:'auto-dispose'}));

// Build both displays from the mission. The selected model may be a
// camera-only copy with no knowledge of the other tanks.
const serviceRow=d.capsuleFuelStage.cloneNode(true);
serviceRow.id='serviceFuelStage';serviceRow.hidden=true;
d.capsuleFuelStage.before(serviceRow);
function renderFuel(f){
  const m=controller.state.flight,stages=m.craft.stages,two=stages.length===2;
  const landing=m.lunar?.landingMission,capacity=landing?RocketLunar.landingCapacity(m):null;
  const pod=m.capsule?.detached,upper=m.upperStage;
  const lower=m.lunar?m.lunar.drops?.find(p=>p.kind==='lower'):m.lowerStage;
  const first=m.separated?lower:two?m:pod?upper:m;
  const second=two?(pod?upper:m):null;
  const focus=watching?.id==='service'||P.feeding(f)?'service':f.capsule?.detached?'pod':watching?.id==='lower'||m.controlled==='lower'?'first':two&&m.separated?'second':'first';
  const control=m.controlled==='lower'?'first':m.controlled==='upper'?(two?'second':'first'):P.feeding(m)?'service':pod?'pod':two&&m.separated?'second':'first';
  const tanks={};
  function tank(key,row,name,body,fuel,max,count=1){
    row.hidden=!body;
    if(!body)return;
    const ended=stageEnded(body);
    const fraction=Math.min(1,Math.max(0,fuel/max));
    const percent=fraction*100;
    const level=percent<=5?'critical':percent<=20?'low':'normal';
    const amount=key==='service'?fmt(fuel,fuel<100?1:0)+' kg':key==='pod'?fmt(fuel,1)+' kg':percent>0&&percent<.5?'<1%':fmt(percent,0)+'%';
    const state=ended?({impact:'已撞地',destroyed:'已解體',escaped:'已飛離'})[body.status]:
      key==='service'&&!m.service?'已分離':key==='service'&&P.feeding(m)?'供油':key===focus?'目前鏡頭':key===control?'操控中':key==='boost'?(P.burning(m)?'燃燒中':fuel>0?'待點火':'已燃盡'):
      body!==m?'已分離':'備用';
    const title=name+(count>1?' ×'+count:'');
    const track=row.querySelector('.fuel-track > span');
    const set=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
    set(row.firstElementChild,title);
    set(row.querySelector('b'),ended?state:amount);
    set(row.querySelector('.fuel-mass'),ended?'':fmt(fuel*count,1)+' / '+fmt(max*count,1)+' kg');
    set(row.querySelector('.fuel-use'),ended?'':state);
    row.dataset.active=String(key===focus);
    row.dataset.level=level;
    const width=ended?'0%':Math.round(percent*100)/100+'%';
    if(track.style.width!==width)track.style.width=width;
    if(!ended||key===focus)tanks[key]={name,amount,width,level};
  }
  tank('first',d.fuelStage0,two?'一級':'主級',first,
    m.separated&&m.lunar?lower?.fuel:first?.fuel[0],capacity?.lower??P.capacity(stages[0]));
  tank('boost',d.boosterFuelStage,'助推器',P.attached(m)&&m.boosters,
    m.boosters?.fuel,capacity?.booster??P.BOOSTER.fuel,m.craft.boosters);
  tank('second',d.fuelStage1,'二級',second,second?.fuel[pod?0:1],two?(capacity?.upper??P.capacity(stages[1])):0);
  tank('pod',d.capsuleFuelStage,landing?'登月艙':'太空艙',m.capsule&&P.hasCapsule(m.craft)&&m,
    m.capsule?.fuel,landing?RocketLunar.LANDER.fuel:30);
  const sm=m.service||m.releasedService;
  tank('service',serviceRow,'服務艙',sm&&m.service?m:sm,sm?.fuel,P.serviceSpec(sm?.key)?.fuel);
  const primary=tanks[focus];
  const companion=focus==='service'?tanks.pod:tanks.boost??(focus!==control?tanks[control]:null)??
    (focus==='first'?tanks.second:null)??(focus==='pod'?tanks.second??tanks.first:tanks.pod);
  if(primary)deck.fuel(primary,companion);
}
// Guided lunar flights keep their mission controller while tracking discarded hardware.
let watching=null;
function stageChoices(f){
  if(!f)return [];
  const lower=f.lunar?f.lunar.drops?.find(p=>p.kind==='lower'):f.lowerStage;
  const choices=[];
  if(lower)choices.push({id:'lower',name:'一級',body:lower});
  if(f.upperStage)choices.push({id:'upper',name:remainingStageName(f),body:f.upperStage});
  if(f.releasedService)choices.push({id:'service',name:'服務艙',body:f.releasedService});
  const name=P.feeding(f)?'服務艙':f.capsule?.detached?(f.lunar?.landingMission?'登月艙':'太空艙'):'二級';
  choices.push({id:'main',name,body:f});
  return choices;
}
function stageEnded(body){
  return ['destroyed','impact','escaped'].includes(body.status);
}
function watchStage(id){
  const mission=controller.state.flight;
  const choice=stageChoices(mission).find(item=>item.id===id);
  if(!choice||stageEnded(choice.body)&&choice.body!==selectedFlight())return;
  interaction?.cancel();cancelDial();closeBodyMenu();closeWarpMenu();
  releaseReturnCamera();
  watching=null;
  if(!mission.lunar&&id!=='service'&&choice.body!==selectedFlight()){
    lastPaths=-Infinity;
    command({type:'select-body',value:id});
  }else if(choice.body!==selectedFlight()){
    const lower=id==='lower';
    // The spent stage no longer carries a capsule, boosters, or the next stage.
    const craft={payload:0,capsule:false,separator:false,stages:[mission.craft.stages[0]]};
    const sample=lower||id==='service'?M.flight(craft):{};
    if(lower||id==='service'){sample.status='flying';sample.capsule=null;}
    const join=lower?RocketRecovery.stageHeight(sample)+.65:0;
    const frame=mission.lunar?{epoch:mission.lunar.epoch,landingMission:mission.lunar.landingMission,mapAxes:mission.lunar.mapAxes}:null;
    watching={id,name:choice.name,sample,update(f){
      const body=id==='service'?f.releasedService:lower?f.lunar.drops.find(p=>p.kind==='lower'):id==='upper'?f.upperStage:f;
      if(!body||stageEnded(body)||body===RocketRecovery.selected(f))return false;
      if(sample.t===f.t&&this.lastBody===body)return true;
      this.lastBody=body;
      if(lower){
        sample.fuel[0]=body.fuel;
      }else if(id==='service'){
        Object.assign(sample,body,{fuel:[body.fuel],serviceOnly:true,craft:{...craft,service:body.key},service:body});
      }else Object.assign(sample,body);
      if(f.lunar&&id!=='main'){
        Object.assign(sample,RocketLunar.stageSample(f,body,controller.lunarTable));
        sample.lunar=frame;
      }
      if(lower){
        // The separation state is at the coupling. The model origin is at
        // the first-stage nozzle, so offset the camera copy only.
        const axis=sample.axisSurface||[Math.cos(sample.attitude),Math.sin(sample.attitude),0];
        sample.state=sample.state.slice();
        for(let i=0;i<3;i++)sample.state[i]-=join*axis[i];
      }
      return true;
    }};
  }
  lastPaths=-Infinity;
  setView('follow',true);
  render();
}
d.stageViews.addEventListener('click',event=>{
  const button=event.target.closest('[data-watch]');
  if(button&&!button.disabled)watchStage(button.dataset.watch);
});
function syncStageViews(f){
  const choices=stageChoices(f);
  const show=choices.length>1&&choices.some(item=>item.body!==selectedFlight()&&!stageEnded(item.body))&&controller.state.phase!=='ended'&&!renderLost;
  d.stageViews.hidden=!show;
  if(!show)return;
  for(const button of d.stageViews.querySelectorAll('[data-watch]')){
    const item=choices.find(row=>row.id===button.dataset.watch);
    button.hidden=!item;
    if(!item)continue;
    const controlled=item.body===selectedFlight(),active=watching?watching.id===item.id:controlled;
    const ended=stageEnded(item.body);
    const state=item.id==='service'&&!ended?'只看':ended?({destroyed:'解體',impact:'撞地',escaped:'飛離'})[item.body.status]:controlled?'操控':'';
    const label=item.name+(state?' · '+state:'');
    if(button.textContent!==label)button.textContent=label;
    button.disabled=ended&&!controlled;
    button.setAttribute('aria-pressed',String(active&&view==='follow'));
    button.setAttribute('aria-label',(f.lunar||item.id==='service'?'跟隨':'操控')+label);
  }
}
function displayMission(){return Boolean(controller.state?.flight?.upperStage);}
function renderScene(){
  if(controller.probe)return;
  const s=controller.state;
  if(watching&&(s.phase==='ended'||!s.flight||!watching.update(s.flight))){
    if(s.flight&&s.phase!=='ended')toast(watching.name+'已結束飛行，鏡頭已返回操控對象。');
    watching=null;lastPaths=-Infinity;
    if(scene)scene.followFrame=null;
  }
  const f=watching?.sample||selectedFlight(),workshop=controller.editable&&EDIT_PHASE()==='workshop';
  const space=['orbit','plane'].includes(view);
  const other=watching?(watching.id==='main'?s.flight.upperStage:s.flight):
    f&&f===s.flight?.lowerStage?s.flight:displayMission()?(f===s.flight?s.flight.upperStage:s.flight):null;
  d.stage.classList.toggle('is-flight',Boolean(f));d.stage.classList.toggle('is-space',space||Boolean(f&&(f.orbit||O.elements(f.state)).height>70000));d.flightReadouts.hidden=d.telemetry.hidden=!f;d.directionLegend.hidden=!f;d.orbitLegend.hidden=!f||!space||renderLost;d.cameraSurface.hidden=renderLost||!s;d.renderFault.hidden=!renderMessage;d.renderFault.textContent=renderMessage;
  document.querySelectorAll('[data-camera-view]').forEach(b=>{const key=b.dataset.cameraView;b.hidden=key==='factory'&&!workshop;b.disabled=renderLost||(key==='factory'?!workshop:key==='follow'?!f:!scene?.flightReady);b.setAttribute('aria-pressed',String(view===key));});d.scaleNote.textContent=space?'飛船圖示非同比例':workshop?'3D 裝配間':'跟隨鏡頭 · 同比例近景';
  if(f?.lunar&&!loadingMap)prepareSolar();
  renderCameraLock(f);deck?.updateViews();
  d.skyReadout.hidden=!f||!skyData&&!f.lunar;
  if(!d.skyReadout.hidden){const value=new Date(f.lunar?RocketLunar.flightUtc(f):skyStart+s.flight.t*1000).toISOString().slice(0,19).replace('T',' ')+' UTC';if(d.skyUtc.textContent!==value)d.skyUtc.textContent=value;}
  if(f){
    const moon=f.lunar?.landingMission&&f.moon.height<20000000?f.moon:null;
    const orbit=moon??f.orbit??O.elements(f.state),surface=moon?.surface,air=f.lunar?.air;
    const landed=f.status==='landed'||Boolean(f.lunar?.touchdown);
    const agl=landed?0:Math.max(0,moon?(surface?.height??moon.height):RocketSurface.clearance(f.state,f.t));
    d.heightLabel.textContent=moon?'離月面高度':'離地高度';
    d.heightValue.textContent=fmt(agl<1000?agl:agl/1000,agl>=10000000?0:1);
    d.heightUnit.textContent=agl<1000?'m':'km';
    d.surfaceAltitude.textContent=!moon&&agl<10000?'海拔 '+fmt(Math.abs(orbit.height)<.05?0:orbit.height)+' m':'';
    const radial=surface?.vertical??air?.radial??orbit.radial;
    const horizontal=surface?.horizontal??(air?Math.sqrt(Math.max(0,air.speed**2-radial**2)):orbit.tangential);
    const speed=surface?Math.hypot(radial,horizontal):air?.speed??orbit.speed;
    for(const [id,value] of [['totalSpeed',speed],['verticalSpeed',Math.abs(radial)<.05?0:radial],['speed',Math.abs(horizontal)]]){
      const shown=landed&&!f.lunar?.touchdown?0:value,km=Math.abs(shown)>=1000;
      d[id+'Value'].textContent=fmt(km?shown/1000:shown,km?2:1);
      d[id+'Unit'].textContent=km?'km/s':'m/s';
    }
    renderFuel(f);
    if(watching){
      const local=moon||orbit;
      d.periapsisLabel.textContent=moon?'近月點':'近地點';
      d.apoapsisLabel.textContent=moon?'遠月點':'遠地點';
      d.periapsisValue.textContent=local.bound?fmt(local.hp/1000)+' km':'—';
      d.apoapsisValue.textContent=local.bound?fmt(local.ha/1000)+' km':'非束縛';
    }
  }
  const moonTrail=f?.lunar?.moonTrail?.points,localMoon=Boolean(moonTrail?.length);
  const lunarTrail=localMoon?moonTrail:f?.lunar?.trail;
  const flushTrail=lunarTrail&&!controller.running&&lunarTrail.length!==lastLunarTrailSize;
  const forecast=watching?null:currentForecast(f);
  if(scene){
    if(!solar.active){
    const redrawTrack=flushTrail||Boolean(scene.actualLocalMoon)!==localMoon||performance.now()-lastPaths>900;
    if(!watching&&!redrawTrack&&forecast?.localMoon&&scene.forecast!==forecast){
      scene.setPrediction(RocketLunar.trajectory(f,forecast.points),forecast);
    }else if(!watching&&(redrawTrack||scene.forecast!==forecast)){
      let prediction=[];
      if(f&&!f.lunar){
        if(O.elements(f.state).height>=120000)prediction=O.path(f.state);
        if(!prediction.length)prediction=coastPath(f);
      }else if(forecast&&scene.forecast!==forecast)prediction=RocketLunar.trajectory(f,forecast.points);
      scene.setPaths(f?.lunar?RocketLunar.trajectory(f,lunarTrail):trail,prediction,
        !f?.lunar&&other?.status==='flying'?O.path(other.state):[],f?.lunar,forecast,localMoon);
      lastPaths=performance.now();lastLunarTrailSize=lunarTrail?.length??0;
    }
    }
    syncStageViews(s.flight);
    const orbitHeader=space&&!d.stageViews.hidden?d.stageViews.offsetTop+d.stageViews.offsetHeight:0;
    scene.autoFrame=autoView;
    scene.setData({craft:workshop?s.craft:f?.craft||s?.craft||P.emptyCraft(s?.variant||0),flight:f,other,watching,workshop,orbitHeader,mission:s?.flight,skyStart,skyData,running:controller.running,live:controller.editable});positionTargets(workshop);
  }
  d.otherOrbitLegend.hidden=!space||!displayMission()||Boolean(f?.lunar);
  const legend=d.orbitLegend.querySelector(".predicted").parentElement;
  legend.hidden=Boolean(f?.lunar&&!forecast);
  legend.classList.toggle('contact',!!forecast?.events?.contact);
  const meaning=forecast?.events?.contact?'關機將接地':forecast?.localMoon?'即時關機預測':'關機後路徑';
  if(legend.lastChild.textContent!==meaning)legend.lastChild.textContent=meaning;
  d.otherOrbitLegend.lastChild.textContent=f?.capsule?.detached?remainingStageName(s.flight)+'軌道':'太空艙軌道';
  syncSound();
  if(watching)return;
  // Resizes and camera gestures redraw the scene without rerendering the mission panel.
  // Keep the Earth-only parachute, heat and separation text out of lunar missions.
  if(f?.lunar)return;
  recoveryHUD();
  const heat=f?.capsule?.detached&&!f.lunar?RocketRecovery.reentry(f,M.atmosphere):null;d.reentryGauge.hidden=!heat||f.capsule.chute.phase!=='stowed'||!['flying','destroyed'].includes(f.status)||heat.flux<.0001;if(!d.reentryGauge.hidden){d.reentryGauge.classList.toggle('warning',!heat.protected);d.heatReadout.textContent='盾偏 '+fmt(heat.shieldAngle,0)+'° · 防護 '+fmt((1-f.capsule.heat)*100,0)+'%';d.heatTarget.textContent=f.status==='destroyed'?'熱防護耗盡 · 再入解體':'目標 β '+fmt(Math.round(heat.targetAngle)%360,0)+'°';}
  if(heat&&f.service&&!d.reentryGauge.hidden){
    d.heatReadout.textContent='服務艙防護 '+fmt(100*(1-f.service.heat),0)+'%';
    d.heatTarget.textContent='先分離服務艙，再準備開傘';
  }
  if(heat&&f.capsule.chute.armed){
    const wait=RocketRecovery.chuteWait(f,M.atmosphere(O.elements(f.state).height));
    if(wait&&wait!=='ready'){
      const small=f.capsule.chute.phase==='stowed';
      d.reentryGauge.hidden=false;
      d.heatReadout.textContent=({attitude:small?'暫緩開傘，盾偏 '+fmt(heat.shieldAngle,0)+'°':'小傘穩定艙身中',
        spin:'暫緩開傘，轉速過高',engine:'暫緩開傘，請關機',slack:'等待氣流拉緊傘繩'})[wait];
      d.heatTarget.textContent=wait==='attitude'?(small?'轉向 '+Math.round(heat.targetAngle)%360+'°':'盾偏 ≤30° 開主傘'):
        wait==='spin'?'降至 8°/s 以下':'降落傘待命';
      d.chuteArm.textContent=small?'暫緩開傘':'等待主傘';
    }else if(f.capsule.chute.phase!=='stowed'){
      d.chuteArm.textContent=f.capsule.chute.phase.startsWith('main')?'主傘減速':'小傘減速';
    }
  }
  if(displayMission()&&f===s.flight.upperStage){const u=f,o=O.elements(u.state),auto=u.auto.mode!=='manual';d.flightHint.textContent=RocketRecovery.terminal(u)?remainingStageName(s.flight)+'已結束：'+(u.status==='destroyed'?'再入解體':u.status==='impact'?'已觸地':'離開範圍'):auto?remainingStageName(s.flight)+'自動離軌：'+({waiting:'等待10秒及50m安全距離',turning:'調整減速朝向',burning:'減速中',coasting:'已進入再入軌道','no-fuel':'燃料耗盡，無法繼續減速'})[u.auto.mode]+'。近地點 '+(o.bound?fmt(o.hp/1000)+' km':'—')+'；目標≤60 km。':remainingStageName(s.flight)+'由你手動操控，可按恢復自動離軌。';}

  const drop=scene?.separation;d.separationReadout.hidden=!drop;
  if(drop&&f){const lower=O.elements(drop.coast.state),upper=O.elements(f.state),gap=Math.hypot(drop.coast.state[0]-f.state[0],drop.coast.state[1]-f.state[1]),distance=gap<1000?fmt(gap)+' m':fmt(gap/1000)+' km';d.separationReadout.textContent=`上級 ${fmt(upper.speed)} m/s · 下級 ${fmt(lower.speed)} m/s\n兩級相距 ${distance} · 下級${lower.radial>=0?'上升':'下降'}\n${M.thrust(f)>0?'上級推進中':'上級未點火：兩級繼續滑行'}；${space?'全景圖示非同比例':'近景模型與距離採相同比例'}。`;}
  if(displayMission()){
    const capsule=s.flight,u=capsule.upperStage,top=RocketRecovery.stageHeight(u),dx=capsule.state[0]-u.state[0]-top*Math.cos(u.attitude),dy=capsule.state[1]-u.state[1]-top*Math.sin(u.attitude),gap=Math.hypot(dx,dy),touching=gap<.02,thrust=RocketRecovery.thrust(capsule);
    d.separationReadout.hidden=false;d.separationReadout.textContent='太空艙已分離 · 接點相距 '+(gap<1000?fmt(gap)+' m':fmt(gap/1000)+' km')+' · '+(!controller.running?'已暫停；按繼續觀看':thrust>0?'太空艙推進中':capsule.controls.lit?'油門 0%，未產生推力':'兩件各自滑行')+(touching&&M.atmosphere(O.elements(capsule.state).height)>0?'\n低空高速的空氣阻力令兩件再次接觸。':'');
  }

}
function syncSound(){
  const f=RocketRecovery.selected(controller.state?.flight),live=!controller.probe&&controller.editable&&!renderLost&&!document.hidden;
  const pieces=f&&scene?.boosterDrop?.pieces.map((p,i)=>{const distance=Math.hypot(...p.coast.state.slice(0,3).map((v,j)=>v-f.state[j]));let pan=0;if(sound.enabled&&live&&controller.running){const x=scene.project(p.body.position).x,center=scene.project(scene.rocket.position).x;pan=Math.max(-.95,Math.min(.95,(x-center)/Math.max(1,d.stage.clientWidth*.3)));}return {id:p.coast.start+':'+i,coast:p.coast,distance,pan};})||[];
  sound.update({flight:f,live,running:controller.running,workshop:controller.state?.phase==='workshop',pieces});
  const status=!sound.enabled||sound.volume===0?'聲音已靜音':!sound.musicEnabled?'太空音樂已關閉':!live||!controller.running?'音樂已暫停':!sound.musicMood?'升至 100 km 後漸入音樂':sound.musicMood==='orbit'?'正在播放：深空軌道':'正在播放：太空漂浮';
  if(d.musicStatus.textContent!==status)d.musicStatus.textContent=status;
}
function soundUI(){const on=sound.enabled&&sound.volume>0,label=on?'音效已開啟，音量 '+Math.round(sound.volume*100)+'%；音量設定':'開啟音效與音量設定';d.soundButton.dataset.enabled=String(on);d.soundButton.setAttribute('aria-label',label);d.soundButton.title=label;d.soundMute.textContent=sound.enabled?'靜音':'開啟音效';d.soundNotice.hidden=!sound.failed;d.soundVolumeValue.textContent=Math.round(sound.volume*100)+'%';d.spaceMusic.textContent='太空音樂：'+(sound.musicEnabled?'開':'關');d.spaceMusic.setAttribute('aria-pressed',String(sound.musicEnabled));}
function closeSound(focus=false){d.soundMenu.hidden=true;d.soundButton.setAttribute('aria-expanded','false');if(focus)d.soundButton.focus({preventScroll:true});}
function openSound(){d.soundMenu.hidden=false;d.soundButton.setAttribute('aria-expanded','true');const r=d.soundButton.getBoundingClientRect(),menu=d.soundMenu.getBoundingClientRect();d.soundMenu.style.left=Math.max(8,Math.min(innerWidth-menu.width-8,r.right-menu.width))+'px';d.soundMenu.style.top=Math.min(innerHeight-menu.height-8,r.bottom+4)+'px';}
d.soundButton.addEventListener('click',async()=>{if(!d.soundMenu.hidden){closeSound();return;}if(!sound.enabled)await sound.enable();soundUI();syncSound();openSound();});
d.soundMute.addEventListener('click',async()=>{if(sound.enabled)sound.disable();else await sound.enable();soundUI();syncSound();});
d.spaceMusic.addEventListener('click',()=>{sound.setMusicEnabled(!sound.musicEnabled);soundUI();});
d.soundVolume.addEventListener('input',()=>{sound.setVolume(Number(d.soundVolume.value)/100);soundUI();});
for(const event of ['pointerdown','keydown'])document.addEventListener(event,e=>{if(e.isTrusted&&sound.enabled)sound.wake();},true);
document.addEventListener('pointerdown',e=>{if(!d.soundControl.contains(e.target))closeSound();});
d.soundControl.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeSound(true);}});
for(const event of ['resize','blur'])window.addEventListener(event,()=>closeSound());
for(const event of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(event,()=>closeSound());
function coastPath(f){const copy=P.clone(f);copy.controls={...copy.controls,lit:false};if(P.burning(copy))return [];const points=[copy.state.slice()];for(let i=0;i<4000&&!['impact','escaped'].includes(copy.status);i++){M.step(copy,O.elements(copy.state).height<120000?.1:2);if(i%10===0)points.push(copy.state.slice());}return points;}
function positionTargets(workshop){
  targetFrame=scene.renderCount;targetUpdates++;
  const part=assemblyDrag?.part,source=assemblyDrag?.source,points=scene.slotPoints(part,source),assembling=workshop&&view==='factory';
  [d.slot0,d.slot1].forEach((b,i)=>{const p=points[i],st=controller.state?.craft?.stages[p?.stage??i],empty=st&&st.engine===null&&!st.small&&!st.medium&&!st.large;b.hidden=!assembling||!p?.visible||renderLost||(!part&&!empty);b.classList.toggle('incompatible',p?.compatible===false);if(!b.hidden){b.style.left=p.x+'px';b.style.top=p.y+'px';b.setAttribute('aria-label',assemblyName(p.stage)+(part?'裝配接點':'空級，選取後可點元件卡裝配'));}});
  const chosen=selectedInstalled,point=chosen&&scene.partPoints().find(p=>p.stage===chosen.stage&&p.part===chosen.part&&p.ordinal===chosen.ordinal);
  d.partTools.hidden=!point?.visible||!assembling||Boolean(assemblyDrag)||renderLost;
  if(!d.partTools.hidden){d.partToolsName.textContent=assemblyName(chosen.stage)+' · '+stageName(chosen.part)+(chosen.part==='boosters'?(controller.state.craft.boosters===4?'（兩對）':'（一對）'):'');d.partTools.style.left=Math.min(d.stage.clientWidth-d.partTools.offsetWidth-40,point.x+40)+'px';d.partTools.style.right='auto';d.partTools.style.top=Math.max(8,Math.min(d.stage.clientHeight-d.partTools.offsetHeight-8,point.y-30))+'px';const engine=chosen.part.startsWith('engine-'),last=P.tanks(controller.state.craft.stages[chosen.stage]).length-1;d.partDown.hidden=d.partUp.hidden=engine||['separator','capsule','boosters'].includes(chosen.part);d.partDown.disabled=chosen.index===0;d.partUp.disabled=chosen.index===last;}
  d.assemblyGuides.toggleAttribute('hidden',!assembling||!part);d.assemblyGuides.setAttribute('viewBox','0 0 '+d.stage.clientWidth+' '+d.stage.clientHeight);const guides=points.map((p,i)=>({...p,selected:i===assemblyDrag?.snap})).filter(p=>p.visible).map(p=>'<line x1="'+p.x+'" y1="'+p.y+'" x2="'+p.bodyX+'" y2="'+p.bodyY+'" class="'+(p.compatible?(p.selected?'selected':''):'blocked')+'"/>'+(p.gap?'<circle cx="'+p.bodyX+'" cy="'+p.bodyY+'" r="5" class="'+(p.selected?'selected':'')+'"/>':'')).join('');if(d.assemblyGuides.innerHTML!==guides)d.assemblyGuides.innerHTML=guides;
  const grip=assembling&&!renderLost?scene.gripRect():null;d.rocketGrip.hidden=!grip;if(grip){for(const key of ['left','top','width','height'])d.rocketGrip.style[key]=grip[key]+'px';}
}

const approach=()=>{setControlsCollapsed(false);setView('follow',true);updateNavigationMarkers()};
let solar={active:false,allowed:()=>false,close(){},diagnostics:()=>({active:false})};
let loadingMap=false;
function prepareSolar(){
  if(loadingMap)return;
  loadingMap=true;
  import('./solar-map.js').then(({installSolar})=>{
    solar=installSolar(d,solarApi);
    deck.updateViews();
  }).catch(()=>toast('日心圖暫時未能載入，其他鏡頭仍可使用。'));
}
const solarApi={
  controller,approach,
  unavailable:()=>renderLost||!scene||!!watching||!!separationCamera,
  cancel(){interaction?.cancel();cancelDial();deck.cancelRepeat();closeCameraLockMenu()},
  cover(value){
    if(scene){
      scene.solarCovered=value;
      if(value)scene.coveredAt=controller.state.flight.t;
      else if(Number.isFinite(scene.coveredAt)){
        scene.impacts.advance(Math.max(0,(controller.state.flight?.t??0)-scene.coveredAt));
        scene.coveredAt=null;
      }
    }
    d.hudHorizontalLabel.dataset.arrow='';
    if(!value)forecastJob=null;
  },
  restore(){lastPaths=-Infinity;renderScene();updateNavigationMarkers()}
};
const deck=installFlightDeck(d,{
  get solar(){return solar},approach,
  controller,forecast:currentForecast,command,controls,flightControlAllowed,selectedFlight,currentAngle,fmt,
  dismissMenus(){closeSound();closeBodyMenu();closeWarpMenu()},
  closeLocks:closeCameraLockMenu,expand:()=>setControlsCollapsed(false),
  view:()=>view,scene:()=>scene,auto:()=>autoView,watching:()=>watching,
  returnControl:()=>watchStage(controller.state.flight.controlled||'main'),
  restore(){
    const f=controller.state.flight;
    if(!f)return;
    autoView=true;separationCamera=null;returnCamera=null;
    const l=f.lunar;
    if(l?.freeReturn&&!l.entry&&!l.manual){
      returnCamera=!f.capsule.detached||RocketLunar.guidanceLocked(f)?'ascent':
        l.returning?'earth':f.moon.height<22000000?'moon':'outbound';
    }
    const map=returnCamera==='outbound'||returnCamera==='earth'||l?.handoff==='ready'||(!l&&O.safe(f.state)&&!f.controls.lit);
    setView(map?'orbit':'follow',true,returnCamera==='moon'?'moon':null);
    directReturnCamera(f);
  },
  practice(type){
    if(!launchAllowed()||!command({type}))return;
    warp=actualWarp=1;
    setView(type==='orbit-practice'?'plane':'follow',true);
    render();
    toast(type==='orbit-practice'?'已入軌，按「繼續」觀察飛行。':'一級燃料已耗盡，可分離後按「繼續」。');
  }
});
function togglePlay(){clearToast();if(controller.running)controller.pause();else if(!renderLost)controller.play();}
function controls(key,value){
  const action={type:'control',key,value};
  if(key==='angle'&&selectedFlight()?.controls.mode==='hold')action.reference='inertial';
  command(action);
}
d.attitudeToggle.onclick=()=>{
  if(!flightControlAllowed('angle'))return;
  cancelDial();
  const f=selectedFlight(),fixed=!inertial(f);
  if(command({type:'control',key:'reference',value:fixed?'inertial':'local'}))
    toast(fixed?'慣性指向 · 相對星空固定':f.lunar?.handoff==='manual'?'對月 · 保持相對月面角度':'對地 · 保持相對地面角度');
};
d.padPreview.addEventListener('click',()=>{
  if(!launchAllowed())return;
  skyStart=Sky.DEFAULT_START;
  if(command({type:'preview-pad'}))setView('follow',true);
});
d.launchButton.addEventListener('click',()=>{if(!launchAllowed())return;const utc=departure();if(skyData&&utc===null){d.skySettings.open=true;(d.skyDate.validity.valid&&d.skyDate.value?d.skyTime:d.skyDate).focus();return;}skyStart=utc??Sky.DEFAULT_START;if(command({type:'launch'})){setView('follow',true);toast('已到發射台。按「點火」，開始試飛。');}});d.returnWorkshop.addEventListener('click',()=>{if(command({type:'workshop'})){setView('factory');render();}});
for(const input of [d.skyDate,d.skyTime])input.addEventListener('input',render);
d.clearCraft.addEventListener('click',()=>{if(command({type:'clear-craft'})){selectedStage=0;selectedPart=null;assemblyHint('已拆除全部元件，可以重新組裝。');render();d.partsGrid.querySelector('[data-part="engine-0"]').focus({preventScroll:true});}});
[d.slot0,d.slot1].forEach((b,i)=>b.addEventListener('click',()=>{selectedInstalled=null;selectStage(i);}));
function chooseInstalled(source){selectedInstalled=source;selectedStage=source.stage;assemblyHint('已選'+assemblyName(source.stage)+'的'+stageName(source.part)+'。');render();}
d.rocketGrip.addEventListener('keydown',e=>{const parts=scene?.partPoints()||[];if(!parts.length)return;const current=selectedInstalled?parts.findIndex(p=>p.stage===selectedInstalled.stage&&p.part===selectedInstalled.part&&p.ordinal===selectedInstalled.ordinal):-1;if(['ArrowUp','ArrowDown','Enter',' '].includes(e.key)){e.preventDefault();const index=current<0?0:e.key==='ArrowUp'?(current+1)%parts.length:e.key==='ArrowDown'?(current+parts.length-1)%parts.length:current;chooseInstalled(parts[index]);}else if(e.key==='Delete'&&selectedInstalled){e.preventDefault();removeInstalled();}});
function removeInstalled(){if(!selectedInstalled)return;const stage=selectedInstalled.stage;transfer(selectedInstalled,null);(d.rocketGrip.hidden?d['slot'+Math.min(stage,controller.state.craft.stages.length-1)]:d.rocketGrip).focus();}
d.partRemove.addEventListener('click',removeInstalled);
[d.partDown,d.partUp].forEach((b,i)=>b.addEventListener('click',()=>{const p=selectedInstalled;if(p&&['small','medium','large'].includes(p.part)){transfer(p,p.stage,p.index+(i?2:-1));d.rocketGrip.focus();}}));
d.stage.addEventListener('click',e=>{if(e.target===d.cameraSurface||e.target===d.sceneHost||e.target===d.sceneHost.firstElementChild){selectedInstalled=null;renderScene();}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){selectedInstalled=null;renderScene();}});
d.igniteButton.addEventListener('click',()=>{
  const f=selectedFlight();
  if(f.controls.lit)command({type:'stop'});
  else if(command({type:'ignite'})){
    controller.play();
    const body=selectedFlight();
    if(body.controls.throttle===0&&!P.burning(body))toast('油門 0%，增加油門才有推力。');
  }
});
d.separateButton.addEventListener('click',()=>{
  if(watching||controller.state.flight?.controlled==='lower')return; // High-warp separation can also be queued directly.
  const flight=controller.state.flight,action=separationAction(flight);
  if(!action.enabled)return;
  if(action.type==='service-release'){
    const live=controller.running;
    controller.pause();
    if(d.releaseDialog.open)return;
    const stamp=flight.t,sm=flight.service;
    d.releaseSummary.textContent='將拋下服務艙及 '+fmt(flight.service.fuel,1)+' kg 燃料。'+(flight.lunar?'登月艙':'太空艙')+'保留 '+fmt(flight.capsule.fuel,1)+' kg。';
    d.releaseDialog.returnValue='';
    d.releaseDialog.addEventListener('close',()=>{
      if(controller.state.flight!==flight||flight.t!==stamp||sm!==flight.service||watching)return;
      if(d.releaseDialog.returnValue==='release'&&P.canRelease(flight)){
        command({type:'service-release'});
      }
      if(live)controller.play();
    },{once:true});
    d.releaseDialog.showModal();
    return;
  }
  if(Math.min(warp,RocketRuntime.warpLimit(flight))>1)controller.queueSeparation(action.type);
  else command({type:action.type});
});
d.playButton.addEventListener('click',togglePlay);
function flightControlAllowed(key){const f=RocketRecovery.selected(controller.state?.flight);return Boolean(!watching&&f&&controller.editable&&EDIT_PHASE()!=='ended'&&!renderLost&&!RocketRecovery.terminal(f)&&
  (!f.lunar||!RocketLunar.guidanceLocked(f)&&!f.lunar.maneuver&&!f.lunar.entry)&&(key!=='angle'||!f.capsule?.detached||f.capsule.chute.phase==='stowed'));}
function inertial(f){return f?.controls.mode==='inertial'||f?.controls.mode==='hold';}
function syncReference(f){
  const fixed=inertial(f),moon=f.lunar?.handoff==='manual';
  const ref=fixed?'inertial':moon?'moon':'earth';
  const name=moon?'對月':'對地';
  const title=fixed?'慣性指向，按一下切換至'+name:name+'指向，按一下切換至慣性';
  if(d.attitudeToggle.title===title)return;
  d.attitudeToggle.dataset.reference=ref;
  d.referenceName.textContent=fixed?'慣性':name;
  d.attitudeToggle.setAttribute('aria-pressed',String(fixed));
  d.attitudeToggle.title=title;
  d.attitudeToggle.setAttribute('aria-label',title);
}
function currentAngle(){
  const f=selectedFlight();
  if(f?.controls.mode==='inertial')return f.lunar?RocketLunar.localPitch(f,f.controls.fixedAxis):
    RocketRecovery.localAngle(f,f.controls.fixedAngle);
  if(f?.lunar&&f.controls.mode==='hold'&&!RocketLunar.guidanceLocked(f))return RocketLunar.localPitch(f);
  if(f?.lunar?.handoff==='manual'&&f.controls.mode!=='tilt')return f.controls.mode==='radial-out'?0:f.lunar.manualPitch;if(f?.lunar&&(RocketLunar.guidanceLocked(f)||f.controls.mode!=='tilt'))return f.pitch;return f?(f.controls.mode==='tilt'&&(!f.capsule?.detached||f.capsule.chute.phase==='stowed')?f.controls.angle:RocketRecovery.localAngle(f)):0;}
// One CSS pixel per degree. Keep ticks on both sides of the 359° / 0° seam.
const wrapPitch=angle=>((Math.round(angle)%360)+360)%360;
for(let angle=-405;angle<=405;angle+=45){
  const mark=document.createElement('span');
  mark.textContent=wrapPitch(angle)+'°';
  mark.style.left=(405+angle)+'px';
  d.pitchTape.append(mark);
}
// Fade whole labels before the edge clips a digit (e.g. 315° to 15°).
let tapeWidth=0;
function positionTape(value){
  const shift=value>180?360-value:-value;
  d.pitchTape.style.transform='translateX('+shift+'px)';
  for(const [i,mark] of Array.from(d.pitchTape.children).entries()){
    const room=tapeWidth/2-Math.abs(i*45-405+shift);
    const opacity=String(Math.max(0,Math.min(1,(room-12)/9)));
    if(mark.style.opacity!==opacity)mark.style.opacity=opacity;
  }
}
new ResizeObserver(([entry])=>{
  tapeWidth=entry.contentRect.width;
  positionTape(Number(d.pitchDial.getAttribute('aria-valuenow')));
}).observe(d.pitchDial);
function paintDial(angle,preview=false){
  const value=wrapPitch(angle);
  if(d.pitchDial.dataset.preview===String(preview)&&d.pitchDial.getAttribute('aria-valuenow')===String(value))return;
  d.pitchValue.textContent=d.pitchPreviewValue.textContent=value+'°';
  d.pitchPreview.hidden=!preview;
  positionTape(value);
  d.pitchNeedle.setAttribute('transform','rotate('+value+' 18 18)');
  d.pitchDial.setAttribute('aria-valuenow',value);
  d.pitchDial.setAttribute('aria-valuetext',value+'度');
  d.pitchDial.dataset.preview=String(preview);
}
function cancelDial(){if(!dialGesture)return;const id=dialGesture.id;dialGesture=null;if(d.pitchDial.hasPointerCapture(id))d.pitchDial.releasePointerCapture(id);paintDial(currentAngle());}
function dialPoint(e){
  const delta=e.clientX-dialGesture.start;
  if(!dialGesture.moved&&Math.abs(delta)<3)return dialGesture.initial;
  dialGesture.moved=true;
  return wrapPitch(dialGesture.initial+delta);
}
d.pitchDial.addEventListener('pointerdown',e=>{
  if(!flightControlAllowed('angle')||e.isPrimary===false||e.button!==0)return;
  e.preventDefault();
  const angle=wrapPitch(currentAngle());
  const rect=d.pitchDial.getBoundingClientRect();
  d.pitchPreview.style.left=(rect.left+rect.width/2-d.stage.getBoundingClientRect().left)+'px';
  dialGesture={id:e.pointerId,start:e.clientX,initial:angle,angle,target:controlTarget()};
  d.pitchDial.setPointerCapture(e.pointerId);
  d.pitchDial.focus({preventScroll:true});
  paintDial(angle,true);
});
d.pitchDial.addEventListener('pointermove',e=>{
  if(dialGesture?.id!==e.pointerId)return;
  dialGesture.angle=dialPoint(e);
  paintDial(dialGesture.angle,true);
});
d.pitchDial.addEventListener('pointerup',e=>{
  if(dialGesture?.id!==e.pointerId)return;
  const angle=dialPoint(e);
  const apply=angle!==dialGesture.initial&&flightControlAllowed('angle')&&dialGesture.target===controlTarget();
  cancelDial();
  if(apply)controls('angle',angle);
});
for(const event of ['pointercancel','lostpointercapture'])d.pitchDial.addEventListener(event,e=>{
  if(e.pointerId===dialGesture?.id)cancelDial();
});
document.addEventListener('pointerdown',e=>{if(dialGesture&&e.pointerId!==dialGesture.id)cancelDial();},true);
d.pitchDial.addEventListener('keydown',e=>{if(e.key==='Escape'&&dialGesture){e.preventDefault();cancelDial();return;}if(!flightControlAllowed('angle'))return;const delta={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1,PageUp:10,PageDown:-10}[e.key];if(delta===undefined&&!['Home','End'].includes(e.key))return;e.preventDefault();cancelDial();controls('angle',e.key==='Home'?0:e.key==='End'?359:(Math.round(currentAngle())+delta+360)%360);});
// A 10% drag on the compact range can be shorter than native touch slop.
let sliderPointer=null;
const controlTarget=()=>[controller.state.flight?.controlled,selectedFlight()?.active,selectedFlight()?.capsule?.detached,selectedFlight()?.service?.key,selectedFlight()?.departure?.stops,inertial(selectedFlight())].join("/");
function dragThrottle(e){
  if(!flightControlAllowed('throttle'))return;
  const r=d.throttleSlider.getBoundingClientRect();
  const fraction=Math.max(0,Math.min(1,(e.clientX-r.left-10)/(r.width-20)));
  const value=Math.round(fraction*100)/100;
  if(value!==selectedFlight().controls.throttle)controls('throttle',value);
}
d.throttleSlider.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'||!e.isPrimary||!flightControlAllowed('throttle'))return;
  e.preventDefault();
  d.throttleSlider.setPointerCapture(e.pointerId);
  const r=d.throttleSlider.getBoundingClientRect();
  const thumb=r.left+10+selectedFlight().controls.throttle*(r.width-20);
  sliderPointer={id:e.pointerId,x:e.clientX,drag:Math.abs(thumb-e.clientX)>10,body:controlTarget()};
  if(sliderPointer.drag)dragThrottle(e);
});
for(const type of ['pointermove','pointerup'])d.throttleSlider.addEventListener(type,e=>{
  if(sliderPointer?.id!==e.pointerId)return;
  if(sliderPointer.body!==controlTarget()){sliderPointer=null;return}
  sliderPointer.drag||=Math.abs(e.clientX-sliderPointer.x)>=3;
  if(sliderPointer.drag)dragThrottle(e);
  if(type==='pointerup')sliderPointer=null;
});
d.throttleSlider.addEventListener('lostpointercapture',()=>{sliderPointer=null});
// The horizontal throttle range and its fine controls share a single 1% scale.
d.throttleSlider.addEventListener('input',()=>{
  if(flightControlAllowed('throttle'))controls('throttle',Number(d.throttleSlider.value)/100);
});
d.throttleSlider.addEventListener('keydown',e=>{if(!flightControlAllowed('throttle'))return;const direction={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1,PageUp:1,PageDown:-1}[e.key];if(direction===undefined&&!['Home','End'].includes(e.key))return;e.preventDefault();const value=Number(d.throttleSlider.value),next=e.key==='Home'?0:e.key==='End'?100:value+direction*(e.key.startsWith('Page')?10:1);controls('throttle',Math.max(0,Math.min(100,next))/100);});
for(const event of ['blur','pagehide'])window.addEventListener(event,cancelDial);d.controlPanel.addEventListener('scroll',cancelDial,{passive:true});document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelDial();});
function closeBodyMenu(focus=false){if(d.bodyMenu.hidden)return;d.bodyMenu.hidden=true;d.bodySelect.setAttribute('aria-expanded','false');if(focus&&!d.bodySelect.disabled&&!d.flightDeck.hidden)d.bodySelect.focus({preventScroll:true});}
function openBodyMenu(keyboard=false){if(d.bodySelect.disabled||d.flightDeck.hidden)return;closeWarpMenu();d.bodyMenu.hidden=false;d.bodySelect.setAttribute('aria-expanded','true');const anchor=d.bodySelect.getBoundingClientRect(),menu=d.bodyMenu.getBoundingClientRect();d.bodyMenu.dataset.anchorTop=String(anchor.top);d.bodyMenu.style.left=Math.max(8,Math.min(anchor.left,innerWidth-menu.width-8))+'px';d.bodyMenu.style.top=Math.max(8,Math.min(anchor.bottom+4,innerHeight-menu.height-8))+'px';if(keyboard)d.bodyMenu.querySelector('[aria-pressed="true"]:not([hidden])')?.focus({preventScroll:true});}
d.bodySelect.addEventListener('click',e=>d.bodyMenu.hidden?openBodyMenu(e.detail===0):closeBodyMenu());
d.bodyMenu.addEventListener('click',e=>{const option=e.target.closest('[data-control-body]');if(!option||option.hidden||!controller.editable)return;const value=option.dataset.controlBody;closeBodyMenu(true);command({type:'select-body',value});});
d.bodyControl.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeBodyMenu(true);}if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if(d.bodyMenu.hidden)openBodyMenu(true);else{const options=[...d.bodyMenu.querySelectorAll('button:not([hidden])')],i=options.indexOf(document.activeElement);options[(i+(e.key==='ArrowDown'?1:-1)+options.length)%options.length]?.focus();}}});
d.bodyControl.addEventListener('focusout',e=>{if(e.relatedTarget&&!d.bodyControl.contains(e.relatedTarget))closeBodyMenu();});
document.addEventListener('pointerdown',e=>{if(!d.bodyControl.contains(e.target))closeBodyMenu();});
for(const event of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(event,()=>closeBodyMenu());
window.addEventListener('resize',()=>closeBodyMenu());window.addEventListener('blur',()=>closeBodyMenu());d.controlPanel.addEventListener('scroll',()=>{if(!d.bodyMenu.hidden&&Math.abs(d.bodySelect.getBoundingClientRect().top-Number(d.bodyMenu.dataset.anchorTop))>1)closeBodyMenu();},{passive:true});
function closeWarpMenu(focus=false){if(d.timeWarpMenu.hidden)return;d.timeWarpMenu.hidden=true;d.timeWarp.setAttribute('aria-expanded','false');if(focus&&!d.timeWarp.disabled&&!d.flightDeck.hidden)d.timeWarp.focus({preventScroll:true});}
function openWarpMenu(keyboard=false){if(d.timeWarp.disabled||d.flightDeck.hidden)return;closeBodyMenu();d.timeWarpMenu.hidden=false;d.timeWarp.setAttribute('aria-expanded','true');
  const anchor=d.timeWarp.getBoundingClientRect();
  d.timeWarpMenu.style.maxHeight=Math.max(44,innerHeight-anchor.bottom-12)+'px';
  const menu=d.timeWarpMenu.getBoundingClientRect();d.timeWarpMenu.style.left=Math.max(8,Math.min(anchor.right-menu.width,innerWidth-menu.width-8))+'px';d.timeWarpMenu.style.top=Math.max(8,Math.min(anchor.bottom+4,innerHeight-menu.height-8))+'px';const active=d.timeWarpMenu.querySelector('[aria-pressed="true"]:not([hidden])');
  d.timeWarpMenu.scrollTop=active?active.offsetTop+active.offsetHeight-menu.height+10:0;
  if(keyboard)active?.focus({preventScroll:true});
}
d.timeWarp.addEventListener('click',e=>d.timeWarpMenu.hidden?openWarpMenu(e.detail===0):closeWarpMenu());
d.timeWarpMenu.addEventListener('click',e=>{const option=e.target.closest('[data-time-warp]');if(!option||option.disabled||d.timeWarp.disabled||!controller.editable)return;const next=Number(option.value);const f=controller.state.flight;
    if(f?.departure&&['start','wait','turn','cruise','approach'].includes(f.departure.stage))f.departure.manualWarp=true;
    if(next!==warp){warp=next;warpSeconds=warpElapsed=0;}closeWarpMenu(true);render();});
d.timeWarpControl.addEventListener('keydown',e=>{if(e.key==='Escape'&&!d.timeWarpMenu.hidden){e.preventDefault();e.stopPropagation();closeWarpMenu(true);}});
// WebKit can clear button focus (relatedTarget=null) before a touch produces its
// click. Hiding the choices here would retarget that click to the panel below.
d.timeWarpControl.addEventListener('focusout',e=>{if(e.relatedTarget&&!d.timeWarpControl.contains(e.relatedTarget))closeWarpMenu();});
document.addEventListener('pointerdown',e=>{if(!d.timeWarpControl.contains(e.target))closeWarpMenu();});
for(const event of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(event,()=>closeWarpMenu());
window.addEventListener('resize',()=>closeWarpMenu());
window.addEventListener('blur',()=>closeWarpMenu());
function closeCameraLockMenu(focus=false){
  if(d.cameraLockMenu.hidden)return;
  d.cameraLockMenu.hidden=true;
  d.cameraFollow.setAttribute('aria-expanded','false');
  if(focus)d.cameraFollow.focus({preventScroll:true});
}
function renderCameraLock(f){
  const ready=view==='follow'&&followLockReady&&Boolean(f)&&!renderLost,target=ready?scene?.cameraLock:null;
  const label=target?cameraLockLabels[target]:'近景';
  if(d.cameraFollowLabel.textContent!==label)d.cameraFollowLabel.textContent=label;
  d.cameraLockCaret.hidden=!ready;
  d.cameraFollow.setAttribute('aria-label',target?'已鎖定'+cameraLockLabels[target]:ready?'鎖定天體':'跟隨火箭');
  if(ready){
    d.cameraFollow.setAttribute('aria-controls','cameraLockMenu');
    d.cameraFollow.setAttribute('aria-expanded',String(!d.cameraLockMenu.hidden));
  }else{
    closeCameraLockMenu();
    d.cameraFollow.removeAttribute('aria-controls');d.cameraFollow.removeAttribute('aria-expanded');
  }
  d.cameraHint.hidden=!target;
  const hint=target?'已鎖定'+cameraLockLabels[target]:'';
  if(d.cameraHint.textContent!==hint)d.cameraHint.textContent=hint;
  for(const button of d.cameraLockMenu.querySelectorAll('[data-camera-lock]')){
    const key=button.dataset.cameraLock;
    button.disabled=(key==='sun'||key==='moon')&&!skyData&&!f?.lunar;
    button.setAttribute('aria-pressed',String(key===(target||'')));
  }
}
d.cameraLockMenu.addEventListener('click',event=>{
  const choice=event.target.closest('[data-camera-lock]');
  if(!choice||choice.disabled||view!=='follow')return;
  releaseReturnCamera();interaction?.resetPan();scene.setCameraLock(choice.dataset.cameraLock||null);
  closeCameraLockMenu(true);renderScene();
});
d.cameraFollowControl.addEventListener('keydown',event=>{if(event.key==='Escape'&&!d.cameraLockMenu.hidden){event.preventDefault();event.stopPropagation();closeCameraLockMenu(true);}});
d.cameraFollowControl.addEventListener('focusout',event=>{if(event.relatedTarget&&!d.cameraFollowControl.contains(event.relatedTarget))closeCameraLockMenu();});
document.addEventListener('pointerdown',event=>{if(!d.cameraFollowControl.contains(event.target))closeCameraLockMenu();});
for(const event of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(event,()=>closeCameraLockMenu());
window.addEventListener('resize',()=>closeCameraLockMenu());window.addEventListener('blur',()=>closeCameraLockMenu());
d.toggleFlightControls.addEventListener('click',()=>{interaction?.cancel();setControlsCollapsed(!d.controlPanel.hidden);});
document.querySelectorAll('[data-camera-view]').forEach(b=>b.addEventListener('click',event=>{
  interaction?.cancel();
  const next=b.dataset.cameraView;
  const wasDiagram=solar.active||!d.missionOverlay.hidden;deck.closeDiagram();
  if(!wasDiagram&&next==='follow'&&view==='follow'&&followLockReady){
    if(!d.cameraLockMenu.hidden){closeCameraLockMenu();return;}
    closeBodyMenu();closeWarpMenu();closeSound();
    d.cameraLockMenu.hidden=false;d.cameraFollow.setAttribute('aria-expanded','true');
    if(event.detail===0)d.cameraLockMenu.querySelector('[aria-pressed="true"]:not(:disabled)')?.focus({preventScroll:true});
    return;
  }
  if(next==='follow')followLockReady=true;
  releaseReturnCamera();setView(next,next==='follow'||next===view&&['orbit','plane'].includes(next));
}));
// Visible iframe/native-control focus changes must not stop flight; visibility owns background pause.
window.addEventListener('blur',()=>interaction?.cancel());document.addEventListener('visibilitychange',()=>{lastFrame=0;if(document.hidden){interaction?.cancel();if(controller.running)controller.pause();closeSound();}syncSound();});window.addEventListener('resize',()=>{interaction?.cancel();renderScene();});
controller.start();view='factory';
fetch(new URL('./assets/sky-ephemeris.json',import.meta.url)).then(response=>{
  if(!response.ok)throw Error('Ephemeris HTTP '+response.status);
  return response.json();
}).then(Sky.validate).then(data=>{
  skyData=data;d.skyDate.disabled=d.skyTime.disabled=false;d.skyAvailability.hidden=true;render();
},()=>{
  d.skyAvailability.textContent='天文資料暫不可用。飛行仍可使用固定光照。';
});
try{const {RocketScene}=await import('./scene.js');scene=new RocketScene(d.sceneHost,fault=>{interaction?.cancel();renderLost=fault!=='restored';controller.probe?.fault(renderLost);renderMessage=renderLost?'3D 圖像暫時中斷，飛行已暫停。恢復後請按繼續。':'';controller.pause();render();});scene.setView(view);}catch(_){renderLost=true;renderMessage='3D 圖像或本地材質未能載入。請重新整理頁面再試。';}
interaction=RocketInteraction.install(d,{allowed:kind=>!renderLost&&Boolean(scene)&&(kind==='camera'?Boolean(controller.state):controller.editable&&(['part','installed'].includes(kind)&&controller.state.phase==='workshop')),select:(part,source,kit)=>{if(part==='service')scene.kitVariant=selectedKit=kit||controller.state.craft.service||'standard';if(scene.hangar.rig.active){scene.hangar.rig.interrupt();}selectedInstalled=null;assemblyWarning();selectedPart=part;if(part==='service')import('./service-art.js').catch(()=>{});assemblyDrag={part,source};if(view!=='factory')setView('factory');assemblyHint('已選'+stageName(part)+'。');render();},label:stageName,pickPart:(x,y,touch)=>solar.active?null:scene?.pickPart(x,y,touch),slots:(part,source)=>scene?.slotPoints(part,source)||[],attach,transfer,selectedInstalled:chooseInstalled,removalHint,missed:source=>{
    const warning=removalHint(source);
    if(warning){assemblyWarning(warning);assemblyHint(warning);return;}
    assemblyHint('無法安裝：請對準相容接點；已有引擎或四箱已滿時須先取出零件。');assemblyWarning('無法安裝：位置不合適或已滿，零件已放回原位。');},
  drag:(part,x,y,snap,source,returning)=>{
    const reason=snap===null?removalHint(source):'';
    if(part==='service'&&!window.RocketServiceArt)return;
    assemblyDrag=part?{part,source,snap}:null;const invalid=part&&snap===null&&!returning&&x>=0&&y>=0&&x<=d.stage.clientWidth&&y<=d.stage.clientHeight;assemblyWarning(invalid?reason||'無法安裝：請對準相容且未滿的接點。':'',true);const target=part&&snap!==null?scene.slotPoints(part,source)[snap]:null,craft=target?M.change(controller.state,source?{type:'transfer',from:source.stage,to:target.stage,part,ordinal:source.ordinal,at:target.at}:partAction(part,target.stage,target.at)).craft:null;scene?.dragPart(part,x,y,snap,source,craft);if(part)assemblyHint(reason||(returning?'可放回元件箱。':snap!==null?'可安裝。':'尚未對準接點。'));positionTargets(controller.state?.phase==='workshop');},rotate:(dx,dy,turn)=>{
  if(solar.active)return solar.pan(dx,dy);
  // Dragging takes over from the automatic fly-by, never from an explicit lock.
  if(autoView&&returnCamera==='moon'&&scene?.cameraLock==='moon'){
    scene.orbitOrientation=scene.camera.quaternion.clone();
    scene.setCameraLock(null);
  }
  if(scene?.rotate(dx,dy,false,turn))releaseReturnCamera();},zoom:value=>{if(solar.active)return solar.zoom(value);if(value===undefined)return scene.zoom;releaseReturnCamera();return scene.setZoom(value)},canTwist:()=>!solar.active&&view==='follow'&&(!scene?.cameraLock||autoView&&returnCamera==='moon'),canPan:()=>solar.active||view==='orbit'||view==='plane',transformOrbit:(factor,from,to)=>{if(solar.active)return solar.transform(factor,from,to);const moved=scene?.transformOrbit(factor,from,to);if(moved)releaseReturnCamera();return moved;},resetCamera:resetView,preview:(x,y,label)=>{const r=d.stage.getBoundingClientRect(),width=parseFloat(getComputedStyle(d.touchPreview).width)||144;if(d.touchPreview.hidden||((parseFloat(d.touchPreview.style.left)||0)<x&&x<(parseFloat(d.touchPreview.style.left)||0)+width))d.touchPreview.style.left=(x>r.width/2?12:r.width-width-12)+'px';d.touchPreview.style.right='auto';d.touchPreview.hidden=false;d.previewLabel.textContent=label;scene?.magnify(d.previewCanvas,x,y);},end:()=>{assemblyDrag=null;renderScene();}});
// Read the control after scene construction in case the browser restores its value.
const updateGraphicsQuality=()=>scene?.setHighQuality(d.graphicsQuality.querySelector(':checked').value==='high');
d.graphicsQuality.addEventListener('change',updateGraphicsQuality);
if(d.graphicsQuality.querySelector(':checked').value==='high')updateGraphicsQuality();
window.__rocketApp={controller,getAudio:()=>sound,getState:()=>P.clone(controller.state),getScene:()=>scene,diagnostics:()=>({solar:solar.diagnostics(),interaction:interaction.diagnostics,scene:scene?.diagnostics(),frameCount,targetUpdates,actualWarp,view}),getGeometry:(part,source)=>({slots:scene?.slotPoints(part,source),parts:scene?.partPoints(),grip:scene?.gripRect()}),command,view:setView};
function animate(now){const drawn=scene?.renderCount,interval=lastFrame?now-lastFrame:0;const physicsNow=performance.now(),elapsed=controller.running&&physicsTime?(physicsNow-physicsTime)/1000:0;physicsTime=controller.running?physicsNow:0;lastFrame=now;frameCount++;
  // Display scale can change without CSS resize or a resolution event.
  if(controller.probe){
    controller.probe.tick(now,renderLost);
    requestAnimationFrame(animate);return;
  }
  if(scene&&scene.deviceRatio!==devicePixelRatio)scene.resize();
  let hudDue=false;
  if(controller.running&&controller.state?.flight&&!renderLost){const f=RocketRecovery.selected(controller.state.flight);const separation=RocketRuntime.separationPlayback(controller.state.flight);const step=separation.active?Math.min(.25,elapsed):RocketRuntime.warpLimit(controller.state.flight,separation)===1?Math.min(.05,elapsed):elapsed;const rate=RocketRuntime.advanceFrame(controller,step,warp);warpSeconds+=elapsed;warpElapsed+=rate*step;if(warpSeconds>=.5){actualWarp=warpElapsed/warpSeconds;warpSeconds=warpElapsed=0;}if(!f.lunar&&f.t-trailTime>=1){trail.push(f.state.slice(0,3));if(trail.length>600)trail.shift();trailTime=f.t;}if(now-lastHud>100||!controller.running){lastHud=now;hudDue=true;}}
  // Advance all effects first. HUD refresh and camera changes share this frame's draw.
  if(!document.hidden&&!renderLost&&scene?.view==='factory'&&scene.hangar.rig.advance(now))scene.cameraDirty=true;
  if(!solar.active)scene?.advanceCameraReturn(now);
  const effectsDirty=!solar.active&&scene?.animateEffects(now,false);
  if(!document.hidden&&!renderLost&&(!solar.active||d.instruments.open)&&updateForecast(interval))hudDue=true;
  if(hudDue)render();
  if(solar.active){
    try{solar.tick(now)}catch{solar.close();toast('日心圖暫時未能顯示，已返回原視角。')}
  }
  else if(scene&&(scene.cameraDirty||scene.renderCount===drawn&&(controller.running||effectsDirty)))scene.draw();
  if(!solar.active&&controller.running)scene?.observeFrame(interval,now);else scene?.resetFrameSample();
  if(scene?.renderCount!==markerFrame||renderLost){markerFrame=scene?.renderCount;updateNavigationMarkers();}
  syncSound();if(controller.editable&&scene&&targetFrame!==scene.renderCount)positionTargets(EDIT_PHASE()==='workshop');requestAnimationFrame(animate);
}
render();requestAnimationFrame(animate);
if(scene)requestAnimationFrame(()=>requestAnimationFrame(prepareFlight));
