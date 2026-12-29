import {plane} from './solar-state.js';

// Blocks store projected bounds in AU, including cubic control points. Zoom
// and pan only visit blocks crossing the screen. History is append-only.
export function arcs(){
  let actual,coast;
  function series(src,future){
    let s=future?coast:actual;
    if(s?.source!==src){
      s={source:src,parts:[],count:0};
      if(future)coast=s;else actual=s;
    }
    const count=future?src.length/7:src.length;
    for(let i=s.count;i<count;i++){
      const j=7*i,q=future?plane(src[j+1],src[j+2],src[j+3]):plane(src[i].x,src[i].y,src[i].z);
      if(i){
        const prev=s.last;
        let a=prev,b=q;
        if(future){
          const dt=(src[j]-src[j-7])/3;
          const v=plane(src[j-3],src[j-2],src[j-1]),u=plane(src[j+4],src[j+5],src[j+6]);
          a=[prev[0]+dt*v[0],prev[1]+dt*v[1]];b=[q[0]-dt*u[0],q[1]-dt*u[1]];
        }
        if((i-1)%32===0)s.parts.push({lo:[Infinity,Infinity],hi:[-Infinity,-Infinity],segments:[]});
        const block=s.parts.at(-1);
        for(let n=0;n<2;n++){
          block.lo[n]=Math.min(block.lo[n],prev[n],q[n],a[n],b[n]);
          block.hi[n]=Math.max(block.hi[n],prev[n],q[n],a[n],b[n]);
        }
        block.segments.push({i,prev,a,b,q});
        block.end=i;
      }
      s.last=q;
    }
    s.count=count;
    return s;
  }
  function fit(s,from,lo,hi){
    for(const block of s.parts){
      if(block.end<from)continue;
      for(let n=0;n<2;n++){lo[n]=Math.min(lo[n],block.lo[n]);hi[n]=Math.max(hi[n],block.hi[n]);}
    }
  }
  function draw(c,s,from,x,y,k,w,h,sx,sy){
    const future=from>0,curved=future&&k>10000;
    let pen=false,ax,ay;
    for(const block of s.parts){
      if(block.end<from)continue;
      if(x+block.lo[0]*k>w+3||x+block.hi[0]*k< -3||y-block.lo[1]*k< -3||y-block.hi[1]*k>h+3){pen=false;continue;}
      for(const {i,prev,a,b,q} of block.segments){
        if(i<from)continue;
        if(!pen){
          ax=i===from?sx:x+k*prev[0];ay=i===from?sy:y-k*prev[1];
          c.moveTo(ax,ay);pen=true;
        }
        const bx=x+k*q[0],by=y-k*q[1];
        if(curved&&i!==from)c.bezierCurveTo(x+k*a[0],y-k*a[1],x+k*b[0],y-k*b[1],bx,by);
        else if(Math.abs(bx-ax)+Math.abs(by-ay)<.8&&i!==s.count-1)continue;
        else c.lineTo(bx,by);
        ax=bx;ay=by;
      }
    }
    if(!future&&s.last){
      if(!pen)c.moveTo(x+k*s.last[0],y-k*s.last[1]);
      c.lineTo(sx,sy);
    }
  }
  return {series,fit,draw};
}
