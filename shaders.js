// Shared shader code. All positions are in metres: x is east, y is north, z is up.
export const COMMON = `
precision highp float; precision highp int;
#define PI 3.14159265
uniform vec3 uSun, uSunCol, uCam, uOpen; uniform sampler2D uSky; uniform float uShift, uTime;
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
vec3 unpackLight(vec3 c){return c*c*4.;}
vec3 skyAt(vec3 d){
  float u=atan(d.y,-d.x)/(2.*PI)+.5+uShift, v=asin(clamp(d.z,0.,1.))/(PI*.5);
  return unpackLight(textureGrad(uSky,vec2(u,clamp(v,.004,.996)),vec2(.0004,0.),vec2(0.,.0012)).rgb);
}
vec3 haze(vec3 dir){ float s=max(dot(dir,uSun),0.); return vec3(.66,.76,.90)+vec3(.95,.62,.32)*(pow(s,5.)*.55+pow(s,40.)*.8); }
vec3 fog(vec3 c,vec3 p){
  vec3 v=p-uCam; float d=length(v); vec3 dir=v/max(d,.001);
  float mist=exp(-max(p.z+5.,0.)*.14)*smoothstep(60.,420.,d)*.30;
  float f=1.-exp(-pow(d*.00078,1.08)); f=clamp(f+mist*(1.-f),0.,1.);
  return mix(c,haze(dir),f);
}
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h32(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y);}
float glitter(vec2 p,vec3 n,vec3 v,float d){
  float s=0.; float l=max(0.,log2(max(d,.6)/1.1)); float l0=floor(l);
  for(int i=0;i<2;i++){ float k=l0+float(i); vec2 q=p*(230./exp2(k)); vec2 c=floor(q); vec3 r=h32(c+k*17.);
    vec3 m=normalize(n+(r-.5)*1.7); float a=pow(max(dot(m,normalize(uSun+v)),0.),900.); vec2 o=fract(q)-.5; s+=a*smoothstep(.5,.1,length(o))*(i==0?1.-fract(l):fract(l)); }
  return s;
}
vec3 snowLit(vec3 n,vec3 sky,float vis,float extra){
  float nl=dot(n,uSun); float l=mix(max(nl,0.),max((nl+.16)/1.16,0.),.35);
  return vec3(.86,.885,.92)*(sky*(.80+.20*n.z)+uSunCol*vis*l*vec3(1.,.985,.97)*extra);
}`;
export const QUANT_VS = `
in vec3 nrm8; in vec2 uv0;
uniform vec3 uLo, uSize;
vec3 world(){return uLo+position*uSize;}`;

