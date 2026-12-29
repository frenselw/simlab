import {AU} from './solar-state.js';
export const radius=695700000;
const sigma=5.670374419e-8,rad=Math.PI/180;
export function irradiance(r,offset,visible=1){
  const rho=Math.asin(Math.min(1,radius/r)),theta=Math.abs(offset)*rad;
  const x=Math.min(1,Math.max(0,(theta-14*rad+rho)/(2*rho)));
  const flux=1361*(AU/r)**2*visible;
  return {flux,rho,exposed:x*x*(3-2*x),cos:Math.max(0,Math.cos(theta))};
}
// Incoming rays confined to the cone of the solar disc. Count the union
// of foreground silhouettes once, with a first-hit distance for every ray.
export function visibility(C,axis,r,bodies){
  const s=radius/r;
  const candidates=bodies.filter(([v,a])=>{
    const z=C.dot(v,axis);
    return z>0&&z-a<r&&C.norm(C.cross(v,axis))<=a+(z+a)*s/Math.sqrt(1-s*s);
  });
  if(!candidates.length)return 1;
  const u=C.unit(C.cross(axis,Math.abs(axis[2])<.9?[0,0,1]:[0,1,0])),v=C.cross(axis,u);
  let blocked=0;
  for(let i=0;i<256;i++){
    const t=i*2.39996323,p=s*Math.sqrt((i+.5)/256),z=Math.sqrt(1-p*p);
    const ray=axis.map((a,j)=>a*z+p*(u[j]*Math.cos(t)+v[j]*Math.sin(t)));
    const distance=r*z-Math.sqrt(Math.max(0,radius**2-(r*p)**2));
    if(candidates.some(([w,a])=>{
      const h=C.dot(w,ray),d=a*a-C.norm(C.cross(w,ray))**2;
      return h>0&&d>=0&&h-Math.sqrt(d)<distance;
    }))blocked++;
  }
  return 1-blocked/256;
}
function dose(a,b,h){
  if(a<=0&&b<=0)return 0;
  if(a>=0&&b>=0)return h*(a+b)/2;
  return h*Math.max(a,b)**2/(2*Math.abs(a-b));
}
// Coupled implicit heat balance. Average radiation at both endpoints for
// short steps, falling back to backward Euler for stiff hot shields.
export function heat(f,light,h){
  const {flux,exposed,cos}=light;
  const a=18000/h,b=70000/h,g=.12,k=.85*sigma,l=.375*sigma;
  const w=4*k*f.shield**3>a?1:.5;
  let x=f.shield,y=f.bus;
  for(let n=0;n<8;n++){
    const q=g*(w*(x-y)+(1-w)*(f.shield-f.bus));
    const F=a*(x-f.shield)+q+k*(w*x**4+(1-w)*f.shield**4)-.25*flux*cos;
    const G=b*(y-f.bus)-q+l*(w*y**4+(1-w)*f.bus**4)-60-.16*flux*exposed;
    const A=a+w*(g+4*k*x**3),B=b+w*(g+4*l*y**3),D=A*B-(w*g)**2;
    const dx=(F*B+G*w*g)/D,dy=(G*A+F*w*g)/D;
    x-=dx;y-=dy;
    if(Math.max(Math.abs(dx),Math.abs(dy))<1e-7)
      return {shield:x,bus:y,sd:f.sd+dose(f.shield-1410,x-1410,h),bd:f.bd+dose(f.bus-365,y-365,h)};
  }
  if(h<1e-5)throw Error('Thermal convergence');
  return heat(heat(f,light,h/2),light,h/2);
}
