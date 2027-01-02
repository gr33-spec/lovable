import type { Mouvement } from "./resonance";

/**
 * L'ONDE EN SOIE DORÉE (Greg, 27 décembre 2026 : « Lets go » sur la maquette) : le dessin de « Résonance » par la puce graphique du
 * téléphone (WebGL, aucune dépendance). Des voiles translucides au bord lumineux ; pendant la réflexion, l'onde se referme en
 * anneau ; pendant la réponse, une lumière court dedans. Le MOUVEMENT reste celui de `resonance.ts` (états, vraie voix).
 * Pas de puce graphique, puce qui lâche ou téléphone qui ne suit pas : les 35 filaments d'origine reprennent (`resonance.tsx`).
 */

/** Ce que la toile dépasse de sa place, en haut et en bas (part de la hauteur) : la lueur n'est jamais coupée net. */
export const DEBORD = 0.2;

const SOMMETS = "attribute vec2 q;void main(){gl_Position=vec4(q,0.,1.);}";
const COULEURS = `precision highp float;
uniform vec2 R;   // taille de la toile
uniform float H;  // hauteur de la place de l'animation
uniform float T;  // phase
uniform float A;  // ampleur (la voix)
uniform float K;  // 0 : une onde ; 1 : un anneau
uniform float S;  // la lumière qui court (réponse)
uniform float J;  // 1 : thème clair

float courbe(float x,float i,float anneau){
  if(anneau>.5) return sin(x*2.+T*1.3+i*.9)*.6+sin(x*3.-T*.9+i*1.7)*.4;
  return sin(x*2.1+T*1.25+i*.75)*.62+sin(x*3.7-T*.85+i*1.3)*.3+sin(x*6.3+T*1.9+i*.5)*.12*S;
}
vec4 voiles(float x,float y,float ampleur,float anneau){
  vec4 somme=vec4(0.);
  for(int n=0;n<3;n++){
    float i=float(n);
    float u=courbe(x,i,anneau)*ampleur, v=courbe(x+.55,i+1.6,anneau)*ampleur;
    float bas=min(u,v), haut=max(u,v), large=haut-bas+.004;
    float t=(y-bas)/large;
    float dedans=smoothstep(-.02,.03,t)*smoothstep(1.02,.97,t);
    t=clamp(t,0.,1.);
    float bord=max(0.,.0035/(abs(y-u)+.0035)+.0022/(abs(y-v)+.0022)*.6-.035);
    float soie=.5+.5*sin(t*16.+x*2.+i*2.);
    float corps=dedans*(.16+.22*t*t+.07*soie)*(.045/(large+.045)+.55);
    vec3 or=mix(vec3(1.,.55,.03),vec3(1.,.83,.05),t);
    or=mix(or,vec3(1.,.97,.78),clamp(bord*.75,0.,1.));
    float passage=fract(x*.12-T*.22*(.4+S)+i*.33)-.5;
    float a=corps+bord*(.55+.6*S*exp(-passage*passage*60.));
    somme+=vec4(or*a,a);
  }
  return somme;
}
void main(){
  vec2 p=(gl_FragCoord.xy-.5*R)/H;
  float e=pow(max(0.,cos(p.x*H/R.x*3.14159)),1.6);
  float r=length(p);
  vec4 q=vec4(0.);
  if(K<.99) q+=voiles(p.x*2.1,p.y,(.05+.42*A)*e+.002,0.)*smoothstep(0.,.35,e)*(1.-K)*(1.-K);
  if(K>.01) q+=voiles(atan(p.y,p.x)+T*.6,r-.36,.095+.02*sin(T*2.),1.)*K*K;
  vec2 g=p*vec2(.6,1.9);
  float bordure=smoothstep(.5,.3,abs(gl_FragCoord.y/R.y-.5))*smoothstep(.5,.4,abs(gl_FragCoord.x/R.x-.5));
  float lueur=(exp(-dot(g,g)*5.)*(.10+.22*A)*(1.-K)+exp(-(r-.36)*(r-.36)*30.)*.13*K)*bordure;
  if(J>.5){
    float a=clamp(q.a*1.15,0.,1.);
    vec3 or=mix(vec3(.93,.60,0.),vec3(1.,.80,.02),clamp(q.a*.8,0.,1.));
    or=mix(or,vec3(.70,.40,0.),smoothstep(.55,1.3,q.a)*.55);
    float l=lueur*.6*(1.-a);
    gl_FragColor=vec4(or*a+vec3(1.,.80,.1)*l,a+l);
  } else {
    gl_FragColor=vec4(min(q.rgb+vec3(1.,.72,.05)*lueur,1.),clamp(q.a+lueur,0.,1.));
  }
}`;

