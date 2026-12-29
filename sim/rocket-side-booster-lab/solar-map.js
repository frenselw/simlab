import {AU,DAY,plane,solarFrame} from './solar-state.js';
import {predictor} from './solar-predictor.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const stops={air:'至大氣層',surface:'近月面 · 請看高度圖',flyby:'至飛掠結束',end:'至星曆終點',sun:'已達太陽模型界限'};
const duration=s=>s>=86400?(s/DAY).toFixed(1)+' 日':s>=3600?(s/3600).toFixed(1)+' 小時':Math.ceil(s/60)+' 分鐘';
const au=m=>m==null?'—':(m/AU).toFixed(4)+' AU';
function status(p,f){
  if(p.suspended)return '快進中，暫停預測';
  if(!p.curve)return stops[p.stop]||(p.busy?'正在更新預測':'暫無預測');
  const mode=f.lunar.maneuver||f.lunar.guided?'不含引導':p.stale?'上次取樣':p.failed?'短程':'預測';
  return stops[p.stop]||mode+' '+duration(p.remaining);
}
function circle(c,x,y,r,fill){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill();
}
function sun(c,x,y,r){
  const halo=c.createRadialGradient(x,y,r*.8,x,y,r*4.6);
  halo.addColorStop(0,'#ffb13e91');halo.addColorStop(.32,'#ff822228');halo.addColorStop(1,'#ff881100');
  circle(c,x,y,r*4.6,halo);
  c.save();c.translate(x,y);c.scale(r,r);
  for(let i=0;i<48;i++){
    c.rotate(Math.PI/24);c.fillStyle=i%6?'#ffce6760':'#ffe49ac0';
    c.beginPath();c.moveTo(-.019,-1.12);c.lineTo(0,-(i%6?1.19:1.55));c.lineTo(.019,-1.12);c.fill();
  }
  const g=c.createRadialGradient(-.3,-.35,.08,0,0,1);
  g.addColorStop(0,'#ffffd7');g.addColorStop(.64,'#ffdf7a');g.addColorStop(.96,'#ff9d32');g.addColorStop(1,'#fff5aa');
  circle(c,0,0,1,g);
  for(let i=0;i<27;i++){
    c.rotate(2.4);c.beginPath();c.arc(0,0,.2+.026*i,0,.18+.05*(i%6));
    c.lineWidth=.03+.018*(i%3);c.strokeStyle='#fffbac67';c.stroke();
  }
  c.restore();
}
export function paint(c,w,h,ref,frame,history,p,view,top,blend){
  const probe=frame.flight.kind==='probe';
  const short=h-top<295,margin=short?24:45,bottom=h-(short?40:60);
  const earth=probe?[0,0]:plane(...frame.earth),ship=plane(...frame.ship),moon=probe?earth:plane(...frame.moon);
  const lo=[Math.min(0,earth[0],ship[0]),Math.min(0,earth[1],ship[1])],hi=[Math.max(0,earth[0],ship[0]),Math.max(0,earth[1],ship[1])];
  const data=p.curve?.data;
  const paths=view.paths,historyPath=paths?.series(history,false),predictionPath=data&&paths?.series(data,true);
  if(paths){
    if(!view.camera){
      paths.fit(historyPath,0,lo,hi);
      if(data)paths.fit(predictionPath,p.index/7,lo,hi);
    }
  }else for(const q of history){
    const v=plane(q.x,q.y,q.z);
    for(let j=0;j<2;j++){lo[j]=Math.min(lo[j],v[j]);hi[j]=Math.max(hi[j],v[j]);}
  }
  if(data&&!paths)for(let i=p.index;i<data.length;i+=7){
    const v=plane(data[i+1],data[i+2],data[i+3]);
    for(let j=0;j<2;j++){lo[j]=Math.min(lo[j],v[j]);hi[j]=Math.max(hi[j],v[j]);}
  }
  const auto=Math.max(10,Math.min((w-2*margin)/(hi[0]-lo[0]),(bottom-top-2*margin)/(hi[1]-lo[1])));
  const fit={a:(lo[0]+hi[0])/2,b:(lo[1]+hi[1])/2+(bottom+top-h)/(2*auto),k:auto};
  // A new forecast may span months. Ease to the wider frame without moving
  // a player's manually positioned view or restarting a paused redraw loop.
  view.settling=false;
  if(!view.camera&&view.projection&&!view.reduced){
    const old=view.projection;
    if(Math.max(Math.abs(old.a-fit.a)*auto,Math.abs(old.b-fit.b)*auto,Math.abs(old.k-auto))>.5){
      for(const key of ['a','b','k'])fit[key]+=.65*(old[key]-fit[key]);
      view.settling=true;
    }
  }
  const camera=view.camera||fit;
  const scale=fit.k+(camera.k-fit.k)*blend;
  const x=w/2-(fit.a+(camera.a-fit.a)*blend)*scale;
  const y=h/2+(fit.b+(camera.b-fit.b)*blend)*scale;
  view.projection={a:(w/2-x)/scale,b:(y-h/2)/scale,k:scale};
  const project=([a,b])=>[x+a*scale,y-b*scale];
  const ink='#fff7de',blue='#9ef8fa',gold='#ffbe72';
  const bg=c.createLinearGradient(0,0,w*.55,h);
  bg.addColorStop(0,'#071329');bg.addColorStop(.55,'#112944');bg.addColorStop(1,'#061327');
  c.fillStyle=bg;c.fillRect(0,0,w,h);
  let seed=527;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=1;i<=Math.min(460,w*h/650);i++){
    c.fillStyle=i%7?'#92ccde55':'#ffecc995';c.fillRect(random()*w,random()*h,i%7?1:1.6,1.4);
  }
  c.lineJoin=c.lineCap='round';
  function path(color,width,dash=[]){c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.beginPath()}
  function finish(){c.stroke();c.setLineDash([])}
  path('#8fbac960',1.2);
  for(const q of ref)c.lineTo(...project(q));
  finish();
  let [sx,sy]=project(ship);
  const [ex,ey]=project(earth),[mx,my]=project(moon);
  path(gold,2.6);
  if(paths)paths.draw(c,historyPath,0,x,y,scale,w,h,sx,sy);
  else for(const q of history)c.lineTo(...project(plane(q.x,q.y,q.z)));
  c.lineTo(sx,sy);finish();
  if(data){
    path(p.stale?'#97dfef88':blue,2.2,[6,5]);c.moveTo(sx,sy);
    if(paths)paths.draw(c,predictionPath,p.index/7,x,y,scale,w,h,sx,sy);
    else for(let i=p.index;i<data.length;i+=7){
      const dest=project(plane(data[i+1],data[i+2],data[i+3]));
      if(scale>10000){
        // Hermite endpoint velocities become the control points of a cubic.
        const t=(data[i]-(i===p.index?frame.flight.t:data[i-7]))/3;
        const q=i===p.index?frame.ship:data.subarray(i-6,i);
        c.bezierCurveTo(...project(plane(q[0]+q[3]*t,q[1]+q[4]*t,q[2]+q[5]*t)),
          ...project(plane(data[i+1]-data[i+4]*t,data[i+2]-data[i+5]*t,data[i+3]-data[i+6]*t)),...dest);
      }else c.lineTo(...dest);
    }
    finish();
  }
  const r=probe?clamp(Math.hypot(x-sx,y-sy)*.35,3,short?10:19):short?11:clamp(scale*.00465,18,50);
  if(x>=-r*5&&x<=w+5*r&&y>=-5*r&&y<=h+5*r)sun(c,x,y,r);
  const joined=Math.hypot(ex-mx,ey-my)<38,near=Math.hypot(ex-sx,ey-sy)<64;
  function planet(a,b){
    circle(c,a,b,11,'#61d7fc27');circle(c,a,b,7.5,'#a8eee6');circle(c,a,b,6.4,'#329acc');
    circle(c,a-2,b-2,3.4,'#92d4a3');circle(c,a+2,b+2,2.3,'#98d9a1');
  }
  if(!joined)circle(c,mx,my,4,'#d9d6cb');
  if(!probe&&!near)planet(ex,ey);
  function label(a,b,name,color,dir,off=0,icon=false){
    if(a<0||a>w||b<0||b>h)return;
    c.font='bold '+(short?12:14)+'px system-ui';
    const width=c.measureText(name).width;
    const offset=(a<w/2?1:-1)*(width/2+(icon?43:24));
    let tx=clamp(a+offset,width/2+7,w-width/2-7);
    const ty=clamp(b+dir*off,top+5,bottom-4);
    if(short&&Math.abs(tx-x)<width/2+r+5&&Math.abs(ty-y)<r+10){
      const alternate=a-offset;
      if(alternate>width/2+7&&alternate<w-width/2-7)tx=alternate;
    }
    const end=tx+(a<tx?-1:1)*(width/2+(icon?14:3));
    path(color+'99',1);c.moveTo(a,b);c.lineTo(end,ty);finish();
    if(icon)planet(end,ty);
    c.textAlign='center';c.textBaseline='middle';c.lineWidth=4;c.strokeStyle='#0c1e34';c.strokeText(name,tx,ty);
    c.fillStyle=color;c.fillText(name,tx,ty);
  }
  const turn=p.curve?.turn;
  if(turn&&turn.t>data[p.index-7]){
    const [a,b]=project(plane(...turn.position));
    circle(c,a,b,4,blue);
    if(Math.hypot(a-sx,b-sy)>85&&!short)label(a,b,turn.peri?'預測近日':'預測遠日',blue,1,21);
  }
  if(!short&&Math.hypot(x-sx,y-sy)>80){
    c.font='bold 13px system-ui';c.textAlign='center';c.fillStyle='#ffdb98';c.fillText('太陽',x,y+r+19);
  }
  if(probe&&Math.hypot(sx-x,sy-y)<r+20&&sx>=0&&sx<=w&&sy>=0&&sy<=h){
    const tx=sx+(sx<w/2?1:-1)*42;
    path(ink,1);c.moveTo(sx,sy);c.lineTo(tx,sy);finish();
    circle(c,sx,sy,2,ink);sx=tx;
  }
  const dir=sy<(top+bottom)/2?1:-1;
  if(!probe)label(ex,ey,joined?'地月':'地球',blue,near?-dir:1,near?20:16,near);
  if(!joined)label(mx,my,'月球',ink,-dir,18);
  label(sx,sy,probe?'探測器':'飛船',ink,dir,short?14:25);
  if(probe){
    const axis=plane(...frame.shield),a=Math.atan2(-axis[1],axis[0]);
    path('#ffd179',3);c.arc(sx,sy,14,a-.8,a+.8);finish();
  }
  circle(c,sx,sy,13,'#fff9cc25');circle(c,sx,sy,8,'#11263b');
  c.save();c.translate(sx,sy);
  const v=plane(...frame.ship.slice(3));c.rotate(Math.atan2(-v[1],v[0]));
  c.fillStyle=ink;c.beginPath();c.moveTo(10,0);c.lineTo(-7,6);c.lineTo(-4,0);c.lineTo(-7,-6);c.fill();c.restore();
  c.font=(short?11:12)+'px system-ui';c.textAlign='left';c.textBaseline='middle';
  const bar=10**Math.floor(Math.log10(clamp(w-255,20,92)/scale)),length=bar*scale;
  c.fillStyle='#b3cfd9';
  c.fillText(short?'圖示放大':'黃道面俯視 · 圖示已放大',36,h-33);
  const bx=short?90:181;
  path('#b3cfd9',1);c.moveTo(bx,h-33);c.lineTo(bx+length,h-33);finish();
  c.fillText(Number(bar.toPrecision(1))+' AU',bx+6+length,h-32);
  const line=(a,col,dash,title)=>{path(col,2,dash);c.moveTo(a,h-14);c.lineTo(a+18,h-14);finish();c.fillStyle=ink;c.fillText(title,a+23,h-14)};
  const tiny=data&&Math.hypot(data.at(-6)-frame.ship[0],data.at(-5)-frame.ship[1],data.at(-4)-frame.ship[2])*scale/AU<15;
  line(36,gold,[],'實際');line(94,blue,[4,3],probe?(p.suspended?'推進中 · 暫停預測':frame.flight.ended?'已結束':data?'關機預測 · 不計熱損毀':p.failed?'短程預測暫缺':'預測中…'):tiny&&!p.stop?'關機預測 · 放大飛船查看':'若關機 · '+status(p,frame.flight));
  return scale;
}

