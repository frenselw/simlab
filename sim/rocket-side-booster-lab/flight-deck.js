// A single live control surface. The simulation owns all commands and time.
export function installFlightDeck(d,api){
  const {controller,selectedFlight,flightControlAllowed,currentAngle,fmt}=api;
  const grid=d.flightControls.querySelector('.direction-grid');
  const landingActions=d.lunarAutoLand.parentElement;
  d.flightControls.prepend(grid);
  d.flightControls.prepend(d.actionsDock);
  d.actionsDock.append(landingActions);
  d.flightPanel.before(d.flightControls);
  d.flightControls.after(d.flightEvents);
  // Keep settings, event history and the complete readouts accessible below the primary controls.
  d.flightControls.after(d.flightReadoutBar);
  d.missionActions.append(d.returnWorkshop,d.separateButton,d.chuteArm);
  const detail=document.createElement('button');
  detail.type='button';detail.textContent='數據';detail.id='dataButton';
  d.missionActions.append(detail);
  detail.addEventListener('click',()=>{
    if(d.controlPanel.scrollTop>0)d.controlPanel.scrollTop=0;
    else d.flightReadoutBar.scrollIntoView({block:'start'});
  });
  d.controlPanel.addEventListener('scroll',()=>{
    detail.textContent=d.controlPanel.scrollTop>4?'置頂':'數據';
  },{passive:true});
  d.practiceOrbit.onclick=()=>api.practice('orbit-practice');
  d.practiceStages.onclick=()=>api.practice('stage-practice');
  const overlay=d.missionOverlay;
  const plane=document.querySelector('[data-camera-view=plane]');
  const globe=document.querySelector('[data-camera-view=orbit]');
  let diagram='',marked=0,lastEvent='',frameKey='';
  const set=(e,t)=>{if(e.textContent!==t)e.textContent=t};
  function closeDiagram(){
    diagram='';overlay.hidden=true;frameKey='';
    d.stage.classList.remove('diagram-open');
    d.diagramView.setAttribute('aria-pressed','false');
  }
  function reset(){
    closeDiagram();lastEvent='';marked=0;cancelRepeat();
    d.controlPanel.scrollTop=0;
    if(d.exactDialog.open)d.exactDialog.close();
  }
  function separation(f){
    return f?.capsule?.detached&&f.upperStage?'capsule':f?.separated?'stage':f?.boosters?.status==='jettisoned'?'boost':'';
  }
  function available(f){
    if(!f||controller.state.phase==='ended')return '';
    if(f.lunar&&f.moon?.relative&&f.capsule.detached)return 'moon';
    const kind=separation(f);
    // A practice orbit starts with the spent stage already gone.
    if(kind==='stage'&&!f.lunar&&!api.scene()?.separation)return '';
    if(kind==='boost'&&!f.lunar&&!api.scene()?.boosterDrop?.pieces.length)return '';
    if(kind&&(!f.lunar||f.t<500))return kind;
    return '';
  }
  d.autoView.onclick=()=>{closeDiagram();api.restore();updateViews()};
  d.diagramView.onclick=()=>{
    if(diagram){closeDiagram();updateViews();return}
    const f=controller.state.flight;
    diagram=available(f);
    if(!diagram)return;
    marked=0;
    paint(f);updateViews();
  };
  function updateViews(){
    const f=controller.state?.flight;
    d.autoView.hidden=!f;
    const kind=available(f);
    d.diagramView.hidden=!kind;
    if(diagram&&diagram!==kind)closeDiagram();
    set(d.diagramView,kind==='moon'?'月心圖':'分離同框');
    d.diagramView.setAttribute('aria-pressed',String(!!diagram));
    d.autoView.setAttribute('aria-pressed',String(api.auto()&&!diagram));
    set(d.autoView,api.auto()&&!diagram?'自動鏡頭':'還原鏡頭');
    d.autoView.title='按飛行階段自動選擇鏡頭';
    set(globe,f?.lunar?.moonTrail?'月球':f?.lunar?'地月圖':'全景');
    set(plane,f?.lunar?.moonTrail?'環月圖':'軌道');
    for(const b of document.querySelectorAll('[data-camera-view]')){
      const pressed=String(!diagram&&api.view()===b.dataset.cameraView);
      if(b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed);
    }
    const map=['plane','orbit'].includes(api.view());
    d.orbitSummary.hidden=!f||!map||!!diagram||controller.state.phase==='ended';
    if(!d.orbitSummary.hidden){
      const summary=f.lunar&&!f.lunar.landingMission?
        '距月面 '+fmt(f.moon.height/1000,0)+' km · 相對月球 '+fmt(f.moon.speed/1000,2)+' km/s':
        d.periapsisLabel.textContent+' '+d.periapsisValue.textContent+' · '+d.apoapsisLabel.textContent+' '+d.apoapsisValue.textContent;
      set(d.orbitSummary,summary);
    }
  }
  const projected=new WeakMap();
  function paint(f){
    const key=diagram+'-'+marked;
    if(key!==frameKey){
      frameKey=key;
      const moon=diagram==='moon',capsule=diagram==='capsule',boost=diagram==='boost';
      const names=boost?['核心級','助推器']:capsule?[f.lunar?.landingMission?'登月艙':'太空艙',f.craft.stages.length===1?'核心級':'二級']:['二級','一級'];
      overlay.innerHTML='<div class="chart-title"></div><canvas width="640" height="560"></canvas><div class="chart-value"></div>'+
        (moon?'':'<div class="highlight">突出顯示 '+['兩者',...names].map((s,i)=>'<button type="button" data-mark="'+i+'" aria-pressed="'+(marked===i)+'">'+s+'</button>').join('')+'</div>');
      overlay.names=names;
      overlay.hidden=false;d.stage.classList.add('diagram-open');
    }
    const c=overlay.querySelector('canvas').getContext('2d');
    c.setTransform(2,0,0,2,0,0);c.clearRect(0,0,320,280);
    c.textAlign='center';c.font='bold 16px system-ui';
    const title=overlay.querySelector('.chart-title'),readout=overlay.querySelector('.chart-value');
    if(diagram==='moon'){
      const point=f.moon.relative;
      const pos=f.moon.height+RocketLunar.MOON_RADIUS;
      const scale=105/Math.max(pos,RocketLunar.MOON_RADIUS);
      const r=RocketLunar.MOON_RADIUS*scale;
      const gradient=c.createRadialGradient(160-r*.27,140-r*.3,0,160,140,r);
      gradient.addColorStop(0,'#fff5df');gradient.addColorStop(1,'#67798d');
      c.fillStyle=gradient;c.beginPath();c.arc(160,140,r,0,2*Math.PI);c.fill();
      // Project the actual Moon-relative samples onto the current orbital plane.
      const dot=(a,b)=>a.reduce((v,n,i)=>v+n*b[i],0);
      const norm=a=>a.map(n=>n/(Math.hypot(...a)||1));
      const up=norm(point),v=f.moon.velocity;
      const side=norm(v.map((n,i)=>n-dot(v,up)*up[i]));
      const path=(points,color,dash)=>{
        c.beginPath();c.strokeStyle=color;c.setLineDash(dash);c.lineWidth=2.5;
        for(const p of points)c.lineTo(160+dot(p,side)*scale,140-dot(p,up)*scale);
        c.stroke();c.setLineDash([]);
      };
      path([...(f.lunar.moonTrail?.points||f.lunar.flybyTrail||[]),point],'#ffd078',[]);
      const forecast=api.forecast(f);
      if(forecast&&!projected.has(forecast))projected.set(forecast,RocketLunar.moonForecast(f,controller.lunarTable,forecast));
      const prediction=projected.get(forecast);
      const future=prediction?.points.filter((_,i)=>prediction.times[i]>f.t)||[];
      if(future.length)path([point,...future],'#7ee2cf',[5,5]);
      c.fillStyle='#ffca64';c.beginPath();c.arc(160,35,4,0,Math.PI*2);c.fill();
      c.fillStyle='#fff';c.fillText('飛船',160,21);c.fillText('月球',160,Math.max(172,153+r));
      set(title,'月心視圖 · '+(f.lunar.landingMission?'登月任務':'飛掠月球，未入軌'));
      c.font='13px system-ui';c.fillStyle='#ffd078';
      c.fillText('實線 已飛過',69,271);
      if(future.length){c.fillStyle='#7ee2cf';c.fillText('虛線 預測',251,271)}
      set(readout,'距月面 '+fmt(f.moon.height/1000,2)+' km · 相對月球 '+fmt(f.moon.speed/1000,2)+' km/s');
    }else{
      const [primary,secondary]=overlay.names,boost=diagram==='boost',pod=diagram==='capsule';
      const other=pod?f.upperStage:boost?f.lunar?.drops?.find(q=>q.kind==='booster')||api.scene()?.boosterDrop?.pieces[0]?.coast:
        f.lunar?.drops?.find(q=>q.kind==='lower')||api.scene()?.separation?.coast;
      const a=f.eci||f.state,b=f.eci?other?.eci:other?.state;
      const gap=b?Math.hypot(...a.slice(0,3).map((x,i)=>x-b[i])):null;
      const distance=gap===null?'分離示意':(gap<1000?fmt(gap)+' m':fmt(gap/1000,2)+' km');
      const separation=gap===null?22:Math.min(47,7+Math.log1p(gap)*6);
      function hull(x,y,h,cap,dim){
        c.globalAlpha=dim?.32:1;
        const g=c.createLinearGradient(x-16,y,x+16,y);
        g.addColorStop(0,'#689394');g.addColorStop(.4,'#fffdf0');g.addColorStop(1,'#8db3ac');
        c.fillStyle=g;c.beginPath();c.roundRect(x-16,y,32,h,cap?[16,16,3,3]:4);c.fill();
        c.fillStyle='#dc9546';c.fillRect(x-16,y+h-10,32,5);
        c.fillStyle='#183948';c.beginPath();c.arc(x,y+18,7,0,2*Math.PI);c.fill();
        if(!pod||!cap){c.fillStyle='#92adb3';c.fillRect(x-9,y+h,18,9)}
        c.globalAlpha=1;
      }
      hull(160,43,pod?48:boost?113:75,true,marked===2);
      if(boost)for(const sign of [-1,1])hull(160+sign*(37+separation),139,75,false,marked===1);
      else hull(160,(pod?101:130)+separation,72,false,marked===1);
      c.fillStyle='#fdfbf0';c.fillText(primary,86,84);c.fillText(secondary,boost?232:235,boost?124:211);
      c.fillStyle='#96e5d2';c.fillText('已分離',boost?232:235,boost?247:235);
      set(title,primary+'與'+secondary+' · 非等比例示意');
      set(readout,(b?'相距 '+distance+' · ':'')+primary+'速率 '+fmt(Math.hypot(...a.slice(3,6)),1)+' m/s');
    }
  }
  overlay.addEventListener('click',e=>{
    if(e.target.dataset.mark===undefined)return;
    marked=Number(e.target.dataset.mark);paint(controller.state.flight);
    overlay.querySelector('[data-mark="'+marked+'"]').focus({preventScroll:true});
  });

  let repeat=null,skipClick=null;
  function cancelRepeat(){
    clearTimeout(repeat?.timer);
    repeat=null;
  }
  const bodyKey=()=>[controller.state.flight?.controlled,selectedFlight()?.active,selectedFlight()?.capsule?.detached].join('/');
  for(const button of grid.querySelectorAll('[data-throttle],[data-pitch]')){
    const key=button.hasAttribute('data-pitch')?'angle':'throttle';
    const step=Number(button.dataset.pitch||button.dataset.throttle);
    button.addEventListener('pointerdown',e=>{
      if(e.button!==0||!e.isPrimary||repeat||button.disabled)return;
      skipClick=null;
      const id=e.pointerId,body=bodyKey();
      button.setPointerCapture(id);
      function next(){
        if(!repeat||button.disabled||bodyKey()!==body||!flightControlAllowed(key))return cancelRepeat();
        skipClick=button;
        const f=selectedFlight();
        const v=key==='angle'?(Math.round(currentAngle())+step+360)%360:
          Math.max(0,Math.min(100,Math.round(f.controls.throttle*100)+step))/100;
        api.controls(key,v);
        if(repeat)repeat.timer=setTimeout(next,155);
      }
      repeat={id,timer:setTimeout(next,475)};
    });
    button.addEventListener('pointermove',e=>{
      if(repeat?.id!==e.pointerId)return;
      const r=button.getBoundingClientRect();
      if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom){skipClick=button;cancelRepeat()}
    });
    for(const name of ['pointerup','pointercancel','lostpointercapture']){
      button.addEventListener(name,e=>{if(repeat?.id===e.pointerId)cancelRepeat()});
    }
    button.addEventListener('click',e=>{
      if(skipClick===button&&e.detail){skipClick=null;e.stopImmediatePropagation()}
    },true);
  }
  window.addEventListener('blur',cancelRepeat);
  document.addEventListener('visibilitychange',cancelRepeat);
  d.controlPanel.addEventListener('scroll',cancelRepeat,{passive:true});
  let editing;
  d.exactButton.onclick=()=>{
    if(!flightControlAllowed('angle'))return;
    controller.pause();
    editing=bodyKey();
    d.exactThrottle.value=Math.round(100*selectedFlight().controls.throttle);
    d.exactAngle.value=(Math.round(currentAngle())+360)%360;
    d.exactDialog.showModal();d.exactThrottle.select();
  };
  for(const input of [d.exactThrottle,d.exactAngle])input.onclick=()=>input.select();
  d.exactCancel.onclick=()=>d.exactDialog.close();
  d.exactForm.onsubmit=e=>{
    e.preventDefault();
    if(editing===bodyKey()&&flightControlAllowed('angle')&&flightControlAllowed('throttle')){
      const a=d.exactAngle.valueAsNumber,t=d.exactThrottle.valueAsNumber;
      if(t!==Math.round(100*selectedFlight().controls.throttle))api.controls('throttle',t/100);
      if(a!==(Math.round(currentAngle())+360)%360)api.controls('angle',a);
    }
    d.exactDialog.close();
  };
  function sync(){
    const f=controller.state?.flight,body=selectedFlight();
    d.app.classList.toggle('flying',!!f);
    d.flightControls.hidden=d.missionActions.hidden=!f;
    if(!f){closeDiagram();d.orbitSummary.hidden=true;return}
    const l=f.lunar,ended=controller.state.phase==='ended',locked=l&&RocketLunar.guidanceLocked(f);
    const manual=!ended&&(!locked||f.status==='pad')&&!l?.entry;
    grid.hidden=!manual;
    d.igniteButton.hidden=!manual;
    d.actionsDock.hidden=!l?.landingMission||ended||l.handoff==='manual'&&d.resumeLanding.hidden||!l.handoff;
    d.app.classList.toggle('compact-flight',!manual);
    d.app.classList.toggle('landing-choice',!d.actionsDock.hidden);
    d.app.classList.toggle('can-resume',manual&&!d.actionsDock.hidden);
    d.separateButton.hidden=ended||!!l?.landingMission||!!locked||!!f.capsule?.detached;
    d.chuteArm.hidden||=!f.capsule?.detached||ended;
    d.exactButton.disabled=!flightControlAllowed('angle');
    set(d.engineBadge,body.controls.lit?'已點火':'已關機');
    d.engineBadge.dataset.lit=String(body.controls.lit);
    set(d.returnWorkshop,'回工廠');
    const kind=separation(f);
    if(kind!==lastEvent){
      lastEvent=kind;marked=0;
      if(diagram!=='moon')closeDiagram();
    }
    updateViews();
    if(diagram)paint(f);
  }
  return {sync,reset,closeDiagram,updateViews};
}
