import {AU,snapshot,joinIndex} from './solar-state.js';
import {coast,slice} from './solar-forecast.js';

// The lifetime of this queue is one visible map. Only the last job can publish.
export function predictor(controller){
  let worker,job,curve,serial=0,busy=false,failed=false,gen,deadline,started,first,elapsed;
  let config,fuel,maneuver,guided,previous,revision=0,requests=0;
  function stop(){
    worker?.terminate();worker=job=curve=gen=previous=null;busy=false;serial++;
  }
  function fallback(){
    worker?.terminate();worker=null;failed=true;revision++;
    if(!job)return;
    job.end=Math.min(job.end,job.start+10800);
    gen=coast(job,controller.lunarTable,RocketCelestial);
    deadline=performance.now()+2000;
  }
  function accept(result){
    if(!result?.data?.length||result.data.length%7||!result.data.every(Number.isFinite))throw Error('Invalid coast');
    if(job.kind==='probe'){
      const a=result.data;
      if(a.length>4096*7||a[0]!==job.start||a.at(-7)>job.end+.001)throw Error('Invalid probe arc');
      for(let i=7;i<a.length;i+=7)if(a[i]<=a[i-7])throw Error('Invalid sample time');
    }
    if(!first)first=performance.now()-started;
    curve=result;previous=null;revision++;
    if(result.done){elapsed=performance.now()-started;busy=false;gen=null;}
    else worker?.postMessage({id:serial});
  }
  function start(f,now){
    const probe=f.kind==='probe';
    job=probe?{kind:'probe',mission:f.id,q:f.q.slice(),epoch:f.epoch,start:f.t,end:f.end,limit:f.end,deep:true,burning:f.lit}:snapshot(f,RocketLunar);serial++;requests++;
    if(probe){maneuver=f.revision;fuel=f.fuel;}
    else{maneuver=f.lunar.maneuver;config=f.service?.key;fuel=f.service?.fuel??f.capsule.fuel;guided=f.lunar.guided;}
    curve=null;revision++;started=now;first=elapsed=null;busy=true;deadline=now+2000;
    if(failed){fallback();return;}
    try{
      let bytes;
      if(!worker){
        bytes=controller.lunarBytes.slice().buffer;
        const w=new Worker(new URL('./solar-worker.js',import.meta.url),{type:'module'});
        worker=w;
        w.onmessage=({data})=>{
          if(w!==worker||data.id!==serial||!busy)return;
          if(!data.progress&&data.data?.at(-7)>(curve?.data?.at(-7)??-Infinity))deadline=performance.now()+2000;
          if(!data.progress)try{accept(data)}catch{fallback()}
        };
        w.onerror=w.onmessageerror=e=>{e.preventDefault();if(w===worker)fallback()};
      }
      worker.postMessage({job,id:serial,bytes},bytes?[bytes]:[]);
    }catch{fallback()}
  }
  function update(f,frame,scale){
    const probe=f.kind==='probe',now=performance.now(),burning=probe?f.lit:!!(f.controls.lit||f.lunar.braking);
    if(busy&&(now>deadline||!failed&&now-started>8000)){
      if(!failed)fallback();else{gen=null;busy=false;revision++;}
    }
    if(failed&&controller.running&&f.departure?.stage==='cruise'&&RocketLunar.warpLimit(f)>21600){
      if(job){stop();revision++;}
      return {curve:null,index:-1,busy:false,failed,suspended:true,revision,remaining:0};
    }
    if(gen)try{const result=slice(gen,probe||f.departure ? .45 : 1);if(result)accept(result)}
    catch{busy=false;gen=null;curve=null;revision++;}
    let index=curve?joinIndex(curve.data,f.t,frame.ship,Math.min(job.deep?10000:1000,AU/scale)):-1;
    const moved=job&&job.start!==f.t;
    const changed=probe?!job||job.mission!==f.id||maneuver!==f.revision||!burning&&fuel!==f.fuel:!job||job.burning!==burning||maneuver!==f.lunar.maneuver||guided!==f.lunar.guided||config!==f.service?.key||!burning&&fuel!==(f.service?.fuel??f.capsule.fuel);
    const atLimit=probe?f.t>=f.end:curve?.stop==='surface'&&f.moon.height<=3000||
      curve?.stop==='air'&&f.orbit.height<=120000||curve?.stop==='sun'&&frame.orbit.r<=AU*.1;
    const refresh=moved&&!atLimit&&(burning?now-started>=200&&(!busy||curve):
      !busy&&curve&&(index<0||!curve.stop&&job.end-f.t<(job.end-job.start)/4||
      !job.deep&&f.moon.height>8e7&&f.orbit.height>2e7));
    if(changed||refresh){
      previous=!probe&&!changed&&burning&&index>0&&now-started<=300?{curve,started}:null;
      start(f,now);index=-1;
    }
    if(previous&&now-previous.started>300){previous=null;revision++;}
    if(previous)index=joinIndex(previous.curve.data,f.t,frame.ship,Math.min(job.deep?10000:1000,AU/scale));
    const stale=burning&&(moved||!!previous);
    if(stale&&(probe||now-started>300))index=-1;
    const visible=index>0?(curve||previous?.curve):null;
    return {curve:visible,index,stale,busy,failed,revision,stop:curve?.stop,
      remaining:visible?visible.data.at(-7)-f.t:0};
  }
  return {update,stop,get revision(){return revision},get busy(){return busy},
    diagnostics:()=>({worker:!!worker,busy,failed,requests,first,elapsed,points:(curve?.data.length||0)/7})};
}
