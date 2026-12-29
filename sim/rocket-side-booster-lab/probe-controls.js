const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
export function gestures(ui,f,act,view,dirty,signal){
  const on=(el,type,fn)=>el.addEventListener(type,fn,{signal});
  const pointers=new Map(),surface=ui.surface;
  let gesture,repeat,drag,tape;
  function release(){
    clearInterval(repeat);repeat=null;drag=null;tape=null;pointers.clear();gesture=null;
  }
  on(window,'blur',release);on(window,'resize',release);on(document,'visibilitychange',release);
  signal.addEventListener('abort',release);
  for(const b of ui.dock.querySelectorAll('[data-step]')){
    const n=Number(b.dataset.step),step=()=>b.dataset.axis==='tilt'?act('angle',Math.round(f.target)+n):
      act('throttle',clamp(Math.round(f.throttle*100)+n,0,100)/100);
    on(b,'pointerdown',e=>{
      if(!e.isPrimary||e.button||b.disabled)return;
      b.setPointerCapture(e.pointerId);release();
      const press=drag={button:b,id:e.pointerId};
      repeat=setTimeout(()=>{
        press.held=true;step();
        if(press===drag)repeat=setInterval(step,90);
      },320);
    });
    on(b,'pointermove',e=>{
      if(drag?.button!==b||drag.id!==e.pointerId)return;
      const r=b.getBoundingClientRect();
      if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)release();
    });
    on(b,'pointerup',e=>{
      if(drag?.button!==b||drag.id!==e.pointerId)return;
      if(!drag.held)step();
      release();
    });
    for(const type of ['pointercancel','lostpointercapture'])on(b,type,release);
    on(b,'click',e=>{if(!e.detail)step()});
  }
  on(ui.tape,'pointerdown',e=>{
    if(!e.isPrimary||e.button||ui.tape.disabled)return;
    release();
    ui.tape.setPointerCapture(e.pointerId);
    tape={x:e.clientX,start:f.target,id:e.pointerId,dragged:false};
  });
  on(ui.tape,'pointermove',e=>{
    if(!tape||tape.id!==e.pointerId||!ui.tape.hasPointerCapture(e.pointerId))return;
    const dx=tape.x-e.clientX;
    if(!tape.dragged&&Math.abs(dx)<=5)return;
    tape.dragged=true;
    act('angle',Math.round(tape.start+dx*.7));
  });
  on(ui.tape,'click',e=>{
    if(!e.detail||tape&&!tape.dragged&&Math.abs(tape.x-e.clientX)<=5)ui.editAngle();
    tape=null;
  });
  on(ui.tape,'pointercancel',release);
  on(ui.tape,'keydown',e=>{
    const delta={ArrowLeft:-1,ArrowRight:1,PageDown:-10,PageUp:10}[e.key];
    if(delta){e.preventDefault();act('angle',Math.round(f.target)+delta);}
  });
  on(ui.thrust,'input',()=>act('throttle',+ui.thrust.value/100));
  const midpoint=()=>{
    const [a,b=a]=pointers.values();
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};
  };
  function transform(scale,dx,dy,x=0,y=0){

    if(view.map&&view.graph.projection){
      const p=view.graph.camera||view.graph.projection;
      const zoom=clamp(view.graph.zoom*scale,.25,4096),k=p.k*zoom/view.graph.zoom;
      view.graph.camera={k,a:p.a+(x-dx)/p.k-x/k,b:p.b-(y-dy)/p.k+y/k};
      view.graph.zoom=zoom;
    }else{
      view.zoom=clamp(view.zoom*scale,.5,1.78);
      view.yaw=(view.yaw+dx*.008)%(2*Math.PI);
      view.pitch=(view.pitch-dy*.008)%(2*Math.PI);
    }
    view.reset=null;dirty();
  }
  on(surface,'pointerdown',e=>{
    if(e.button||pointers.size===2)return;
    surface.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});gesture=midpoint();
  });
  on(surface,'pointermove',e=>{
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const next=midpoint(),r=surface.getBoundingClientRect();
    transform(gesture.d>2?next.d/gesture.d:1,next.x-gesture.x,next.y-gesture.y,next.x-r.left-r.width/2,next.y-r.top-r.height/2);
    gesture=next;
  });
  on(surface,'lostpointercapture',e=>{
    pointers.delete(e.pointerId);gesture=pointers.size?midpoint():null;
  });
  on(surface,'wheel',e=>{
    e.preventDefault();const r=surface.getBoundingClientRect();
    transform(Math.exp(-e.deltaY*.0015),0,0,e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);
  });
  on(surface,'keydown',e=>{
    if(e.key==='Home')ui.center.click();
    const args={'+':[1.2,0,0],'=':[1.2,0,0],'-':[1/1.2,0,0],ArrowUp:[1,0,-16],ArrowDown:[1,0,16],ArrowLeft:[1,-16,0],ArrowRight:[1,16,0]}[e.key];
    if(args){e.preventDefault();transform(...args);}
  });
  return release;
}
