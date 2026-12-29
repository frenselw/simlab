import {AU,DAY,relative} from './solar-state.js';

// Unpowered motion only. Never advance a Controller or its live ephemeris clock.
export function* coast(job,table,C){
  const {start,epoch,end}=job,probe=job.kind==='probe';
  const surface=probe?695700000+.001:.1*AU;
  let q=job.q.slice(),t=start,met=job.met,stop='',stride=1,points=[],last=-Infinity;
  let nextReport=start+(job.burning?90:job.deep?43200:1800),turn=null;
  const derivative=(time,state)=>[...state.slice(3),...C.gravity(table,epoch+time,state.slice(0,3))];
  function distances(time,state){
    const moon=table.body(epoch+time,0),sun=table.body(epoch+time,1);
    const [x,y,z]=state;
    return [Math.hypot(x,y,z)-6371000,Math.hypot(x-moon[0],y-moon[1],z-moon[2])-C.MOON_RADIUS,
      Math.hypot(x-sun[0],y-sun[1],z-sun[2])];
  }
  function record(){
    if(last===t)return;
    if(points.length>=4096){
      points=points.filter((_,i)=>i<256||i%2===0);stride*=2;
    }
    const v=relative(q,table.body(epoch+t,1));
    points.push([t,...v]);last=t;
  }
  const radial=(time,state)=>{
    const [x,y,z,u,v,w]=relative(state,table.body(epoch+time,1));
    return x*u+y*v+z*w;
  };
  const reason=([earth,moon,sun])=>probe&&(earth+6371000<=2e7||moon+C.MOON_RADIUS<=8e7)?'encounter':earth<=120000?'air':moon<=3000?'surface':
    sun<=surface?'sun':job.flyby&&met&&moon>8e7?'flyby':'';
  function result(done){
    const data=new Float64Array(points.length*7);
    points.forEach((p,i)=>data.set(p,i*7));
    return {data,turn,done,stop:stop||(done&&end>=job.limit?'end':'')};
  }
  let dist=distances(t,q),sign=radial(t,q);
  record();
  while(t<end-1e-7){
    stop=reason(dist);
    if(stop)break;
    if(dist[1]<=8e7)met=true;
    const near=dist[1]<8e7;
    // Keep low passes shorter than the local contact geometry. A near-graze
    // is checked at its minimum too, even when both endpoints are above it.
    const dt=Math.min(end-t,dist[0]<14e6?2:dist[1]<1e5?5:near?15:probe?Math.min(60,.03*dist[2]/Math.max(1,C.norm(q.slice(3))+32000)):120);
    const at=h=>C.rk4(derivative,t,q,h);
    let h=dt,next=at(h),d=distances(t+h,next);
    stop=reason(d);
    if(probe&&!stop&&sign<0&&radial(t+h,next)>=0&&dist[2]<surface*1.1){
      let a=0,b=h;
      for(let i=0;i<30;i++){
        const m=(a+b)/2;
        if(radial(t+m,at(m))<0)a=m;else b=m;
      }
      stop=reason(distances(t+b,at(b)));
      if(stop)h=b;
    }
    if(!stop&&(dist[0]<220000||dist[1]<53000)){
      const k=dist[0]<220000?0:1;
      let left=0,right=h;
      // Only minimise within a step that can physically touch the boundary.
      const margin=dist[k]-(k?3000:120000);
      if(margin<(C.norm(q.slice(3))+2500)*dt){
        for(let n=0;n<14;n++){
          const a=(2*left+right)/3,b=(left+2*right)/3;
          if(distances(t+a,at(a))[k]<distances(t+b,at(b))[k])right=b;else left=a;
        }
        const mid=(left+right)/2;
        stop=reason(distances(t+mid,at(mid)));
        if(stop)h=mid;
      }
    }
    if(stop){
      let lo=0;
      for(let j=0;j<22;j++){
        const mid=(lo+h)/2;
        if(reason(distances(t+mid,at(mid))))h=mid;else lo=mid;
      }
      next=at(h);d=distances(t+h,next);
    }
    const after=radial(t+h,next);
    if(!turn&&job.deep&&dist[0]>2e7&&!near&&(probe?sign<0&&after>=0&&d[2]<.1*AU:sign*after<0)){
      let a=0,b=h;
      for(let i=0;i<20;i++){
        const mid=(a+b)/2;
        if(sign*radial(t+mid,at(mid))>0)a=mid;else b=mid;
      }
      turn={t:t+b,peri:sign<0,position:relative(at(b),table.body(epoch+t+b,1))};
    }
    sign=after;t+=h;q=next;dist=d;
    if(stop)break;
    if(t-last>=stride*(near?45:dist[0]<2e7?20:probe?600:1800))record();
    if(t>=nextReport&&t<end){
      record();yield result(false);
      nextReport=t<start+DAY?start+DAY:t<start+10*DAY?start+10*DAY:Infinity;
    }else yield null;
  }
  record();
  return result(true);
}

export function slice(gen,ms){
  const until=performance.now()+ms;
  for(let i=0;i<48;i++){
    const next=gen.next();
    if(next.value||next.done)return next.value;
    if(performance.now()>=until)break;
  }
  return null;
}
