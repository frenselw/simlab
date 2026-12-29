import {DEFAULT_RATE,rates,probe,command,advance,turning,limit,remainingDv,signed} from './solar-probe.js';
import {AU,DAY} from './solar-state.js';
import {radius} from './solar-thermal.js';
import {arcs} from './probe-path.js';
import {paint} from './solar-map.js';
import {predictor} from './solar-predictor.js';
import {probeScene} from './probe-scene.js';
import {gestures} from './probe-controls.js';
import styles from './probe-style.js';

const metric=(label,key,unit='')=>`<span><small>${label}</small><b><i id="p${key}"></i> <span>${unit}</span></b></span>`;
const meter=(tilt,step)=>`<div class="meter">
  <span class="setting"><small>${tilt?'目標':'油門'}</small><b id="p${tilt?'Angle':'Power'}"></b></span>
  <button data-axis="${tilt?'tilt':'power'}" data-step="-1" aria-label="${tilt?'減一度':'油門減百分之一'}">−${step}</button>
  ${tilt?'<button id="pTape" aria-label="拖動調整方向，點按輸入角度">轉向</button>':'<input id="pThrust" type="range" min="0" max="100" aria-label="油門百分比">'}
  <button data-axis="${tilt?'tilt':'power'}" data-step="1" aria-label="${tilt?'加一度':'油門加百分之一'}">+${step}</button>
</div>`;
const html=`<style>${styles}</style>
<nav aria-label="飛行操作"><button id="pBack" aria-label="返回工廠"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 21V8l9-5 9 5v13H3zm4 0V11h10v10M7 15h10"/></svg>工廠</button><button id="pMap"><span id="pViewName">日心圖</span></button><button id="pFocus">專注</button>
<button id="pPlay">繼續</button>
<button id="pWarp" aria-controls="pWarpMenu" aria-expanded="false"><span id="pWarpLabel"></span> ▾</button></nav>
<div id="pShade" hidden aria-hidden="true"></div>
<div id="pWarpMenu" class="time-warp-menu" role="group" aria-label="選擇時間倍率" hidden>
  <p id="pCap"></p>
  ${rates.map(n=>'<button data-probe-rate="'+n+'">'+n+'×</button>').join('')}
</div>
<button id="pHud" aria-label="飛行數據與熱控詳情" aria-haspopup="dialog">
<span class="hud-main">${metric('距日中心','Range','AU')}${metric('日心速率','Speed','km/s')}
  <span class="probe-fuel"><small>探測器燃料</small><b><i id="pFuel"></i> <span>kg</span></b><span id="pTank" class="tank-line" aria-hidden="true"></span></span>
</span>
<span class="hud-guidance">${metric('徑向速度','Radial','km/s')}${metric('橫向速度','Side','km/s')}${metric('估計近日點','Peri','AU')}${metric('隔熱盾','State')}</span></button>
<div class="field" id="pField"><canvas id="pPlot" hidden></canvas>
  <div id="pSurface" tabindex="0" role="group" aria-label="觀察視角，拖動旋轉，雙指縮放，Home 回正"></div>
  <div id="pInfo"></div><div id="pClock"></div><button id="pCenter" aria-label="視角回正"></button>
</div>
<div class="probe-console">
<div id="pAlert" role="alert" hidden><strong id="pDanger"></strong><button id="pRescue">回復向日</button></div>
<footer id="pFooter">
  <div><span id="pMsg"></span><button id="pMode"></button><button id="pNext" class="gold"></button></div>
  <div id="pDock" hidden>${meter(false,'1%')}${meter(true,'1°')}<button id="pIgnite" class="gold">點火</button></div>
</footer></div>
<dialog id="pData"><h2>近太陽探測 · 飛行數據</h2><p id="pStats"></p><button class="green" id="pClose">關閉並保持暫停</button></dialog>
<dialog id="pExact"><h2>設定方向</h2><label>角度 <input id="pDegrees" inputmode="numeric" type="number" min="0" max="359" step="1"> °</label>
<p>0° 向日，90° 順日心橫向，270° 逆日心橫向。推力沿盾面法線，鏡頭不影響推力。</p>
<button class="green" id="pApply">套用</button><button id="pDismiss">取消</button></dialog>`;
const angle=x=>(Math.round(x)%360+360)%360;
const au=r=>(r/AU).toFixed(5);
const temp=k=>(k-273.15).toFixed(1)+' °C';
const put=(el,s)=>{if(el.textContent!==s)el.textContent=s;};
export function mountProbe(d,controller,scene,leave){
  const C=window.RocketCelestial,table=controller.lunarTable,f=probe(table,C);
  const root=document.createElement('section');
  root.id='probe';root.innerHTML=html;
  const u={};
  for(const el of root.querySelectorAll('[id]'))u[el.id[1].toLowerCase()+el.id.slice(2)]=el;
  const {renderer}=scene,canvas=renderer.domElement,art=probeScene(renderer);
  const full=document.getElementById('fullscreenButton'),status=document.getElementById('fullscreenStatus');
  const home=full.parentNode;
  const abort=new AbortController(),signal=abort.signal;
  const initialFuel=f.fuel;
  u.focus.setAttribute('aria-label','專注模式');
  // Share the flight deck artwork without moving its controls or their listeners.
  u.focus.before(d.flightDeck.querySelector('.flight-crest').cloneNode(true));
  u.map.prepend(d.viewButton.querySelector('svg').cloneNode(true));
  u.center.append(d.resetView.querySelector('svg').cloneNode(true));
  u.speed.closest('b').parentElement.prepend(d.hudSpeed.parentElement.querySelector('svg').cloneNode(true));
  u.range.closest('b').parentElement.insertAdjacentHTML('afterbegin',
    '<svg aria-hidden="true" viewBox="0 0 32 32"><circle cx="16" cy="16" r="8" fill="#efad40"/><path d="M16 2v3m0 22v3M2 16h3m22 0h3M6 6l2 2m16 16 2 2M6 26l2-2M24 8l2-2" stroke="#23766b" stroke-width="2.6" stroke-linecap="round"/></svg>');
  const queue=predictor(controller);
  scene.probeActive=true;
  root.querySelector('nav').append(full,status);
  u.field.prepend(canvas);d.app.append(root);d.app.classList.add('probing');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const graph=()=>({zoom:1,reduced,paths:arcs()});
  const view={map:false,yaw:0,pitch:0,zoom:1,graph:graph()};
  let changed=true,prev=0,actual=0,elapsed=0,simulated=0,lastHUD=0,lastDraw=0;
  let problem='',slow=0,focus=false,action='',prediction,version=-1;
  const dirty=()=>{changed=true;};
  const release=gestures(u,f,act,view,dirty,signal);
  const resize=new ResizeObserver(dirty);resize.observe(u.field);
  const danger=()=>f.busHot||f.shieldHot||f.damaging;
  function refresh(){
    const ready=f.stage==='ready',hot=danger(),offset=Math.abs(f.offset).toFixed(1)+'°';
    const result=f.stop==='近日點',ended=!!f.ended;
    put(u.range,au(f.o.r));put(u.speed,(f.o.speed/1000).toFixed(2));put(u.fuel,f.fuel.toFixed(1));
    u.tank.style.setProperty('--fuel',(100*f.fuel/initialFuel).toFixed(1)+'%');
    put(u.radial,(Math.abs(f.o.radial)<.005?0:f.o.radial/1000).toFixed(2));
    put(u.side,(f.speed/1000).toFixed(2));put(u.peri,f.o.peri?au(f.o.peri):'—');
    put(u.state,hot?'過熱':f.light.exposed?'外露':f.warm?'偏熱':turning(f)?'轉向中':'受保護');
    u.hud.setAttribute('aria-label','飛行數據與熱控詳情 · '+u.hud.textContent);
    u.state.parentElement.parentElement.dataset.warm=String(!!(hot||f.warm||f.light.exposed));
    put(u.viewName,view.map?'近景':'日心圖');put(u.focus,focus?'操控':'專注');
    u.focus.setAttribute('aria-pressed',String(focus));
    put(u.play,f.run?'暫停':'繼續');u.play.disabled=ended||!!problem||ready;
    if(u.warp.value!==String(f.warp)){
      u.warp.value=String(f.warp);put(u.warpLabel,f.warp+'×');
      u.warp.setAttribute('aria-label','時間倍率 '+f.warp+'倍');
      for(const b of choices)b.setAttribute('aria-pressed',String(+b.dataset.probeRate===f.warp));
    }
    u.warp.disabled=ended||!!problem;
    if(!u.warpMenu.hidden){
      if(u.warp.disabled||(!f.run&&f.stop!==openedAt))closeRates();
      else put(u.cap,'目前上限 '+limit(f)+'× · 轉向、點火及受熱時自動限速');
    }
    const status=problem||f.ended||f.stop;
    const inbound=Math.abs(f.o.radial)<.5?'':f.o.radial<0?'靠近太陽':'遠離太陽';
    const speed=f.run&&f.warp>1?' · '+(actual>0?'實際 '+Math.round(actual)+'×':'上限 '+Math.min(f.warp,limit(f))+'×'):'';
    const label=hot?'隔熱警報':f.warm?'盾溫偏高':f.auto?'護盾向日':'手動';
    put(u.info,view.map?(f.run?label+' · '+(f.t/DAY).toFixed(2)+' 日 '+inbound+speed:(f.t/DAY).toFixed(2)+' 日 · 金弧為盾面 · 箭頭為速度'):
      (ready?'近太陽探測':label)+'　'+(ready?'已轉移至 0.30 AU':'盾溫 '+temp(f.shield))+'　日面 '+(360*f.light.rho/Math.PI).toFixed(2)+'°');
    put(u.clock,view.map?'':(f.t<DAY?'T+ '+f.t.toFixed(1)+' s':(f.t/DAY).toFixed(2)+' 日')+speed);
    u.alert.hidden=!(hot||problem)||ended;
    if(!u.alert.hidden){
      put(u.danger,problem||((f.damaging?(f.bus>=365?'艙體熱損傷':'盾體熱損傷'):f.busHot?'艙溫過高':'盾溫過高')+' · 偏角 '+offset+
        (!f.light.exposed&&f.shieldHot?' · 航線太近，回盾未必足夠':'')));
      u.rescue.hidden=!!problem||f.auto&&(!turning(f)||f.run);
      put(u.rescue,f.auto?'開始回盾':f.lit?'關機並回盾':'準備回盾');
    }
    u.footer.hidden=focus&&!ended&&!result&&!ready&&!f.stop&&!f.lit;
    u.dock.hidden=f.auto||ended||focus;
    u.mode.hidden=ended||!!problem||hot&&!u.rescue.hidden;
    put(u.mode,ready?'手動準備':f.auto?'手動':f.lit?'關機並回盾':'回復向日');
    let msg='',button='';action='';
    if(ended||result){
      msg=status+' · 最近 '+au(f.minimum)+' AU · 峰值盾 '+temp(f.maxShield)+'／艙 '+temp(f.maxBus);
      button=ended?'返回工廠':'繼續觀察';action=ended?'back':'play';
    }else if(ready){
      msg='自動向日保護，逆向點火可飛得更近。';button='開始飛越';action='play';
    }else if(hot){
      msg=f.run?'監察升溫 · 艙溫 '+temp(f.bus):'已暫停 · 艙溫 '+temp(f.bus);
      if(f.auto&&turning(f))msg=(f.run?'回盾中':'等候回盾')+' · 偏角 '+offset;
      if(f.run&&f.auto&&!turning(f)&&f.warp===1){button='監察加速';action='watch';}
      if(!f.run&&(!f.auto||!turning(f))){button=f.auto?'繼續觀察':f.lit?'繼續燃燒':'維持偏角繼續';action='play';}
    }else if(f.auto){
      msg=turning(f)?'回盾中 · 偏角 '+offset:(f.warm?'盾溫偏高 · 已對準':'向日保護 · 艙溫 '+temp(f.bus));
      if(!f.run||f.warp<DEFAULT_RATE){
        const fast=!turning(f)&&f.warp<DEFAULT_RATE;
        button=turning(f)?'開始回盾':fast?'加速飛越':'繼續飛越';action=fast?'fast':'play';
        if(f.run&&turning(f))button='';
      }
    }else{
      msg=f.uncertain?'橫向不確定':f.lit?(status==='已推進 1.2 km/s'?'1.2 km/s · 仍點火':status||'本次推進 '+(f.dv/1000).toFixed(3)+' km/s'):
        (status||'實際 '+angle(f.offset)+'° · 偏角 '+offset);
      if(f.fuel&&!f.lit&&!f.uncertain&&!f.guide&&!turning(f)){button='逆向 270°';action='retro';}
      if(f.guide&&!f.lit)msg=f.align?'轉向 270° · 現時 '+angle(f.offset)+'°':
        remainingDv(f)<1200?'已轉妥 · 餘油不足以推進 1.2 km/s':'已轉妥 · 點火至 1.2 km/s';
      if(!f.lit&&!f.throttle)msg='油門 0% · 請先加油門';
      if(f.lit&&f.run&&f.warp<100&&!turning(f)){button='100×';action='burn';}
    }
    if(focus&&f.lit&&!ended){msg='引擎點火中 · 油門 '+Math.round(f.throttle*100)+'%';button='關機';action='cut';}
    put(u.msg,msg);put(u.next,button);u.next.hidden=!button||!!problem;
    u.next.className=action==='cut'?'green':hot?'':'gold';
    put(u.power,Math.round(100*f.throttle)+'%');put(u.angle,angle(f.target)+'°');
    if(u.thrust.valueAsNumber!==Math.round(100*f.throttle))u.thrust.value=String(Math.round(100*f.throttle));
    u.tape.style.backgroundPosition=(-f.target*1.4)+'px 5px, center';
    const turningBurn=!f.lit&&!f.align&&turning(f);
    u.ignite.toggleAttribute('data-turning',turningBurn);
    put(u.tape,'輸入');put(u.ignite,f.lit?'關機':turningBurn?'轉向中\n點火':'點火');
    u.ignite.disabled=!!problem||!f.fuel||f.align||!f.lit&&!f.throttle;
    u.mode.className=f.lit&&f.stop?'green':'';
    u.ignite.className=f.lit?'green':hot?'':'gold';
  }

  function act(type,value){
    if(type==='angle'&&Math.abs(signed(value-f.target))<1e-8)return;
    if(problem||!command(f,type,value))return;
    if(['manual','shield','cut'].includes(type))focus=false;
    if(['shield','manual','cut','pause','retro'].includes(type))release();
    if(!f.run||type==='play'||type==='warp'){prev=0;actual=elapsed=simulated=0;}
    dirty();refresh();
  }
  function pause(){
    release();f.run=false;prev=0;refresh();
  }
  function exit(){
    pause();abort.abort();resize.disconnect();queue.stop();art.dispose();
    home.append(full,status);d.sceneHost.append(canvas);canvas.hidden=false;
    root.remove();d.app.classList.remove('probing');scene.probeActive=false;leave();
  }
  u.back.onclick=exit;
  u.play.onclick=()=>act(f.run?'pause':'play');
  const choices=u.warpMenu.querySelectorAll('button');
  let openedAt;
  function closeRates(focus=false){
    if(u.warpMenu.hidden)return;
    u.shade.hidden=u.warpMenu.hidden=true;u.warp.setAttribute('aria-expanded','false');
    if(focus)u.warp.focus({preventScroll:true});
  }
  u.warp.onclick=e=>{
    if(!u.warpMenu.hidden)return closeRates();
    const box=root.getBoundingClientRect(),anchor=u.warp.getBoundingClientRect();
    openedAt=f.stop;
    u.shade.hidden=u.warpMenu.hidden=false;u.warp.setAttribute('aria-expanded','true');
    u.warpMenu.style.right=Math.max(6,Math.min(box.width-u.warpMenu.offsetWidth-6,box.right-anchor.right))+'px';
    u.warpMenu.style.top=(anchor.bottom-box.top+4)+'px';
    refresh();
    const active=u.warpMenu.querySelector('[aria-pressed=true]');
    u.warpMenu.scrollTop=active.offsetTop+active.offsetHeight-u.warpMenu.clientHeight+8;
    if(!e.detail)active.focus({preventScroll:true});
  };
  u.warpMenu.onclick=e=>{
    const b=e.target.closest('[data-probe-rate]');
    if(b){closeRates(true);act('warp',+b.dataset.probeRate);}
  };
  const dismiss=e=>{if(!u.warp.contains(e.target)&&!u.warpMenu.contains(e.target))closeRates();};
  u.shade.onclick=()=>closeRates(true);
  document.addEventListener('focusin',dismiss,{signal});
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!u.warpMenu.hidden){e.preventDefault();e.stopPropagation();closeRates(true);}
  });
  for(const event of ['resize','blur'])window.addEventListener(event,()=>closeRates(),{signal});
  u.focus.onclick=()=>{focus=!focus;release();refresh();dirty();};
  u.mode.onclick=()=>act(f.auto?'manual':'shield');
  u.rescue.onclick=()=>act(f.auto?'play':'shield');
  u.next.onclick=()=>{
    if(action==='back')exit();
    else if(action==='watch')act('warp',100);
    else if(action==='fast'||action==='burn'){act('warp',action==='fast'?DEFAULT_RATE:100);act('play');}
    else act(action);
  };
  u.ignite.onclick=()=>act(f.lit?'cut':'ignite');
  u.editAngle=()=>{
    pause();u.degrees.value=angle(f.target);u.exact.showModal();u.degrees.select();
  };
  u.degrees.required=true;
  u.apply.onclick=()=>{if(u.degrees.reportValidity()){act('angle',+u.degrees.value);u.exact.close();}};
  u.degrees.onkeydown=e=>{if(e.key==='Enter')u.apply.click();};
  u.dismiss.onclick=()=>u.exact.close();
  u.map.onclick=()=>{
    view.map=!view.map;release();view.reset=null;
    u.plot.hidden=!view.map;canvas.hidden=view.map;
    u.surface.setAttribute('aria-label',view.map?'日心圖，拖動平移，雙指縮放，Home 回正':'近景，拖動旋轉，雙指縮放，Home 回正');
    if(!view.map){queue.stop();prediction=null;view.graph.paths=arcs();u.plot.width=u.plot.height=1;}
    dirty();refresh();
  };
  u.center.onclick=()=>{
    if(view.map){view.graph={...graph(),projection:view.graph.projection};}
    else view.reset={last:performance.now(),elapsed:0,yaw:signed(view.yaw*180/Math.PI)*Math.PI/180,
      pitch:signed(view.pitch*180/Math.PI)*Math.PI/180,zoom:view.zoom};
    dirty();
  };
  function stats(){
    const eta=prediction?.curve?.turn;
    const time=eta?.peri&&eta.t>=f.t?((eta.t-f.t)/DAY).toFixed(3)+' 日':f.passed?'已飛越':'尚未算到';
    put(u.stats,[
      '距日心　'+au(f.o.r)+' AU',
      '距光球　'+Math.round((f.o.r-radius)/1000).toLocaleString('en-US')+' km',
      '照射量　'+Math.round(f.light.flux).toLocaleString('en-US')+' W/m²',
      '可見日面　'+(f.light.visible*100).toFixed(1)+'%',
      '盾溫　'+temp(f.shield)+'　峰值 '+temp(f.maxShield),
      '艙溫　'+temp(f.bus)+'　峰值 '+temp(f.maxBus),
      '盾偏角　'+Math.abs(f.offset).toFixed(1)+'°　外露 '+(100*f.light.exposed).toFixed(1)+'%',
      '熱損傷　盾 '+Math.min(100,f.sd).toFixed(1)+'%　艙 '+Math.min(100,f.bd*4).toFixed(1)+'%',
      '餘下 Δv　'+(remainingDv(f)/1000).toFixed(3)+' km/s',
      '預測至近日點　'+time,'實飛最近　'+au(f.minimum)+' AU',
      '關機預測只計軌道。熱損傷為教學近似。',
      '從內太陽系起步，觀察期 20 日。',
      ...f.events.slice().reverse().map(e=>'T+ '+e.t.toFixed(1)+' s　'+e.name)
    ].join('\n'));
  }
  u.hud.onclick=()=>{pause();stats();u.data.showModal();u.data.scrollTop=0;dirty();};
  u.close.onclick=()=>u.data.close();
  u.data.onclose=()=>{if(!view.map){queue.stop();prediction=null;}};
  function sleep(){closeRates();pause();queue.stop();prediction=null;dirty();}
  window.addEventListener('blur',pause,{signal});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)sleep();else dirty();},{signal});
  window.addEventListener('pagehide',pause,{signal});
  function fault(lost){
    problem=lost?'繪圖中斷 · 已暫停，請等候恢復':'';sleep();
  }
  function tick(now,lost){
    if(document.hidden||lost||problem)return;
    const dt=prev?Math.min(.2,Math.max(0,(now-prev)/1000)):0;
    prev=now;
    try{
      if(f.run&&dt){
        const start=performance.now();
        simulated+=advance(f,table,C,dt,800,start+2,true);elapsed+=dt;
        if(elapsed>=.5){actual=simulated/elapsed;elapsed=simulated=0;}
        if(!f.run){release();changed=true;focus=false;if(f.ended){queue.stop();prediction=null;}}
        if(dt>.048&&++slow>8)view.slow=true;
      }
      if(!changed&&!f.run&&!queue.busy&&version===queue.revision&&view.ratio===devicePixelRatio)return;
      view.ratio=devicePixelRatio;
      if(version!==queue.revision){version=queue.revision;dirty();}
      const w=u.field.clientWidth,h=u.field.clientHeight;
      if(!w||!h)return;
      if((view.map||u.data.open)&&!f.ended){
        const burning=f.lit&&f.run;
        if(burning&&prediction&&!prediction.suspended)queue.stop();
        const p=burning?{suspended:true,revision:queue.revision}:queue.update(f,f,view.graph.projection?.k||1000);
        if(p.revision!==version){version=p.revision;dirty();}
        prediction=p;
      }
      if(changed||f.run&&now-lastHUD>=110){
        refresh();lastHUD=now;
        if(u.data.open)stats();
      }
      if(!changed&&(!f.run||now-lastDraw<31))return;
      changed=false;lastDraw=now;
      if(view.map){
        const ratio=Math.min(1.5,devicePixelRatio,Math.sqrt(2500000/(w*h)));
        const width=Math.floor(w*ratio),height=Math.floor(h*ratio);
        if(u.plot.width!==width||u.plot.height!==height){u.plot.width=width;u.plot.height=height;}
        const ctx=u.plot.getContext('2d',{alpha:false});ctx.setTransform(ratio,0,0,ratio,0,0);
        const a=f.offset*Math.PI/180;
        const shield=C.add(C.scale(f.axis,Math.cos(a)),f.tangent,Math.sin(a));
        paint(ctx,w,h,[],{ship:f.ship,flight:f,shield},f.trail,f.ended?{}:prediction,view.graph,24,1);
        changed=view.graph.settling;
      }else{
        if(view.reset){
          const r=view.reset;
          r.elapsed+=Math.min(64,Math.max(0,now-r.last));r.last=now;
          const t=reduced?1:Math.min(1,r.elapsed/520),k=1-t*t*(3-2*t);
          view.yaw=r.yaw*k;view.pitch=r.pitch*k;view.zoom=1+(r.zoom-1)*k;
          if(!k)view.reset=null;else dirty();
        }
        if(art.draw(f,w,h,view,now,reduced))dirty();
      }
    }catch(error){
      console.error(error);problem='探測已暫停，請返回工廠重試';pause();
    }
  }
  refresh();u.next.focus({preventScroll:true});
  return {kind:'probe',state:f,tick,fault,act,diagnostics:()=>queue.diagnostics(),
    advance(seconds){
      advance(f,table,C,seconds,200000);if(!f.run)release();refresh();dirty();
    }};
}
