/* fx.js: picture effects for the 3D world (three.js r147, WebGL2). Loaded before city.js and world.js; the world also runs without it.
   FX.GLSL     shader text that the world puts into its materials: soft sun shadows from four cascades, screen reflections, noise
   FX.create() temporal antialiasing with resolution scaling, ambient occlusion, light shafts, bloom, eye adaption
   One frame: scene (jittered) -> occlusion -> shafts -> joined picture -> history -> bloom, exposure -> last pass in world.js.
   The alpha of the scene picture is the share of direct light (1 = fully direct), so that occlusion darkens only sky light and bounce light. */
(function (root) {
  'use strict';
  const NOISE = /* glsl */`uniform float uFrame,uTaa; float ignF(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*uFrame,vec2(.06711056,.00583715)))); }\n`;
  // sun shadow: the first cascade that holds the point; search for what blocks the light, then a disc as wide as the real half shadow
  const SHADOW = /* glsl */`
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    uniform vec4 uCsm,uCsmR; uniform float uSoft; uniform int uShQ;
    float pcss(sampler2D m,vec3 c,float hw,float rg,float size,float bias){ float px=1./size,z=c.z+bias; if(z>=1.) return 1.;
      if(uShQ<1){ float s=0.; s+=step(z,unpackRGBAToDepth(textureLod(m,c.xy+vec2(-.5,-.4)*px,0.))); s+=step(z,unpackRGBAToDepth(textureLod(m,c.xy+vec2(.5,-.4)*px,0.))); s+=step(z,unpackRGBAToDepth(textureLod(m,c.xy+vec2(0.,.6)*px,0.))); return s/3.; }
      float rot=6.2831853*ignF(),k=rg*uSoft/(2.*hw),sr=clamp(16./rg*k,2.*px,14.*px),b=0.,n=0.; int nb=uShQ>1?6:4,nf=uShQ>2?16:uShQ>1?10:6;
      for(int i=0;i<6;i++){ if(i>=nb) break; float f=(float(i)+.5)/float(nb),a=rot+float(i)*2.39996; float d=unpackRGBAToDepth(textureLod(m,c.xy+vec2(cos(a),sin(a))*sqrt(f)*sr,0.)); if(d<z){ b+=d; n+=1.; } }
      if(n<.5) return 1.; float w=clamp((z-b/n)*k,1.1*px,18.*px),s=0.; z-=w*2.*hw*.35/rg;
      for(int i=0;i<16;i++){ if(i>=nf) break; float f=(float(i)+.5)/float(nf),a=rot+1.7+float(i)*2.39996; s+=step(z,unpackRGBAToDepth(textureLod(m,c.xy+vec2(cos(a),sin(a))*sqrt(f)*w,0.))); } return s/float(nf); }
    float sunShadow(){ vec3 c; float e=.488-.03*(uShQ>0?ignF():0.);
      #define CAS(i) c=vDirectionalShadowCoord[i].xyz; if(max(abs(c.x-.5),abs(c.y-.5))<e) return pcss(directionalShadowMap[i],c,uCsm[i],uCsmR[i],directionalLightShadows[i].shadowMapSize.x,directionalLightShadows[i].shadowBias);
      CAS(0)
      #if NUM_DIR_LIGHT_SHADOWS > 3
      CAS(1) CAS(2) CAS(3)
      #endif
      return 1.; }
    #endif
  `;
  /* Reflections from the last finished picture; a = how much was found. The caller tests uPNF.z (0 off, 1 short, 2 long) and this function must not test it
     again: with the same uniform tested outside and inside, Microsoft's shader compiler (Chrome, Edge and Firefox on Windows) never finished the street
     shader, and the page hung at "Preparing the 3D picture". No loop in a loop and no return in a loop either. */
  const SSR = /* glsl */`uniform sampler2D uPC,uPD; uniform mat4 uPVP; uniform vec3 uPNF;
    vec4 ssr(vec3 P,vec3 R,float blur){ float md=step(1.5,uPNF.z),st=mix(1.52,1.32,md),t=(.12+.25*ignF())*(1.+length(P-cameraPosition)*.06),lo=0.,hi=0.,qw=1.; int N=16+int(md+.5)*10; vec2 u=vec2(0.);
      for(int i=0;i<26;i++){ if(i>=N) break; vec4 q=uPVP*vec4(P+R*t,1.); if(q.w<.1) break; u=q.xy/q.w*.5+.5; if(u.x<0.||u.x>1.||u.y<0.||u.y>1.) break; float zb=textureLod(uPD,u,0.).r,d=uPNF.x*uPNF.y/(uPNF.y-zb*(uPNF.y-uPNF.x));
        if(q.w>d+.01&&q.w<d+.35+t*.55){ lo=t/st; hi=t; qw=q.w; break; } t*=st; }
      if(hi<=0.) return vec4(0.);
      for(int j=0;j<4;j++){ float m=(lo+hi)*.5; vec4 z=uPVP*vec4(P+R*m,1.); u=z.xy/z.w*.5+.5; float e=textureLod(uPD,u,0.).r,g=uPNF.x*uPNF.y/(uPNF.y-e*(uPNF.y-uPNF.x)); if(z.w>g) hi=m; else lo=m; }
      vec2 e=clamp(min(u,1.-u)*12.,0.,1.),o=vec2(blur)*min(t,20.)/max(qw,1.); vec3 c=textureLod(uPC,u,0.).rgb; if(blur>.002) c=(c+textureLod(uPC,u+o*vec2(.6,.3),0.).rgb+textureLod(uPC,u-o*vec2(.5,.7),0.).rgb+textureLod(uPC,u+o*vec2(-.4,.9),0.).rgb)*.25; return vec4(min(c,vec3(40.)),e.x*e.y); }\n`;

  function create(x) {
    const { T, ren, U, FSV, SS, pass, hdr } = x, V2 = () => new T.Vector2(), M4 = () => new T.Matrix4();
    const mats = [], q = o => { const m = new T.ShaderMaterial(Object.assign({ depthTest: false, depthWrite: false, vertexShader: FSV }, o)); mats.push(m); return m; };
    const S = { tC: { value: null }, tD: { value: null }, uIP: { value: M4() }, uIV: { value: M4() }, uNF: { value: V2() }, uPx: { value: V2() }, uFrame: U.uFrame };
    const HEAD = SS + /* glsl */`varying vec2 vUv; uniform sampler2D tC,tD; uniform mat4 uIP,uIV; uniform vec2 uNF,uPx; uniform float uFrame; float lin(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); } vec3 vpos(vec2 u,float z){ vec4 q=uIP*vec4(vec3(u,z)*2.-1.,1.); return q.xyz/q.w; } float ign(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*uFrame,vec2(.06711056,.00583715)))); }\n`;
    // ---- ambient occlusion: half of the samples close by (contact), half in a wider ring (corners of streets and yards)
    const aoM = q({ uniforms: Object.assign({ uPj: { value: 1 }, uN: { value: 8 }, uWater: U.uWater }, S), fragmentShader: HEAD + /* glsl */`uniform float uPj,uWater; uniform int uN;
      void main(){ float z=textureLod(tD,vUv,0.).r; if(z>.99999){ gl_FragColor=vec4(1.,1e4,0.,1.); return; } vec3 P=vpos(vUv,z); float L=-P.z; if(L>700.){ gl_FragColor=vec4(1.,L,0.,1.); return; }
        vec2 e=uPx; vec3 a=vpos(vUv+vec2(e.x,0.),textureLod(tD,vUv+vec2(e.x,0.),0.).r)-P,b=P-vpos(vUv-vec2(e.x,0.),textureLod(tD,vUv-vec2(e.x,0.),0.).r),c=vpos(vUv+vec2(0.,e.y),textureLod(tD,vUv+vec2(0.,e.y),0.).r)-P,d=P-vpos(vUv-vec2(0.,e.y),textureLod(tD,vUv-vec2(0.,e.y),0.).r);
        vec3 N=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d)); float rot=6.2831853*ign(),o=0.,R1=clamp(L*.02,.10,1.2),R2=clamp(L*.09,.9,11.);
        for(int i=0;i<24;i++){ if(i>=uN) break; bool nr=(i&1)==0; float R=nr?R1:R2,px=clamp(R*uPj/L,uPx.y*1.5,.22); float f=(float(i/2)+.5+.5*fract(rot*7.))/float(uN/2+1),q=rot+float(i)*2.39996; vec2 u=vUv+vec2(cos(q)*uPx.x/uPx.y,sin(q))*px*sqrt(f); vec3 v=vpos(u,textureLod(tD,u,0.).r)-P; float l=length(v); o+=max(dot(v/max(l,1e-4),N)-.08-.0006*L,0.)*smoothstep(R*2.,R*.3,l); }
        float ao=1.-o/float(uN)*2.3; ao=clamp(ao,.06,1.); gl_FragColor=vec4(mix(ao*sqrt(ao),1.,smoothstep(450.,700.,L)),L,0.,1.); }` });
    const blM = q({ uniforms: { tC: { value: null }, uD: { value: V2() } }, fragmentShader: 'varying vec2 vUv; uniform sampler2D tC; uniform vec2 uD; void main(){ vec2 c=texture2D(tC,vUv).rg; float s=c.r,w=1.; for(int i=-3;i<=3;i++){ if(i==0) continue; vec2 q=texture2D(tC,vUv+uD*float(i)).rg; float k=exp(-abs(q.g-c.g)/(.02*c.g+.03)*1.5); s+=q.r*k; w+=k; } gl_FragColor=vec4(s/w,c.g,0.,1.); }' });
    // ---- light shafts: how much of the hazy air along the view ray is in the sun
    const vol = { tS1: { value: null }, tS2: { value: null }, uS1: { value: M4() }, uS2: { value: M4() }, uSun: U.uSun, uSunC: U.uSunC, uK: { value: 0 }, uEyeP: { value: new T.Vector3() } };
    const volM = q({ uniforms: Object.assign(vol, S), fragmentShader: HEAD + /* glsl */`#include <packing>
      uniform sampler2D tS1,tS2; uniform mat4 uS1,uS2; uniform vec3 uSun,uSunC,uEyeP; uniform float uK;
      void main(){ float z=textureLod(tD,vUv,0.).r; vec3 P=vpos(vUv,min(z,.99999)); vec3 d=mat3(uIV)*P; float L=length(d); d/=L; float Lm=min(L,520.); float j=ign(),s=0.; const int N=14; float prev=0.;
        for(int i=0;i<N;i++){ float f=(float(i)+j)/float(N); float t=Lm*f*f*.9+Lm*f*.1; float dt=t-prev; prev=t; vec3 w=uEyeP+d*t; float lit=1.; vec4 c=uS1*vec4(w,1.); if(max(abs(c.x-.5),abs(c.y-.5))<.49) lit=step(c.z-.0008,unpackRGBAToDepth(textureLod(tS1,c.xy,0.))); else { c=uS2*vec4(w,1.); if(max(abs(c.x-.5),abs(c.y-.5))<.49) lit=step(c.z-.002,unpackRGBAToDepth(textureLod(tS2,c.xy,0.))); } s+=lit*dt*exp(-max(w.y,0.)*.012)*exp(-t*.0025); }
        float m=dot(d,uSun); float hg=.32/pow(1.36-1.2*m,1.5)*.08+.02; gl_FragColor=vec4(uSunC*s*hg*uK,L); }` });
    // ---- joined picture at render size
    const joinM = q({ uniforms: Object.assign({ tAO: { value: null }, tV: { value: null }, uAO: { value: 1 }, uV: { value: 0 }, uAOPx: { value: V2() } }, S), fragmentShader: HEAD + /* glsl */`uniform sampler2D tAO,tV; uniform float uAO,uV; uniform vec2 uAOPx;
      void main(){ vec4 c=texture2D(tC,vUv); float L=lin(textureLod(tD,vUv,0.).r); if(uAO>0.){ vec2 f=vUv/uAOPx-.5,i=floor(f); f-=i; float s=0.,w=0.; for(int k=0;k<4;k++){ vec2 o=vec2(float(k&1),float(k>>1)); vec2 a=texture2D(tAO,(i+o+.5)*uAOPx).rg; float g=mix(1.-f.x,f.x,o.x)*mix(1.-f.y,f.y,o.y)/(1e-3+abs(a.g-L)/(L*.02+.05))+1e-5; s+=a.r*g; w+=g; } float ao=s/w; ao=mix(1.,ao,uAO); vec3 al=clamp(c.rgb*.8,0.,.6); vec3 ab=max(vec3(ao),((ao*(2.0404*al-.3324)-(4.7951*al-.6417))*ao+(2.7552*al+.6903))*ao); c.rgb*=mix(ab,vec3(1.),clamp(c.a,0.,1.)); }
        if(uV>0.) c.rgb+=texture2D(tV,vUv).rgb; gl_FragColor=vec4(max(c.rgb,vec3(0.)),1.); }` });
    // ---- history: jittered samples of many frames become one clean picture at output size
    const NM = 13, movers = Array.from({ length: NM }, () => ({ c: new T.Vector4(0, -9999, 0, 0), d: M4() }));
    const taaM = q({ uniforms: Object.assign({ tH: { value: null }, uJ: { value: V2() }, uIVP: { value: M4() }, uPV: { value: M4() }, uA: { value: 1 }, uAcc: { value: 0 }, uE: { value: 1 }, uOut: { value: V2() }, uMC: { value: movers.map(m => m.c) }, uMD: { value: movers.map(m => m.d) }, uMN: { value: 0 } }, S), fragmentShader: HEAD + /* glsl */`uniform sampler2D tH; uniform vec2 uJ,uOut; uniform mat4 uIVP,uPV,uMD[${NM}]; uniform vec4 uMC[${NM}]; uniform int uMN; uniform float uA,uAcc,uE;
      vec3 enc(vec3 c){ c*=uE; c=c/(1.+max(c.r,max(c.g,c.b))); return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); }
      vec3 dec(vec3 y){ vec3 c=max(vec3(y.x+y.y-y.z,y.x+y.z,y.x-y.y-y.z),vec3(0.)); return c/max(1.-max(c.r,max(c.g,c.b)),1e-3)/uE; }
      vec3 cr(vec2 u){ vec2 p=u/uOut,c=floor(p-.5)+.5,f=p-c,f2=f*f,f3=f2*f; vec2 w0=f2-.5*(f3+f),w1=1.5*f3-2.5*f2+1.,w3=.5*(f3-f2),w2=1.-w0-w1-w3,s=w1+w2,o=w2/s; vec2 a=(c-1.)*uOut,b=(c+o)*uOut,d=(c+2.)*uOut;
        vec4 r=vec4(texture2D(tH,vec2(b.x,a.y)).rgb,1.)*s.x*w0.y+vec4(texture2D(tH,vec2(a.x,b.y)).rgb,1.)*w0.x*s.y+vec4(texture2D(tH,b).rgb,1.)*s.x*s.y+vec4(texture2D(tH,vec2(d.x,b.y)).rgb,1.)*w3.x*s.y+vec4(texture2D(tH,vec2(b.x,d.y)).rgb,1.)*s.x*w3.y; return max(r.rgb/r.a,vec3(0.)); }
      void main(){ vec2 st=vUv+uJ*uPx,tc=st/uPx-.5,i0=floor(tc+.5); vec3 m1=vec3(0.),m2=vec3(0.),lo=vec3(9.),hi=vec3(-9.),s=vec3(0.); float w=0.,zb=2.,best=0.; vec2 ub=st;
        for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 c=(i0+vec2(float(x),float(y))+.5)*uPx,d=(i0+vec2(float(x),float(y)))-tc; vec3 v=enc(texture2D(tC,c).rgb); float g=exp(-dot(d,d)*2.29); s+=v*g; w+=g; best=max(best,g); m1+=v; m2+=v*v; lo=min(lo,v); hi=max(hi,v); float z=textureLod(tD,c,0.).r; if(z<zb){ zb=z; ub=c; } }
        vec3 cur=s/w; if(uAcc>.5){ vec3 h=texture2D(tH,vUv).rgb; gl_FragColor=vec4(mix(h,dec(cur),uA),1.); if(uA>=1.) gl_FragColor.rgb=dec(cur); return; }
        vec4 W=uIVP*vec4(vec3(ub-uJ*uPx,zb)*2.-1.,1.); vec3 P=W.xyz/W.w; vec3 Q=P; for(int i=0;i<${NM};i++){ if(i>=uMN) break; if(distance(P,uMC[i].xyz)<uMC[i].w){ Q=(uMD[i]*vec4(P,1.)).xyz; break; } }
        vec4 a=uPV*vec4(Q,1.); vec4 cu=uPV*vec4(P,1.); vec4 W1=vec4(0.); vec2 pu=a.xy/a.w*.5+.5; vec2 here=ub-uJ*uPx; pu+=vUv-here; if(zb>.99999){ vec4 f=uIVP*vec4(vUv*2.-1.,.9999,1.); f=uPV*vec4(f.xyz/f.w,1.); pu=f.xy/f.w*.5+.5; }
        if(a.w<0.||pu.x<0.||pu.x>1.||pu.y<0.||pu.y>1.||uA>=1.){ gl_FragColor=vec4(dec(cur),1.); return; }
        vec3 h=enc(cr(pu)); m1/=9.; vec3 sg=sqrt(max(m2/9.-m1*m1,0.)); vec3 A=max(lo,m1-1.15*sg),B=min(hi,m1+1.15*sg); vec3 cc=(A+B)*.5,ex=(B-A)*.5+1e-4,dv=h-cc; vec3 r=abs(dv/ex); float mx=max(r.x,max(r.y,r.z)); if(mx>1.) h=cc+dv/mx;
        float sp=length((pu-vUv)/uOut); float k=mix(uA,.16,clamp(sp/24.,0.,1.))*mix(.35,1.,best); gl_FragColor=vec4(dec(mix(h,cur,k)),1.); }` });
    // ---- eye adaption, kept near the value that the weather gives
    const eyeM = q({ uniforms: { tC: { value: null }, tH: { value: null }, uE: { value: 1 }, uK: { value: 1 }, uNt: { value: 0 } }, fragmentShader: 'varying vec2 vUv; uniform sampler2D tC,tH; uniform float uE,uK,uNt; void main(){ float s=0.,n=0.; for(int y=0;y<9;y++) for(int x=0;x<14;x++){ vec2 u=(vec2(float(x),float(y))+.5)/vec2(14.,9.); float w=1.-.6*abs(u.y-.42)*2.; s+=log(max(dot(texture2D(tC,u).rgb,vec3(.25,.65,.1))*uE,.004))*w; n+=w; } float l=exp(s/n); float g=clamp(pow(mix(.32,.055,uNt)/l,.45),.70,1.30); float o=texture2D(tH,vec2(.5)).r; gl_FragColor=vec4(o>0.&&o<9.?mix(o,g,uK):g,0.,0.,1.); }' });
    const downM = q({ uniforms: { tC: { value: null }, uD: { value: V2() }, uE: { value: 1 }, uF: { value: 0 } }, fragmentShader: 'varying vec2 vUv; uniform sampler2D tC; uniform vec2 uD; uniform float uE,uF; void main(){ vec3 s=vec3(0.); float w=0.; for(int i=0;i<4;i++){ vec2 o=(vec2(float(i&1),float(i>>1))-.5)*2.; vec3 c=texture2D(tC,vUv+o*uD).rgb; float k=uF>.5?1./(1.+max(c.r,max(c.g,c.b))*uE*.35):1.; s+=c*k; w+=k; } gl_FragColor=vec4(s/w,1.); }' });
    const upM = q({ blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, transparent: true, uniforms: { tC: { value: null }, uD: { value: V2() }, uW: { value: 1 } }, fragmentShader: 'varying vec2 vUv; uniform sampler2D tC; uniform vec2 uD; uniform float uW; void main(){ vec3 s=texture2D(tC,vUv).rgb*4.; for(int i=0;i<4;i++){ vec2 a=i==0?vec2(1.,0.):i==1?vec2(-1.,0.):i==2?vec2(0.,1.):vec2(0.,-1.); s+=texture2D(tC,vUv+a*uD).rgb*2.; vec2 b=vec2(i<2?1.:-1.,(i&1)==0?1.:-1.); s+=texture2D(tC,vUv+b*uD).rgb; } gl_FragColor=vec4(s/16.*uW,1.); }' });

    const deep = (w, h) => { const t = new T.WebGLRenderTarget(w, h, { type: hdr, minFilter: T.LinearFilter, magFilter: T.LinearFilter }); t.depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType); t.depthTexture.minFilter = t.depthTexture.magFilter = T.NearestFilter; return t; }, flat = (w, h, f) => new T.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: f || hdr, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    let R = null; const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
    const free = () => { if (R) for (const t of [...R.sc, R.ao1, R.ao2, R.vo, R.co, ...R.hi, ...R.ey, ...R.bl, R.ov]) { if (!t) continue; if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); } R = null; };
    const size = (w, h, ow, oh, vol) => { if (R && R.w === w && R.h === h && R.ow === ow && R.oh === oh) return R; const keep = R && R.ow === ow && R.oh === oh ? { hi: R.hi, ey: R.ey, bl: R.bl, ov: R.ov, cur: R.cur } : null; if (keep) { R.hi = []; R.ey = []; R.bl = []; R.ov = null; } free(); const bl = keep ? keep.bl : []; if (!keep) for (let i = 1; i < 7 && (oh >> i) > 7; i++) bl.push(flat(ow >> i, oh >> i)); R = { w, h, ow, oh, sc: [deep(w, h), deep(w, h)], ao1: flat(w >> 1, h >> 1), ao2: flat(w >> 1, h >> 1), vo: flat(w >> 2, h >> 2), co: flat(w, h), hi: keep ? keep.hi : [flat(ow, oh), flat(ow, oh)], ov: keep ? keep.ov : new T.WebGLRenderTarget(ow, oh, { type: hdr, samples: 4 }), ey: keep ? keep.ey : [flat(1, 1), flat(1, 1)], bl, cur: keep ? keep.cur : 0, s: 0, fresh: !keep, n: 0 }; return R; };
    const pvp = M4(), vp = M4(), _i = M4(); let frame = 0, first = true;
    return { get R() { return R; }, mats: Q => mats.filter(m => (m !== aoM || Q.ao) && (m !== volM || Q.vol)), free, size, reset() { first = true; },
      /* Draws one jittered picture and adds it to the history. o: cam, draw(target), dt, still (frames gathered so far, 0 = moving), n (length of the jitter row), ao, vol, shadows, movers, expo */
      frame(o) { const cam = o.cam, r = R; frame = (frame + 1) % 1024; U.uFrame.value = frame % 64; const k = (o.acc ? o.i : frame % (r.w < r.ow ? 32 : 16)) + 1, jx = halton(k, 2) - .5, jy = halton(k, 3) - .5, P = cam.projectionMatrix, e = P.elements, a8 = e[8], a9 = e[9];
        vp.multiplyMatrices(P, cam.matrixWorldInverse); const prev = r.sc[r.s], cur = r.sc[r.s = 1 - r.s]; if (first) pvp.copy(vp);
        U.uPC.value = r.hi[r.cur].texture; U.uPD.value = prev.depthTexture; U.uPVP.value.copy(pvp); U.uPNF.value.set(cam.near, cam.far, first || !o.ssr ? 0 : o.ssr);
        e[8] -= jx * 2 / r.w; e[9] -= jy * 2 / r.h; cam.projectionMatrixInverse.copy(P).invert(); U.uTaa.value = 1; o.draw(cur); U.uTaa.value = 0; e[8] = a8; e[9] = a9; cam.projectionMatrixInverse.copy(P).invert();
        S.tD.value = cur.depthTexture; S.uIP.value.copy(cam.projectionMatrixInverse); S.uIV.value.copy(cam.matrixWorld); S.uNF.value.set(cam.near, cam.far); S.uPx.value.set(1 / r.w, 1 / r.h);
        const j = joinM.uniforms; j.uAO.value = o.ao ? 1 : 0; if (o.ao) { aoM.uniforms.uN.value = o.ao; aoM.uniforms.uPj.value = .5 / Math.tan(cam.fov * Math.PI / 360); S.uPx.value.set(1 / r.ao1.width, 1 / r.ao1.height); pass(aoM, r.ao1); const b = blM.uniforms; b.tC.value = r.ao1.texture; b.uD.value.set(1 / r.ao1.width, 0); pass(blM, r.ao2); b.tC.value = r.ao2.texture; b.uD.value.set(0, 1 / r.ao1.height); pass(blM, r.ao1); j.tAO.value = r.ao1.texture; j.uAOPx.value.set(1 / r.ao1.width, 1 / r.ao1.height); S.uPx.value.set(1 / r.w, 1 / r.h); }
        const L = o.lights; j.uV.value = 0; if (o.vol > 0 && L && L[2].shadow.map && L[3].shadow.map) { vol.uK.value = o.vol; vol.tS1.value = L[2].shadow.map.texture; vol.tS2.value = L[3].shadow.map.texture; vol.uS1.value.copy(L[2].shadow.matrix); vol.uS2.value.copy(L[3].shadow.matrix); vol.uEyeP.value.setFromMatrixPosition(cam.matrixWorld); pass(volM, r.vo); j.uV.value = 1; j.tV.value = r.vo.texture; }
        S.tC.value = cur.texture; pass(joinM, r.co); S.tC.value = r.co.texture;
        const t = taaM.uniforms, H = r.hi[r.cur], N = r.hi[r.cur = 1 - r.cur]; t.tH.value = H.texture; t.uJ.value.set(jx, jy); t.uIVP.value.copy(vp).invert(); t.uPV.value.copy(pvp); t.uOut.value.set(1 / r.ow, 1 / r.oh); t.uE.value = o.expo; t.uAcc.value = o.acc || o.still > 1 ? 1 : 0; t.uA.value = first || r.fresh && !o.acc ? 1 : o.acc ? 1 / (o.i + 1) : o.still > 1 ? 1 / (Math.min(o.still, 90) + 6) : .085; t.uMN.value = Math.min(NM, o.movers.length); o.movers.slice(0, NM).forEach((m, i) => { movers[i].c.set(m.x, m.y, m.z, m.r); movers[i].d.copy(m.d); }); pass(taaM, N); pvp.copy(vp); first = false; r.fresh = false; return N; },
      // exposure factor (1 x 1 picture) and the glow of bright places
      finish(o) { const r = R, C = r.hi[r.cur], e = eyeM.uniforms, A = r.ey[0], B = r.ey[1]; e.tC.value = C.texture; e.tH.value = A.texture; e.uE.value = o.expo; e.uNt.value = U.uNight.value; e.uK.value = o.cut ? 1 : 1 - Math.exp(-Math.min(.1, o.dt || 0) * 1.6); pass(eyeM, B); r.ey.reverse(); let src = C; if (o.bloom) { const d = downM.uniforms, u = upM.uniforms; d.uE.value = o.expo; r.bl.forEach((t, i) => { d.tC.value = src.texture; d.uD.value.set(.5 / t.width, .5 / t.height); d.uF.value = i ? 0 : 1; pass(downM, t); src = t; }); const ac = ren.autoClear; ren.autoClear = false; for (let i = r.bl.length - 1; i > 0; i--) { u.tC.value = r.bl[i].texture; u.uD.value.set(1 / r.bl[i].width, 1 / r.bl[i].height); u.uW.value = .9; pass(upM, r.bl[i - 1]); } ren.autoClear = ac; } return { picture: C.texture, eye: B.texture, bloom: r.bl[0].texture, levels: r.bl.length, depth: r.sc[r.s].depthTexture }; } };
  }
  root.FX = { NOISE, SHADOW, SSR, create };
})(window);
