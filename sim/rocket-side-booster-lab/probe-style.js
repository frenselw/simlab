export default `
#app.probing>:not(#probe){display:none!important}
#probe{--bar:calc(48px + env(safe-area-inset-top));position:absolute;inset:0;display:flex;flex-direction:column;color:#15454a;font:600 14px/1.3 system-ui,sans-serif;background:#071028;isolation:isolate;font-variant-numeric:tabular-nums}
#probe [hidden]{display:none!important}
#probe button{min-height:44px;min-width:44px;padding:4px 9px;margin:0;font:inherit;border:1px solid #a5c5ba;color:#16494a;background:#fffef5;border-radius:13px;box-shadow:none;white-space:nowrap;touch-action:manipulation}
#probe button:disabled{opacity:.56}
#probe button:not(#pHud):active{transform:translateY(1px)}
#probe .green,#probe .gold{background:#17645e;color:#fffdf4;border-color:#114e49}
#probe .gold{background:linear-gradient(#ffdd88,#ffc152);border-color:#cf8e2d;color:#50300e;box-shadow:0 2px #b97925}
#probe nav,#probe footer{flex:none;display:flex;align-items:center;gap:4px;background:linear-gradient(100deg,#fff8e4,#fffcf2 45%,#edf6ea);padding:env(safe-area-inset-top) max(6px,env(safe-area-inset-right)) 0 max(6px,env(safe-area-inset-left))}
#probe nav{height:var(--bar)}
#probe nav button{display:inline-flex;align-items:center;justify-content:center;gap:4px;padding:0 6px;background:transparent;border:0;position:static;font-size:14px;color:#164745}
#probe #pMap,#probe #pFocus{color:#1a675f}
#probe #pFocus[aria-pressed=true],#probe #pWarp[aria-expanded=true]{background:#caecda}
#probe #pWarp{position:relative;z-index:31;min-width:78px;padding:0 3px;font-variant-numeric:tabular-nums}
#probe #pShade{position:absolute;inset:0;z-index:30;touch-action:manipulation}
#probe #pWarpMenu{position:absolute;bottom:auto;width:min(300px,calc(100% - 12px));max-height:calc(100% - 60px - env(safe-area-inset-top) - env(safe-area-inset-bottom));background:#fffced;overscroll-behavior:contain}
#probe #pCap{position:sticky;top:-10px;background:#fffced;padding:4px 0;margin:0}
#probe #pWarpMenu button{padding:0;font-size:14px;border-radius:10px}
#probe #pWarpMenu button[aria-pressed=true]{background:#165755;color:#fffced}
#probe nav #pPlay:enabled{color:#905215;background:radial-gradient(circle at 15px 50%,#ffedbf 14px,transparent 15px),radial-gradient(circle at calc(100% - 15px) 50%,#ffedbf 14px,transparent 15px),linear-gradient(#ffedbf,#ffedbf) center/calc(100% - 30px) 29px no-repeat}
#probe #fullscreenButton{width:44px;display:grid;place-items:center}
#probe #fullscreenButton svg{width:21px;height:21px}
#pHud i{font-style:normal}
#pHud .hud-main{grid-template-columns:1.12fr 1.06fr 1fr}
#pHud .hud-main>span{grid-template-columns:auto minmax(0,88px);column-gap:4px}
#pHud .hud-main>span.probe-fuel{grid-template-columns:minmax(0,124px);padding-inline:4px 14px;gap:1px}
#pHud .tank-line{--tank:#17756c;height:4px}
#pHud [data-warm=true] b{color:#ffd477}
#pHud .hud-main b{font-size:clamp(15px,4.2vw,18px)}
#pHud .hud-guidance b{font-size:clamp(13px,3.6vw,16px)}
#pHud .hud-guidance b span{font-size:.73em}
@media(max-width:375px),(min-width:680px) and (max-width:800px),(min-width:1100px) and (max-width:1270px){
 #probe #pHud .hud-main>span:not(.probe-fuel){grid-template-columns:1fr;text-align:center}
 #probe #pHud .hud-main svg{display:none}
 #probe #pHud b{font-size:14px}
 #probe #pHud .hud-guidance b{font-size:13px}
}
#probe #pCenter svg{width:23px;height:23px}
#probe .field{flex:1;min-height:0;position:relative;overflow:hidden;color:#fff8df}
#probe canvas{width:100%;height:100%;display:block;pointer-events:none}
#pSurface{position:absolute;inset:0 32px;touch-action:none}
#probe #pCenter{position:absolute;bottom:3px;right:max(34px,env(safe-area-inset-right));background:#103339b8;color:white;font-size:24px;border:0;border-radius:50%}
#probe #pInfo{position:absolute;top:6px;left:14px;right:14px;text-align:center;pointer-events:none;text-shadow:0 1px 3px #061128,0 0 4px #061128;color:#ffdfa5;font-size:13px}
#probe #pClock{position:absolute;bottom:10px;left:max(12px,env(safe-area-inset-left));color:#fff7de;font-size:12px;pointer-events:none}
#probe .probe-console{display:contents}
#probe #pAlert{display:flex;gap:6px;align-items:center;justify-content:center;background:#842f21;color:white;padding:3px 8px;font-size:13px}
#pAlert strong{flex:1;max-width:490px}
#probe #pRescue{background:#ffda80;border-color:#f9ba50;color:#4b2d0e;font-size:15px;font-weight:700}
#probe #pAlert:not([hidden])+footer #pNext{font-size:14px}
#probe footer{position:relative;isolation:isolate;border-top:2px solid #d4b174;flex-direction:column;padding-block:7px max(7px,env(safe-area-inset-bottom));gap:6px}
#probe footer>div{width:min(100%,920px);display:flex;align-items:center;gap:6px;justify-content:center}
#probe #pNext,#probe #pMode{min-width:86px;font-size:16px;border-radius:15px}
#probe .setting{display:grid;line-height:1.15;text-align:left}
#probe .setting small{font-size:12px;color:#526962;font-weight:500}
#probe .setting b{font:700 18px/1.1 Arial,sans-serif;color:#154849}
#probe footer #pMsg{text-wrap:balance;font-size:13px;flex:1;text-align:left}
#probe footer #pDock{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px}
#probe .meter{display:flex;align-items:center;gap:3px}
#probe .meter button{border-radius:24px;padding:0;font-size:14px;background:#e1f3e9}
#probe #pIgnite{grid-column:2;grid-row:1/3;min-width:68px;font-size:17px;border-radius:22px;min-height:68px}
#probe #pIgnite[data-turning]{white-space:pre-line;padding-inline:3px;font-size:14px;line-height:1.15}
#probe .meter b{min-width:47px}
#probe #pTape,#probe #pThrust{flex:1;min-width:0;width:100%;height:44px;margin:0;touch-action:none;accent-color:#16756c}
#probe #pTape{color:white;border-radius:12px;background:repeating-linear-gradient(90deg,#add6c5 0 1px,transparent 1px 7px) center top 5px/7px 8px repeat-x,#143f42;padding-top:13px;position:relative}
#pTape:before{content:"";position:absolute;inset:0 auto auto 50%;border:6px solid transparent;border-top:10px solid #ffc666;transform:translateX(-50%)}
#probe dialog{width:min(420px,94%);max-height:90%;padding:18px;border:1px solid #a3bfb4;border-radius:20px;background:#fffbec;color:#174649;overflow:auto;margin:auto}
#probe dialog::backdrop{background:#03132199}
#probe dialog h2{margin:0 0 12px;font-size:19px}
#probe dialog label{display:block;margin:10px 0}
#probe dialog input{font:inherit;font-size:18px;width:95px;height:44px}
#probe dialog p{white-space:pre-line;line-height:1.65;margin:8px 0}
#probe dialog button{margin:4px}
#probe #pClose{position:sticky;bottom:0;display:block;margin:0 auto}
@media(min-width:720px),(min-width:480px) and (max-height:490px){
 #probe footer #pDock{grid-template-columns:1fr 1fr auto}
 #probe #pIgnite{grid-column:3;grid-row:1;min-height:44px}
}
@media(max-width:430px){
 #probe nav{gap:0;padding-inline:max(3px,env(safe-area-inset-left)) max(3px,env(safe-area-inset-right))}
 #probe nav button{padding-inline:3px;font-size:13px}
 #probe nav #pBack svg{display:none}
}
@media(max-width:370px){
 #probe #pMap svg{display:none}
 #probe #pWarp{min-width:72px}
 #probe button{padding-inline:6px;font-size:13px}
 #probe footer #pMsg{font-size:12px}
 #probe #pNext,#probe #pMode{min-width:68px;font-size:14px}
 #probe #pIgnite{min-width:54px}
 #probe .setting b{font-size:16px}
}
@media(max-height:490px){
 #probe footer{padding-block:2px calc(2px + env(safe-area-inset-bottom));gap:2px}
 #probe #pInfo{font-size:11px;top:2px}
 #probe #pDock .meter b{min-width:40px}
 #probe .meter button{min-width:44px}
 #probe #pTape{min-width:44px}
 #probe #pThrust{min-width:44px}
}
@media(min-width:480px) and (max-height:490px){
 #probe #pWarpMenu{grid-template-columns:repeat(5,minmax(0,1fr));width:min(428px,calc(100% - 16px - env(safe-area-inset-left) - env(safe-area-inset-right)))}
 #probe #pWarpMenu button{font-size:13px}
 #probe #pHud{grid-template-columns:3fr 4fr}
 #probe #pHud>span{padding-inline:2px}
 #probe #pHud .hud-main{padding-left:max(2px,env(safe-area-inset-left))}
 #probe #pHud .hud-guidance{padding-right:max(2px,env(safe-area-inset-right))}
 #probe #pHud .hud-guidance{border-radius:16px 0 0 0;height:100%;border-bottom:0}
 #probe #pHud .hud-main svg{display:none}
 #probe #pHud .hud-main>span:not(.probe-fuel){grid-template-columns:1fr;text-align:center}
 #probe #pHud b{font-size:13px}
 #probe #pHud small{font-size:12px}
 #probe #pInfo{left:max(8px,env(safe-area-inset-left));right:61%;text-align:left;text-wrap:balance}
 /* Keep a usable live view while both shield recovery and manual controls are showing. */
 #probe .probe-console:has(#pAlert:not([hidden]) + footer:not([hidden])){
   flex:none;display:grid;grid-template-columns:1fr 1fr;align-items:stretch;background:#fff9e9;
   padding:0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)
 }
 #probe #pAlert:not([hidden]) + footer{display:contents}
 #probe #pAlert:not([hidden]) + footer::before{display:none}
 #probe #pAlert:not([hidden]) + footer>div{padding:3px 6px;justify-self:center}
 #probe #pDock{grid-column:1/-1}
}
@media(min-width:480px) and (max-width:620px) and (max-height:490px){
 #probe #pHud small{font-size:11px}
 #probe #pHud b{font-size:12px}
 #probe #pDock .setting b{font-size:15px}
 #probe #pIgnite{min-width:54px}
 #probe #pAlert strong,#probe footer #pMsg{font-size:12px}
}
`;
