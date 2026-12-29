export default `
#app.probing>:not(#probe){display:none!important}
#probe{position:absolute;inset:0;display:flex;flex-direction:column;color:#15454a;font:600 14px/1.3 system-ui,sans-serif;background:#071028;isolation:isolate;font-variant-numeric:tabular-nums}
#probe [hidden]{display:none!important}
#probe button{min-height:44px;min-width:44px;padding:4px 9px;margin:0;font:inherit;border:1px solid #a5c5ba;color:#16494a;background:#fffef5;border-radius:13px;box-shadow:none;white-space:nowrap;touch-action:manipulation}
#probe button:disabled{opacity:.56}
#probe button:active{transform:translateY(1px)}
#probe .green,#probe .gold{background:#17645e;color:#fffdf4;border-color:#114e49}
#probe .gold{background:linear-gradient(#ffdd88,#ffc152);border-color:#cf8e2d;color:#50300e;box-shadow:0 2px #b97925}
#probe nav,#probe footer{flex:none;display:flex;align-items:center;gap:6px;justify-content:center;background:linear-gradient(105deg,#fff8df,#f7f7e9 52%,#e3f2e6);padding:5px max(6px,env(safe-area-inset-right)) calc(6px + env(safe-area-inset-bottom)) max(6px,env(safe-area-inset-left))}
#probe nav{padding-block:env(safe-area-inset-top) 0;gap:0;justify-content:space-between}
#probe nav button{padding:0 6px;background:transparent;border:0;position:static;font-size:14px;color:#16494a}
#probe #pWarp{width:86px;padding:0;font-variant-numeric:tabular-nums}
#probe #pWarpMenu{position:absolute;bottom:auto;width:min(294px,calc(100% - 12px));max-height:calc(100% - 60px - env(safe-area-inset-top));background:#fffced;overscroll-behavior:contain}
#probe #pWarpMenu button{padding:0;font-size:14px;border-radius:10px}
#probe #pWarpMenu button[aria-pressed=true]{background:#165755;color:#fffced}
#probe nav #pPlay{background:#ffe9b8;border-radius:24px;min-height:44px}
#probe #fullscreenButton{width:44px;display:grid;place-items:center}
#probe #fullscreenButton svg{width:21px;height:21px}
#probe #pHud{width:100%;display:grid;grid-template-columns:repeat(12,1fr);padding:0;background:linear-gradient(110deg,#fff8e3,#e6f4e9);border:0;border-radius:0;border-bottom:2px solid #d0a552;flex:none}
#pHud span{padding:4px 0 6px;grid-column:span 4;font-size:12px;font-weight:500}
#pHud span:nth-child(n+4){grid-column:span 3;background:linear-gradient(120deg,#165954,#163b42);color:#fffce9;padding-block:4px;font-size:12px}
#pHud b{display:block;font-size:clamp(14px,4.4vw,21px)}
#pHud span:nth-child(n+4) b{font-size:clamp(13px,3.7vw,17px)}
#pHud small{font-size:.72em}
#pHud [data-warm=true] b{color:#ffd477}
#probe .field{flex:1;min-height:0;position:relative;overflow:hidden;color:#fff8df}
#probe canvas{width:100%;height:100%;display:block;pointer-events:none}
#pSurface{position:absolute;inset:0 32px;touch-action:none}
#probe #pCenter{position:absolute;bottom:3px;right:7px;background:#103339b8;color:white;font-size:24px;border:0;border-radius:50%}
#probe #pInfo{position:absolute;top:6px;left:14px;right:14px;text-align:center;pointer-events:none;text-shadow:0 1px 3px #061128,0 0 4px #061128;color:#ffdfa5;font-size:13px}
#probe #pClock{position:absolute;bottom:10px;left:12px;color:#fff7de;font-size:12px;pointer-events:none}
#probe #pAlert{display:flex;gap:6px;align-items:center;justify-content:center;background:#842f21;color:white;padding:3px 8px;font-size:13px}
#pAlert strong{flex:1;max-width:490px}
#probe footer{border-top:2px solid #c5a86e;flex-direction:column}
#probe footer>div{width:min(100%,880px);display:flex;align-items:center;gap:6px;justify-content:center}
#probe footer #pMsg{text-wrap:balance;font-size:13px;flex:1;text-align:left}
#probe footer #pDock{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px}
#probe .meter{display:flex;align-items:center;gap:3px}
#probe .meter button{border-radius:24px;padding:0;font-size:14px;background:#e1f3e9}
#probe #pIgnite{grid-column:2;grid-row:1/3;min-width:68px;font-size:17px;border-radius:22px;min-height:68px}
#probe .meter b{font-size:15px;min-width:47px}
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
@media(min-width:720px),(min-width:600px) and (max-height:490px){
 #probe nav{justify-content:center;gap:clamp(4px,2vw,24px)}
 #probe #pHud{grid-template-columns:repeat(7,1fr)}
 #pHud span:nth-child(n){grid-column:span 1;font-size:13px}
 #pHud span:nth-child(n) b{font-size:16px}
 #probe footer #pDock{grid-template-columns:1fr 1fr auto}
 #probe #pIgnite{grid-column:3;grid-row:1;min-height:44px}
}
@media(max-width:370px){
 #probe nav button{font-size:12px;padding-inline:3px}
 #probe #pWarp{width:76px}
 #probe button{padding-inline:6px;font-size:13px}
 #probe footer #pMsg{font-size:12px}
 #probe #pIgnite{min-width:54px}
}
@media(max-height:490px){
 #probe footer{padding-block:2px calc(2px + env(safe-area-inset-bottom));gap:2px}
 #pHud span:nth-child(n){padding-block:1px;font-size:11px}
 #pHud span:nth-child(n) b{font-size:13px}
 #probe #pInfo{font-size:11px;top:2px}
 #probe #pDock .meter b{min-width:40px}
 #probe .meter button{min-width:44px}
 #probe #pTape{min-width:44px}
 #probe #pThrust{min-width:44px}
}
`;
