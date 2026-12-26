// FLUIDITÉ DE « RÉSONANCE » SOUS SAFARI (WebKit de Playwright, format iPhone, sans carte graphique : le pire cas). Compare des façons
// de dessiner la MÊME image : temps par image et écart de pixels. `node scripts/perf/resonance-safari.mjs [webkit|chromium]`.
import { readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import process from "node:process";
import * as pw from "@playwright/test";

const moteur = stripTypeScriptTypes(readFileSync(new URL("../../src/lib/resonance.ts", import.meta.url), "utf8")).replace(/^export /gm, "");
const COULEURS = "--gold-mid:#fed206;--gold-outer:#b99110;--gold-hot:#fff2a5;--gold-soft:#efbd09";
const page = (variante) => `<!doctype html><meta name=viewport content="width=device-width"><style>body{margin:0;background:#111;padding-top:60px}.b{position:relative;width:368px;height:143px;margin:auto;${COULEURS}}svg{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible}</style><div class=b id=b></div><script>${moteur}
const V=${JSON.stringify(variante)};
const D='<defs><linearGradient id=f x1="0%" x2="100%"><stop offset=0 stop-color="var(--gold-outer)" stop-opacity=0 /><stop offset=.13 stop-color="var(--gold-outer)" stop-opacity=.64 /><stop offset=.35 stop-color="var(--gold-soft)"/><stop offset=.52 stop-color="var(--gold-mid)"/><stop offset=.66 stop-color="var(--gold-hot)"/><stop offset=.83 stop-color="var(--gold-soft)" stop-opacity=.72 /><stop offset=1 stop-color="var(--gold-outer)" stop-opacity=0 /></linearGradient><linearGradient id=c><stop offset=0 stop-color="var(--gold-mid)" stop-opacity=0 /><stop offset=.23 stop-color="var(--gold-soft)" stop-opacity=.88 /><stop offset=.55 stop-color="var(--gold-hot)"/><stop offset=.79 stop-color="var(--gold-mid)"/><stop offset=1 stop-color="var(--gold-mid)" stop-opacity=0 /></linearGradient><filter id=h x="-20%" y="-120%" width="140%" height="340%" color-interpolation-filters=sRGB><feGaussianBlur stdDeviation=3.3 /></filter><filter id=l x="-20%" y="-140%" width="140%" height="380%" color-interpolation-filters=sRGB><feGaussianBlur stdDeviation=10 /></filter></defs>';
const lueur=(a)=>'<path data-core d="" fill=none stroke-linecap=round stroke="var(--gold-mid)" stroke-width=10 opacity=.3 '+a+'/>', halo=(a)=>'<path data-core d="" fill=none stroke-linecap=round stroke-linejoin=round stroke="url(#c)" stroke-width=6 opacity=.55 '+a+'/>';
const fils=FILAMENTS.map(f=>'<path data-k="'+f.k+'" d="" fill=none stroke-linecap=round stroke-linejoin=round stroke="url(#f)" stroke-width='+f.epaisseur+' opacity='+f.opacite+' vector-effect=non-scaling-stroke />').join('')+'<path data-core d="" fill=none stroke-linecap=round stroke-linejoin=round stroke="url(#c)" stroke-width=1.65 opacity=.92 />';
const sansCalque=(x)=>x.replace(/ opacity=/g,' stroke-opacity=');
const svg=(x,s)=>'<svg viewBox="0 0 720 280" style="'+(s||'')+'">'+x+'</svg>';
const K=368/720;
// Les lueurs dessinées en petit (tout y est flou) puis agrandies : même flou, bien moins de points à calculer.
const petit=(n,t)=>svg(t,'width:'+100/n+'%;height:'+100/n+'%;transform-origin:0 0;transform:scale('+n+');will-change:transform');
document.getElementById('b').innerHTML={
 reference:svg(D+lueur('filter="url(#l)"')+halo('filter="url(#h)"')+fils),
 'sans lueur (borne)':svg(D+fils),
 'sans filaments (borne)':svg(D+lueur('filter="url(#l)"')+halo('filter="url(#h)"')),
 'sans calque':svg(sansCalque(D+lueur('filter="url(#l)"')+halo('filter="url(#h)"')+fils)),
 'sans calque + lueurs 6/3':petit(6,sansCalque(D+lueur('filter="url(#l)"')))+petit(3,sansCalque(halo('filter="url(#h)"')))+svg(sansCalque(fils)),
 'sans calque, trait normal':petit(6,sansCalque(D+lueur('filter="url(#l)"')))+petit(3,sansCalque(halo('filter="url(#h)"')))+svg(sansCalque(fils).replace(/stroke-width=([\d.]+) stroke-opacity=([\d.]+) vector-effect=non-scaling-stroke/g,(_,w,o)=>'stroke-width='+w/K+' stroke-opacity='+o)),
 'canvas':petit(6,sansCalque(D+lueur('filter="url(#l)"')))+petit(3,sansCalque(halo('filter="url(#h)"')))+'<canvas id=k style="position:absolute;left:0;top:0;width:368px;height:143px"></canvas>',
 'flou css':svg(D+lueur(''),'filter:blur('+10*K+'px);will-change:transform')+svg(halo(''),'filter:blur('+3.3*K+'px);will-change:transform')+svg(fils),
 'lueurs petites':petit(4,D+lueur('filter="url(#l)"'))+petit(2,halo('filter="url(#h)"'))+svg(fils),
 'lueurs petites 6/3':petit(6,D+lueur('filter="url(#l)"'))+petit(3,halo('filter="url(#h)"'))+svg(fils),
 'une lueur petite':petit(3,D+lueur('filter="url(#l)"')+halo('filter="url(#h)"'))+svg(fils),
}[V];
const b=document.getElementById('b');
const toile=document.getElementById('k');let g2,grF,grC;
if(toile){toile.width=368*devicePixelRatio;toile.height=143.11*devicePixelRatio;g2=toile.getContext('2d');
 const a=(h,o)=>h+Math.round(o*255).toString(16).padStart(2,'0');const gr=(l)=>{const g=g2.createLinearGradient(32,0,688,0);l.forEach(([p,c,o])=>g.addColorStop(p,a(c,o)));return g};
 grF=gr([[0,'#b99110',0],[.13,'#b99110',.64],[.35,'#efbd09',1],[.52,'#fed206',1],[.66,'#fff2a5',1],[.83,'#efbd09',.72],[1,'#b99110',0]]);grC=gr([[0,'#fed206',0],[.23,'#efbd09',.88],[.55,'#fff2a5',1],[.79,'#fed206',1],[1,'#fed206',0]]);}
const peindre=(t)=>{if(!toile)return;const z=devicePixelRatio*K;g2.setTransform(1,0,0,1,0,0);g2.clearRect(0,0,toile.width,toile.height);g2.setTransform(z,0,0,z,0,0);g2.lineCap=g2.lineJoin='round';g2.strokeStyle=grF;for(const f of FILAMENTS){g2.lineWidth=f.epaisseur/K;g2.globalAlpha=f.opacite;g2.stroke(new Path2D(t(f.k)));}g2.strokeStyle=grC;g2.lineWidth=1.65;g2.globalAlpha=.92;g2.stroke(new Path2D(t(0)));};
window.poser=()=>{const t=image({phase:7.3,energie:.8,focus:0,texture:1.14});b.querySelectorAll('[data-k]').forEach(n=>n.setAttribute('d',t(+n.dataset.k)));b.querySelectorAll('[data-core]').forEach(n=>n.setAttribute('d',t(0)));peindre(t);};
window.mesurer=()=>new Promise(ok=>{let n=0,ph=0,calc=0;const d0=performance.now();const g=()=>{const a=performance.now();ph+=.04;const t=image({phase:ph,energie:.8,focus:0,texture:1.14});b.querySelectorAll('[data-k]').forEach(x=>x.setAttribute('d',t(+x.dataset.k)));const c=t(0);b.querySelectorAll('[data-core]').forEach(x=>x.setAttribute('d',c));peindre(t);calc+=performance.now()-a;n++;performance.now()-d0<2500?requestAnimationFrame(g):ok({ms:(performance.now()-d0)/n,calc:calc/n})};requestAnimationFrame(g)});
</script>`;
const nom = process.argv[2] ?? "webkit";
const nav = await pw[nom].launch(nom === "chromium" && process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {});
const ctx = await nav.newContext({ ...pw.devices["iPhone 13"], defaultBrowserType: undefined });
const p = await ctx.newPage();
let ref;
for (const v of ["reference", "sans filaments (borne)", "lueurs petites 6/3", "sans calque", "sans calque + lueurs 6/3", "sans calque, trait normal", "canvas"]) {
  await p.goto("about:blank");
  await p.setContent(page(v));
  const m = await p.evaluate(() => window.mesurer());
  await p.evaluate(() => window.poser());
  await p.waitForTimeout(200);
  const png = await p.screenshot({ clip: { x: 0, y: 0, width: 390, height: 260 } });
  writeFileSync(`resonance-${nom}-${v.replace(/\W+/g, "-")}.png`, png);
  ref ??= png;
  const ecart = await p.evaluate(async ([a, b]) => {
    const lire = async (x) => { const i = new Image(); i.src = `data:image/png;base64,${x}`; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const g = c.getContext("2d"); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const [x, y] = [await lire(a), await lire(b)]; let s = 0, max = 0;
    for (let i = 0; i < x.length; i++) { const d = Math.abs(x[i] - y[i]); s += d; if (d > max) max = d; }
    return { moyen: s / x.length, max };
  }, [ref.toString("base64"), png.toString("base64")]);
  console.log(`MESURE ${nom} · ${v} : ${m.ms.toFixed(1)} ms par image, dont calcul ${m.calc.toFixed(1)} ms ; écart ${ecart.moyen.toFixed(2)}/255 (max ${ecart.max})`);
}
await nav.close();