export interface Soie {
  dessiner(m: Mouvement): void;
  /** Moins de points à calculer ; `false` quand il n'y a plus rien à alléger. */
  alleger(): boolean;
  detruire(): void;
}

/** `null` : ce navigateur ne peut pas (ou seulement sans puce graphique, donc lentement). `force` : pour les tests. */
export function creerSoie(place: HTMLElement, { clair, force = false, surPerte }: { clair: boolean; force?: boolean; surPerte: () => void }): Soie | null {
  const toile = document.createElement("canvas");
  const gl = toile.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: !force });
  if (!gl) return null;
  const liberer = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
  const programme = gl.createProgram();
  for (const [sorte, texte] of [[gl.VERTEX_SHADER, SOMMETS], [gl.FRAGMENT_SHADER, COULEURS]] as const) {
    const s = gl.createShader(sorte);
    if (!s) return null;
    gl.shaderSource(s, texte);
    gl.compileShader(s);
    gl.attachShader(programme, s);
  }
  gl.linkProgram(programme);
  if (!gl.getProgramParameter(programme, gl.LINK_STATUS)) {
    liberer();
    return null;
  }
  gl.useProgram(programme);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const q = gl.getAttribLocation(programme, "q");
  gl.enableVertexAttribArray(q);
  gl.vertexAttribPointer(q, 2, gl.FLOAT, false, 0, 0);
  const [R, H, T, A, K, S, J] = ["R", "H", "T", "A", "K", "S", "J"].map((n) => gl.getUniformLocation(programme, n));
  gl.uniform1f(J!, clair ? 1 : 0);

  toile.style.cssText = `position:absolute;left:0;top:${-DEBORD * 100}%;width:100%;height:${100 + DEBORD * 200}%;pointer-events:none`;
  place.appendChild(toile);
  let finesse = Math.min(window.devicePixelRatio || 1, 2);
  let dernier: Mouvement | null = null;
  const dessiner = (m: Mouvement) => {
    dernier = m;
    if (gl.isContextLost()) return;
    gl.uniform1f(T!, m.phase * 1.15 + 3);
    gl.uniform1f(A!, m.energie);
    gl.uniform1f(K!, m.focus);
    gl.uniform1f(S!, m.eclat);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const mesurer = () => {
    const { width, height } = place.getBoundingClientRect();
    toile.width = Math.max(1, Math.round(width * finesse));
    toile.height = Math.max(1, Math.round(height * (1 + 2 * DEBORD) * finesse));
    gl.viewport(0, 0, toile.width, toile.height);
    gl.uniform2f(R!, toile.width, toile.height);
    gl.uniform1f(H!, Math.max(1, height * finesse));
    if (dernier) dessiner(dernier);
  };
  mesurer();
  const veille = new ResizeObserver(mesurer);
  veille.observe(place);
  const perdue = () => surPerte();
  toile.addEventListener("webglcontextlost", perdue);
  return {
    dessiner,
    alleger() {
      if (finesse <= 1) return false;
      finesse = 1;
      mesurer();
      return true;
    },
    detruire() {
      veille.disconnect();
      toile.removeEventListener("webglcontextlost", perdue);
      toile.remove();
      liberer();
    },
  };
}
