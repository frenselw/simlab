import './celestial.js';
import {coast,slice} from './solar-forecast.js';

let table,task;
const channel=new MessageChannel();
channel.port1.onmessage=({data:id})=>{
  if(!task||task.id!==id)return;
  const result=slice(task.gen,4);
  if(result){
    self.postMessage({id,...result},[result.data.buffer]);
    if(result.done)task=null;
    return; // wait until the display has consumed this batch
  }
  if(performance.now()-task.progress>400){
    task.progress=performance.now();
    self.postMessage({id,progress:true});
  }
  channel.port2.postMessage(id);
};
self.onmessage=({data:{id,bytes,job,cancel}})=>{
  if(bytes)table=self.RocketCelestial.ephemeris(bytes);
  if(cancel){task=null;return;}
  if(job)task={id,gen:coast(job,table,self.RocketCelestial),progress:performance.now()};
  channel.port2.postMessage(id);
};