export const terrain = {
vs:`uniform vec4 uNear; out vec3 vP; out vec3 vN; out vec2 vL; in vec3 nrm;
void main(){ vP=position; vN=nrm; vL=(position.xy-uNear.xy)/uNear.z; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
fs:`in vec3 vP,vN; in vec2 vL; out vec4 o; uniform sampler2D uLSky,uLSun,uMask,uSnowN,uSnowN2,uRoad,uTrack; uniform float uTx;
void main(){
  vec3 v=uCam-vP; float d=length(v); v/=d; vec2 p=vP.xy; vec3 n=normalize(vN);
  vec3 sky=unpackLight(texture(uLSky,vL).rgb); float vis=texture(uLSun,vL).r; vec3 mk=texture(uMask,vL).rgb;
  vec2 a=texture(uSnowN,p*.43).xy*2.-1., b=texture(uSnowN,p.yx*1.7+.3).xy*2.-1., c=texture(uSnowN2,p*3.1).xy*2.-1.;
  float f1=1./(1.+d*.03), f2=1./(1.+d*d*.012);
  vec2 g=a*.16*f1+b.yx*.13*f1+c*.17*f2; g+=(vec2(vn(p*9.),vn(p*9.+31.))-.5)*.10*f1;
  float packed=max(mk.b,mk.g*.8);
  g*=1.+packed*1.3;
  float t0=texture(uTrack,vL).r; vec2 e=vec2(uTx,0.);
  vec2 tg=vec2(texture(uTrack,vL+e.xy).r-texture(uTrack,vL-e.xy).r,texture(uTrack,vL+e.yx).r-texture(uTrack,vL-e.yx).r);
  n=normalize(n+vec3(g,0.)+vec3(tg*.9,0.));
  float occ=1.-.30*t0-.05*packed;
  vec3 col=snowLit(n,sky,vis,1.)*occ;
  // blue light that comes through the snow in the bottom of the tracks
  col=mix(col,col*vec3(.86,.94,1.05),t0*.6);
  // paving that shows through on the path, and the wet road
  float pv=smoothstep(.62,.95,mk.b+vn(p*3.)*.35-.18+vn(p*14.)*.16)*smoothstep(.55,.9,mk.b)*smoothstep(.30,.62,vn(p*1.3+4.)*.6+vn(p*4.)*.4);
  vec2 pq=p*vec2(5.,9.); pq.x+=step(1.,mod(pq.y,2.))*.5; vec2 pf=abs(fract(pq)-.5); float joint=smoothstep(.5,.42,max(pf.x,pf.y));
  vec3 lightE=sky+uSunCol*vis*max(dot(n,uSun),0.);
  col=mix(col,vec3(.17,.165,.16)*(.6+.5*h12(floor(pq)))*mix(.5,1.,joint)*lightE,pv*.55);
  float cross_=(p.y-21.-.422*p.x)/1.085; float lane=exp(-pow((abs(abs(cross_)-1.75)-.75)/.42,2.));
  float rd=mk.r*clamp(.35+lane*.75-vn(p*1.1)*.30-vn(p*5.)*.18,0.,1.);
  vec3 asp=lin(texture(uRoad,p*.45).rgb)*.42; col=mix(col,asp*lightE+skyAt(reflect(-v,vec3(0,0,1)))*.05,rd);
  float gl=glitter(p,n,v,d)*vis*(1.-rd)*(1.-pv); col+=uSunCol*gl*7.;
  o=vec4(fog(col,vP),1.);
}`};

export const ground = {   // the ground farther away, and the frozen lake
vs:`out vec3 vP; out vec3 vN; in vec3 nrm; void main(){ vP=position; vN=nrm; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
fs:`in vec3 vP,vN; out vec4 o; uniform sampler2D uSnowN; uniform vec4 uNear;
void main(){
  vec3 v=uCam-vP; float d=length(v); v/=d; vec3 n=normalize(vN); vec2 p=vP.xy;
  float lake=smoothstep(-5.34,-5.46,vP.z);
  vec2 g=(texture(uSnowN,p*.43).xy*2.-1.)*.16/(1.+d*.03)+(vec2(vn(p*.21),vn(p*.21+9.))-.5)*.10;
  n=normalize(n+vec3(g*(1.-lake*.6),0.));
  vec3 col=snowLit(n,uOpen,1.,1.);
  float rd=1.-smoothstep(3.2,4.2,abs(p.y-21.-.422*p.x)/1.085); col=mix(col,vec3(.17,.175,.19)*(uOpen+uSunCol*.2),rd*.6*step(abs(p.x),400.));
  float ice=smoothstep(.50,.62,vn(p*.011+3.)*.6+vn(p*.037)*.28+vn(p*vec2(.12,.02))*.16);
  vec3 r=reflect(-v,normalize(vec3((vn(p*.8)-.5)*.02,(vn(p*.8+7.)-.5)*.02,1.))); float fr=.04+.96*pow(1.-max(v.z,0.),5.);
  vec3 icec=vec3(.10,.15,.19)*uOpen*1.4+skyAt(r)*fr; col=mix(col,icec,lake*ice*.85);
  col+=uSunCol*glitter(p,n,v,d)*5.*(1.-lake*ice);
  o=vec4(fog(col,vP),1.);
}`};

export const solid = {
vs:QUANT_VS+`in vec2 uv1; out vec3 vP,vN; out vec2 vU,vL; void main(){ vP=world(); vN=nrm8; vU=uv0; vL=uv1; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
fs:`in vec3 vP,vN; in vec2 vU,vL; out vec4 o; uniform sampler2D uLSky,uLSun,uTex,uSnowN,uWin; uniform vec3 uCol; uniform float uRep,uBump,uGloss; uniform int uKind;
vec3 bump(vec3 n,float h){ vec3 dx=dFdx(vP),dy=dFdy(vP); vec3 r1=cross(dy,n),r2=cross(n,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*n-g); }
void main(){
  vec3 n=normalize(vN); vec3 v=uCam-vP; float d=length(v); v/=d; vec3 sky=unpackLight(texture(uLSky,vL).rgb); float sun=texture(uLSun,vL).r; vec3 col;
  float nl0=max(dot(n,uSun),.05);
  if(uKind==1){                       // snow
    vec2 q=vP.xy+vP.z*vec2(.7,.4); vec2 g=(texture(uSnowN,q*.43).xy*2.-1.)*.16+(texture(uSnowN,q.yx*1.7).xy*2.-1.)*.12; g/=1.+d*.03; vec3 m=normalize(n+vec3(g,0.));
    col=snowLit(m,sky,min(sun/nl0,1.),1.); col+=uSunCol*glitter(q,m,v,d)*min(sun*3.,1.)*6.;
  } else if(uKind==2){                // window glass in front of a room
    vec3 r=reflect(-v,n); float f=.05+.95*pow(1.-max(dot(n,v),0.),5.); r.z=abs(r.z); vec3 rm=lin(texture(uWin,vec2(fract(vU.x*.5),fract(vU.y*.6))).rgb);
    vec3 cur=vec3(.30,.29,.27)*(sky+uSunCol*sun)*smoothstep(.38,.5,abs(fract(vU.x*.69)-.5)); col=vec3(.012,.014,.018)+cur*.5+skyAt(r)*f*.85+rm*.05;
  } else {
    vec3 al=uCol; vec3 m=n;
    if(uRep>0.){ vec4 t=texture(uTex,vU*uRep); al*=lin(t.rgb); m=bump(n,dot(t.rgb,vec3(.33))*uBump*clamp(1.-d*.02,0.,1.)); }
    else { float q=vn(vP.xy*3.+vP.z*4.)*.6+vn(vP.xy*17.+vP.z*21.)*.4; al*=.88+.24*q; }
    col=al*(sky+uSunCol*sun*clamp(dot(m,uSun)/nl0,0.,2.));
    // frost and thin snow on parts that face up
    float up=smoothstep(.35,.8,n.z)*uRep; col=mix(col,vec3(.8)*(sky+uSunCol*sun),clamp(up,0.,1.)*.85);
    if(uGloss>0.){ vec3 r=reflect(-v,n); r.z=abs(r.z); float f=uGloss+(1.-uGloss)*pow(1.-max(dot(n,v),0.),5.); col+=skyAt(r)*f*.5*min(sky.b*1.5,1.)+uSunCol*pow(max(dot(reflect(-v,n),uSun),0.),90.)*sun*2.*uGloss*10.; }
  }
  o=vec4(fog(col,vP),1.);
}`};

export const plants = {
vs:QUANT_VS+`in vec4 light; out vec3 vP,vN; out vec2 vU; out vec4 vC; uniform float uLeaf; void main(){ vP=world(); vN=nrm8; vU=uv0; vC=light;
  float w=uLeaf*uv0.x*uv0.x; vP.xy+=w*vec2(sin(uTime*1.1+vP.x*.9+vP.z),cos(uTime*.9+vP.y*.8+vP.z*.7))*.022; vP.z+=w*sin(uTime*1.5+vP.x*1.7+vP.y)*.014;
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
fs:`in vec3 vP,vN; in vec2 vU; in vec4 vC; out vec4 o; uniform sampler2D uTex; uniform float uLeaf;
void main(){ vec3 sky=unpackLight(vC.rgb); float sun=vC.a; vec3 n=normalize(vN); vec3 al; float a=1.;
  if(uLeaf>.5){ vec4 t=texture(uTex,vU); a=clamp((t.a-.42)/max(fwidth(t.a),1e-3)+.5,0.,1.); if(a<.04) discard; al=lin(t.rgb)*vec3(.95,1.,.95); sun=sun*.9+.03; }
  else { vec4 t=texture(uTex,vU*vec2(1.,.6)); al=lin(t.rgb)*vec3(.62,.55,.52); float s=smoothstep(.45,.8,n.z+(vn(vP.xy*30.+vP.z*20.)-.5)*.5); al=mix(al,vec3(.84,.87,.9),s*.9); }
  vec3 v=normalize(uCam-vP); float back=pow(max(dot(-v,uSun),0.),6.)*sun*uLeaf;
  vec3 col=al*(sky*1.05+uSunCol*sun)+al*uSunCol*back*.5; o=vec4(fog(col,vP),a); }`};

export const farTrees = {
vs:`in vec4 aP; in vec3 aQ; out vec2 vU; out vec3 vP; out float vS; void main(){ vec3 b=aP.xyz; vec2 r=normalize(vec2(uCam.y-b.y,b.x-uCam.x)); float h=aP.w; vec2 q=position.xy; 
  vP=b+vec3(-r*q.x*h*.80*aQ.y,0.)+vec3(0.,0.,q.y*h*1.0667); vU=vec2((aQ.x+q.x+.5)/6.,q.y); vS=aQ.z; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
fs:`in vec2 vU; in vec3 vP; in float vS; out vec4 o; uniform sampler2D uTex; void main(){ vec4 t=texture(uTex,vU); float a=clamp((t.a-.30)/max(fwidth(t.a),1e-3)+.5,0.,1.); if(a<.05) discard; vec3 c=t.rgb*t.rgb*1.05*vS; o=vec4(fog(c,vP),a);}`};

export const dome = {
vs:`out vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`,
fs:`in vec3 vD; out vec4 o; void main(){ vec3 d=normalize(vD); vec3 c=skyAt(d); float s=max(dot(d,uSun),0.); c=mix(c,haze(d),exp(-max(d.z,0.)*17.)*.85);
  c+=vec3(1.,.80,.52)*(pow(s,2200.)*60.+pow(s,220.)*1.3+pow(s,24.)*.35); o=vec4(c,1.); }`};

// Moving things. The light comes from the light map at the place where they are.
export const mover = {
vs:QUANT_VS+`uniform mat4 uM; out vec3 vP,vN,vO; out vec2 vU; void main(){ vec3 q=world(); vO=q; vP=(uM*vec4(q,1.)).xyz; vN=mat3(uM)*nrm8; vU=uv0; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
fs:`in vec3 vP,vN,vO; in vec2 vU; out vec4 o; uniform vec3 uCol,uLit; uniform float uVis,uRep,uGloss,uCloth; uniform sampler2D uTex;
void main(){ vec3 n=normalize(vN),v=normalize(uCam-vP); vec3 al=uCol; if(uRep>0.) al*=lin(texture(uTex,vU*uRep).rgb);
  if(uCloth>0.){ vec2 k=vU*vec2(150.,170.); al*=.75+.5*vn(k); n=normalize(n+(vec3(vn(vO.xz*42.),vn(vO.yx*42.),vn(vO.zy*42.))-.5)*.5); }
  float nl=max(dot(n,uSun),0.); vec3 amb=uLit*mix(vec3(.62,.64,.68),vec3(1.08),n.z*.5+.5); vec3 c=al*(amb+uSunCol*uVis*nl);
  float f=pow(1.-max(dot(n,v),0.),4.); c+=uLit*f*(uCloth>0.?.10:.05); vec3 r=reflect(-v,n); if(uGloss>0.){ r.z=abs(r.z); c+=skyAt(r)*(uGloss+.6*f)*.6+uSunCol*uVis*pow(max(dot(r,uSun),0.),120.)*8.*uGloss; }
  if(uCloth>0.){ float sn=smoothstep(.72,.95,n.z)*step(.93,vn(vO.xy*38.)+.25*vn(vO.xy*130.)); c=mix(c,vec3(.86)*(uLit+uSunCol*uVis*.4),sn*.8); }
  o=vec4(fog(c,vP),1.); }`};
const GROUND_HEIGHT = `uniform sampler2D uH; uniform vec4 uNear;
float gh(vec2 p){ vec2 q=clamp((p-uNear.xy)/uNear.z,0.,1.)*(uNear.w-1.); ivec2 i=ivec2(min(floor(q),vec2(uNear.w-2.))); vec2 f=q-vec2(i);
  return mix(mix(texelFetch(uH,i,0).r,texelFetch(uH,i+ivec2(1,0),0).r,f.x),mix(texelFetch(uH,i+ivec2(0,1),0).r,texelFetch(uH,i+ivec2(1,1),0).r,f.x),f.y); }
vec3 castTo(vec3 p){ float t=0.; for(int i=0;i<7;i++){ vec3 q=p-uSun*t; t+=(q.z-gh(q.xy))*2.2; t=clamp(t,0.,14.); } vec3 q=p-uSun*t; q.z=gh(q.xy)+.04; return q; }`;
export const SKIN = `in vec3 nor; in float fur; in vec4 bi; in vec4 bw; uniform mat4 uB[12];
mat4 skin(){ ivec4 b=ivec4(bi+.5); vec4 w=bw/dot(bw,vec4(1.)); return uB[b.x]*w.x+uB[b.y]*w.y+uB[b.z]*w.z+uB[b.w]*w.w; }`;
export const shadow = {
vs:QUANT_VS+GROUND_HEIGHT+`uniform mat4 uM; void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(castTo((uM*vec4(world(),1.)).xyz),1.); }`,
dogvs:SKIN+GROUND_HEIGHT+`void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(castTo((skin()*vec4(position+nor*fur*.4,1.)).xyz),1.); }`,
fs:`out vec4 o; uniform vec3 uShade; void main(){ o=vec4(uShade,1.); }`};
export const dog = {
vs:SKIN+`in float shell; out vec3 vP,vN,vR; out float vH,vF; void main(){ mat4 m=skin(); vH=shell; vF=fur; vR=position; vec3 q=position+nor*(fur*shell); q.z-=fur*shell*shell*.75*step(.03,fur); q.x-=fur*shell*shell*.35;
  vP=(m*vec4(q,1.)).xyz; vN=mat3(m)*nor; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
fs:`in vec3 vP,vN,vR; in float vH,vF; out vec4 o; uniform vec3 uLit; uniform float uVis;
float h13(vec3 p){ uvec3 q=uvec3(ivec3(floor(p))+4096)*uvec3(1664525u,22695477u,214013u)+1013904223u; q.x+=q.y*q.z; q.y+=q.z*q.x; q.z+=q.x*q.y; q^=q>>16u; q.x+=q.y*q.z; return float(q.x>>8u)/16777216.; }
void main(){ vec3 n=normalize(vN),v=normalize(uCam-vP); float a=1.; vec3 c0=floor(vR*260.); 
  if(vH>0.){ float r=1e3,l=0.; vec3 q=vR*260.; vec3 f=fract(q)-.5; l=h13(c0); r=length(f+vec3(h13(c0+7.),h13(c0+13.),h13(c0+19.))*.5-.25); float len=.45+.55*l; if(vH>len||r>.62*(1.-vH/len*.72)) discard; }
  float col=.55+.6*h13(c0+3.); vec3 al=vec3(.034,.033,.036)*col*(1.+vH*1.9)*(vF>.04?1.35:1.);
  float snow=step(.965,h13(floor(vR*120.)))*smoothstep(.1,.7,n.z)*step(.55,vH); al=mix(al,vec3(.75),snow*.8);
  vec3 T=normalize(cross(n,vec3(0.,1.,.2))); vec3 h=normalize(uSun+v); float s=sqrt(max(1.-pow(dot(T,h),2.),0.)); float nl=clamp(dot(n,uSun)*.75+.25,0.,1.);
  float ao=mix(.35,1.,vH); vec3 amb=uLit*mix(vec3(.55),vec3(1.1),n.z*.5+.5)*ao; vec3 c=al*(amb+uSunCol*uVis*nl*1.3*ao)+vec3(1.)*(pow(s,38.)*.030*uSunCol*uVis*nl+pow(1.-max(dot(n,v),0.),3.)*uLit*.022)*ao;
  o=vec4(fog(c,vP),1.); }`};
export const gifts = {
vs:QUANT_VS+`in vec4 aP; in vec4 aC; out vec3 vP,vN; out vec4 vC; out vec2 vU; void main(){ float c=cos(aP.w),s=sin(aP.w); vec3 q=world()*1.25; q.xy=mat2(c,s,-s,c)*q.xy; vP=q+aP.xyz; vN=nrm8; vN.xy=mat2(c,s,-s,c)*vN.xy; vC=aC; vU=uv0; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
fs:`in vec3 vP,vN; in vec4 vC; in vec2 vU; out vec4 o; uniform vec3 uCol; uniform float uRib; void main(){ vec3 n=normalize(vN),v=normalize(uCam-vP); vec3 al=uRib>1.5?vec3(.86):uRib>.5?vec3(.80,.62,.22):vC.rgb; vec3 c=al*(uOpen*.95*(.7+.3*n.z)+uSunCol*vC.a*max(dot(n,uSun),0.)); vec3 r=reflect(-v,n); r.z=abs(r.z); c+=skyAt(r)*.06+uSunCol*vC.a*pow(max(dot(r,uSun),0.),40.)*.5; o=vec4(fog(c,vP),1.); }`};
export const points = {
vs:`in vec4 aS; uniform float uPx,uDust; uniform vec3 uVel; out float vA; out float vB; void main(){
  vec3 box=vec3(26.,26.,14.); vec3 q=aS.xyz*box+vec3(sin(uTime*.6+aS.w*40.)*.5+uTime*.45,cos(uTime*.5+aS.w*60.)*.5+uTime*.2,-uTime*(.55+.5*aS.w)); vec3 p=mod(q-uCam+box*.5,box)-box*.5+uCam;
  vec4 e=viewMatrix*vec4(p,1.); float d=length(e.xyz); gl_Position=projectionMatrix*e; float s=mix(.007,.017,aS.w); gl_PointSize=max(uPx*s/max(-e.z,.05),1.2); 
  vec3 v=normalize(p-uCam); vA=smoothstep(13.,6.,d)*smoothstep(.25,1.,d)*min(1.,uPx*s/max(-e.z,.05)/1.2); vB=.75+pow(max(dot(v,uSun),0.),8.)*5.+step(.93,fract(aS.w*91.+uTime*(1.+aS.x)))*1.6; }`,
fs:`in float vA,vB; out vec4 o; void main(){ float r=length(gl_PointCoord-.5); float a=smoothstep(.5,.12,r)*vA*.8; o=vec4((uOpen+uSunCol*.10)*vB*a,a); }`};
export const spray = {
vs:`in vec4 aS; in float aL; uniform float uPx; out float vA; void main(){ vec4 e=viewMatrix*vec4(aS.xyz,1.); gl_Position=projectionMatrix*e; gl_PointSize=min(uPx*aS.w/max(-e.z,.15),160.); vA=aL; }`,
fs:`in float vA; out vec4 o; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=pow(max(1.-r,0.),1.6)*vA; o=vec4((uOpen*.95+uSunCol*.14)*a,a); }`};
export const post = {
vs:`out vec2 vU; void main(){ vU=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`,
down:`in vec2 vU; out vec4 o; uniform sampler2D uT; uniform vec2 uPx1; uniform float uFirst; vec3 s(vec2 d){ vec3 c=texture(uT,vU+d*uPx1).rgb; if(uFirst>.5){ c=min(c,vec3(40.)); float l=max(c.r,max(c.g,c.b)); c*=smoothstep(1.25,3.2,l); } return c; }
 void main(){ o=vec4((s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(0.))*2.+s(vec2(-2,0))*.5+s(vec2(2,0))*.5+s(vec2(0,-2))*.5+s(vec2(0,2))*.5)*.125,1.); }`,
up:`in vec2 vU; out vec4 o; uniform sampler2D uT; uniform vec2 uPx1; void main(){ vec3 c=vec3(0.); for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){ float w=(2.-abs(float(x)))*(2.-abs(float(y)))/16.; c+=texture(uT,vU+vec2(x,y)*uPx1).rgb*w; } o=vec4(c,1.); }`,
final:`in vec2 vU; out vec4 o; uniform sampler2D uT,uBl; uniform float uBlur,uFade,uHit,uAsp;
vec3 aces(vec3 c){ const mat3 A=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777); const mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c=A*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(B*c,0.,1.); }
void main(){ vec2 q=vU-.5; vec3 c=vec3(0.); float w=0.; float j=h12(gl_FragCoord.xy+fract(uTime)*61.); float k=uBlur*dot(q,q);
  for(int i=0;i<7;i++){ float t=(float(i)+j)/7.; vec2 u=vU-q*k*t; vec2 ca=q*dot(q,q)*.006; c+=vec3(texture(uT,u+ca).r,texture(uT,u).g,texture(uT,u-ca).b); w+=1.; } c/=w;
  c+=texture(uBl,vU).rgb*.075; c*=.90; vec2 z=q*vec2(uAsp,1.)*.9; c*=mix(1.,.62,smoothstep(.25,1.15,length(z)));
  c=aces(c*1.5); c=pow(c,vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),.16); float l=dot(c,vec3(.3,.6,.1)); c=mix(vec3(l),c,1.07);
  c+=(h12(gl_FragCoord.xy+fract(uTime*7.)*317.)-.5)*.030*(1.-l*.5);
  float s=vn(vU*vec2(uAsp,1.)*7.)*.6+vn(vU*vec2(uAsp,1.)*23.)*.4; c=mix(c,vec3(.93,.95,.98),smoothstep(1.-uHit*.75,1.05-uHit*.55,s)*step(.01,uHit));
  o=vec4(mix(c,vec3(.93,.95,.98),uFade),1.); }`};