export function installSolar(d,api){
  const {controller}=api,canvas=d.solarCanvas,label=d.cameraSurface.getAttribute('aria-label');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const original=()=>({zoom:1,reduced:reduced.matches});
  let view=original(),active=false,dirty=false,queue,reference,reset,blocked=false;
  let scale=1,last=-Infinity,time,version,draws=0,cost=[],motion=0,lit,guided,maneuver,fuel;
  function allowed(f){
    if(!f?.lunar){blocked=false;return false;}
    const height=f.moon.surface?.height??f.moon.height;
    if(height>1200)blocked=false;
    if(f.lunar.handoff==='manual'&&height<=RocketLunar.approachHeight)blocked=true;
    return !blocked&&f.lunar.handoff!=='auto'&&!f.lunar.entry&&f.capsule.detached&&f.eci?.every(Number.isFinite)&&
      controller.lunarTable&&controller.state.phase!=='ended'&&!api.unavailable()&&
      !RocketRuntime.separationPlayback(f).active&&f.t<RocketLunar.flightLimit(f);
  }
  function close(){
    if(!active)return;
    active=false;queue.stop();reference=null;reset=null;
    api.cover(false);api.cancel();api.restore();
    d.stage.classList.remove('solar-open');canvas.hidden=d.solarSummary.hidden=d.solarDetails.hidden=true;
    canvas.width=canvas.height=1;d.cameraSurface.setAttribute('aria-label',label);
  }
  function open(){
    api.cancel();view=original();dirty=active=true;motion=0;last=-Infinity;
    queue=predictor(controller);reference=[];
    try{
      for(let t=0;t<=RocketCelestial.MAX_TIME;t+=DAY){
        const sun=controller.lunarTable.body(t,1);reference.push(plane(-sun[0],-sun[1],-sun[2]));
      }
      tick(performance.now());
      if(!active)return;
      d.stage.classList.add('solar-open');canvas.hidden=d.solarSummary.hidden=d.solarDetails.hidden=false;
      d.cameraSurface.setAttribute('aria-label','日心圖。拖動或方向鍵平移，雙指或加減鍵縮放，Home 回正。');
      api.cover(true);
    }catch{close()}
  }
  function transform(factor,from,to){
    if(reset){view.camera=view.projection;reset=null;}
    const r=d.stage.getBoundingClientRect();
    const zoom=clamp(view.zoom*factor,.25,4096),ratio=zoom/view.zoom;
    const {a,b,k}=view.camera||view.projection,cx=r.left+r.width/2,cy=r.top+r.height/2;
    view.camera={a:a+(from.x-cx)/k-(to.x-cx)/(k*ratio),
      b:b-(from.y-cy)/k+(to.y-cy)/(k*ratio),k:k*ratio};
    view.zoom=zoom;dirty=true;return true;
  }
  function tick(now){
    if(!active||document.hidden||now<last)return;
    const f=controller.state.flight;
    if(!allowed(f)){close();if(blocked)api.approach();return;}
    if(f.controls.lit!==lit||f.lunar.guided!==guided||f.lunar.maneuver!==maneuver||fuel!==(f.service?.fuel??f.capsule.fuel)){
      dirty=true;lit=f.controls.lit;guided=f.lunar.guided;maneuver=f.lunar.maneuver;fuel=f.service?.fuel??f.capsule.fuel;
    }
    if(!dirty&&!reset&&time===f.t&&version===queue.revision&&!queue.busy)return;
    const start=performance.now();
    const w=d.stage.clientWidth,h=d.stage.clientHeight;
    const ratio=Math.min(1.5,devicePixelRatio,Math.sqrt(2500000/(w*h)));
    const width=Math.floor(w*ratio),height=Math.floor(h*ratio);
    if(width!==canvas.width||height!==canvas.height){canvas.width=width;canvas.height=height;dirty=true;}
    const frame=solarFrame(f,controller.lunarTable,RocketLunar,RocketCelestial);
    frame.flight=f;
    const p=queue.update(f,frame,scale);
    if(!dirty&&!reset&&time===f.t&&version===p.revision)return;
    const blend=reset?clamp(1-(now-reset.t)/250,0,1)**3:1;
    if(!blend){reset=null;view=original();}
    const c=canvas.getContext('2d',{alpha:false});c.setTransform(ratio,0,0,ratio,0,0);
    const top=d.stageViews.hidden?0:d.stageViews.offsetTop+d.stageViews.offsetHeight;
    d.solarSummary.style.top=top+5+'px';
    scale=paint(c,w,h,reference,frame,RocketLunar.solarTrail(f)||[],p,view,top+(f.departure?.readings||h-top<295?28:57),blend);
    const o=frame.orbit;
    if(Math.abs(o.radial)>.55)motion=Math.sign(o.radial);else if(Math.abs(o.radial)<.45)motion=0;
    const direction=motion<0?'靠近太陽':motion>0?'遠離太陽':'距離變化很小';
    const summary='距日 '+au(o.r)+'　日心速率 '+(o.speed/1000).toFixed(2)+' km/s';
    const write=(el,value)=>{if(el.textContent!==value)el.textContent=value};
    write(d.solarRange,summary);write(d.solarDirection,direction);
    const estimate=m=>m==null?'—':au(m);
    write(d.solarText,summary+'\n'+Math.round(o.r/1000).toLocaleString('en-US')+' km · 1 AU 約 1.496 億公里\n'+
      direction+' · 徑向速度 '+(o.radial>0?'+':'')+o.radial.toFixed(1)+' m/s\n近日點 '+estimate(o.peri)+'　遠日點 '+estimate(o.apo)+
      '\n週期 '+(o.period?duration(o.period):'—（無可靠閉合軌道）')+' · 瞬時估算，受地球和月球引力影響\n'+
      '實線為實際航跡，虛線為關機滑行 · '+status(p,f)+'\n星曆餘下 '+duration(RocketLunar.flightLimit(f)-f.t)+
      '。黃道面投影交叉不代表相遇，轉向仍跟隨原參考系。'+(o.r<.1*AU?'未模擬近太陽熱效應。':''));
    d.resetView.hidden=!view.camera;d.resetView.dataset.returning=String(!!reset);
    // Keep the fractional frame remainder on displays that do not divide
    // evenly into 30 Hz. Never catch up a backlog after a pause.
    draws++;dirty=view.settling;last=Math.max(last+1000/30,now+1000/60);time=f.t;version=p.revision;
    cost.push(performance.now()-start);if(cost.length>1800)cost.shift();
  }
  new ResizeObserver(()=>{dirty=true}).observe(d.stage);
  document.addEventListener('visibilitychange',()=>{if(active){queue.stop();dirty=true;}});
  return {open,close,allowed,tick,transform,get active(){return active},get low(){return blocked},
    pan:(x,y)=>transform(1,{x:0,y:0},{x,y}),
    zoom(value){if(value===undefined)return view.zoom;const r=d.stage.getBoundingClientRect(),a={x:r.left+r.width/2,y:r.top+r.height/2};return transform(value/view.zoom,a,a)},
    home(){if(reduced.matches){view=original();dirty=true;}else reset={t:performance.now()}},
    diagnostics:()=>({active,draws,scale,view,bytes:canvas.width*canvas.height*4,p95:cost.slice().sort((a,b)=>a-b)[Math.floor(cost.length*.95)],...queue?.diagnostics()})};
}
