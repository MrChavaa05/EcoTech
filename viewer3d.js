'use strict';
(() => {
 const canvas=document.getElementById('chair-canvas');
 if(!canvas)return;
 const stage=document.getElementById('viewer-stage'), card=document.getElementById('viewer-card'), layout=document.getElementById('viewer-layout'), status=document.getElementById('viewer-status');
 const pin=document.getElementById('viewer-pin'), pinLabel=document.getElementById('viewer-pin-label'), summary=document.getElementById('viewer-summary'), rotationButton=document.getElementById('rotate-3d');
 const controls=[...layout.querySelectorAll('button')];
 const initialSummary=summary.textContent;
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const PI=Math.PI, clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const vsub=(a,b)=>a.map((x,i)=>x-b[i]), dot=(a,b)=>a.reduce((x,y,i)=>x+y*b[i],0), cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], norm=a=>{let l=Math.hypot(...a)||1;return a.map(x=>x/l)};
 function perspective(fov,aspect,near,far){let f=1/Math.tan(fov/2);return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,(2*far*near)/(near-far),0])}
 function lookAt(eye,target){const z=norm(vsub(eye,target)),x=norm(cross([0,0,1],z)),y=cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1])}
 function mult(a,b){let r=new Float32Array(16);for(let c=0;c<4;c++)for(let row=0;row<4;row++)for(let j=0;j<4;j++)r[c*4+row]+=a[j*4+row]*b[c*4+j];return r}
 const cameras={perspective:{az:.58,el:.25,d:2.62,target:[0,0,.64]},front:{az:0,el:.14,d:2.64,target:[0,0,.64]},side:{az:PI/2,el:.14,d:2.58,target:[0,0,.63]},back:{az:PI,el:.16,d:2.65,target:[0,0,.64]}};
 const features={
  sensor:{az:.62,el:.61,d:1.08,target:[.20,-.07,.77],pos:[.29,-.11,.766],label:'Pantalla biométrica',text:'La pantalla y el sensor se integran en el reposabrazos de madera. Su funcionamiento biométrico todavía es conceptual.'},
  power:{az:1.43,el:.14,d:.95,target:[.225,-.07,.48],pos:[.294,-.076,.467],label:'Módulo AC + USB',text:'El módulo del lateral permite visualizar la ubicación propuesta de las conexiones AC y USB. Las especificaciones eléctricas están por validar.'},
  backrest:{az:.18,el:.16,d:1.63,target:[0,.115,.91],pos:[0,.082,.81],label:'Respaldo acolchado',text:'La estructura de madera rodea el respaldo de textil gris dividido en zonas de apoyo. Su silueta sigue el concepto del diagrama.'},
  base:{az:.65,el:.29,d:1.38,target:[0,0,.18],pos:[.22,-.14,.08],label:'Base metálica',text:'Cinco brazos metálicos y ruedas dobles forman la base del modelo. El diámetro previsto es de 68 cm.'}
 };
 let desired={...cameras.perspective,target:[...cameras.perspective.target]},current={...desired,target:[...desired.target]};
 let selectedFeature=null,auto=false,visible=true,running=false,last=0,needsRender=true,gl,program,batches=[],shadowProgram,shadowBuffer,loc,shadowLoc;
 function fallback(message){status.textContent=message;stage.dataset.ready='false';layout.classList.add('viewer-disabled');controls.forEach(b=>b.disabled=true);canvas.tabIndex=-1;document.getElementById('viewer-help').textContent='Vista de modelo disponible sin WebGL';}
 const vShader='attribute vec3 aPosition;attribute vec3 aNormal;uniform mat4 uVP;varying vec3 p;varying vec3 n;void main(){p=aPosition;n=aNormal;gl_Position=uVP*vec4(aPosition,1.0);}';
 const fShader=`#ifdef GL_FRAGMENT_PRECISION_HIGH
 precision highp float;
 #else
 precision mediump float;
 #endif
 varying vec3 p;varying vec3 n;uniform vec3 uEye;uniform vec3 uColor;uniform float uKind;uniform float uRough;
 float noise(vec2 uv){return fract(sin(dot(uv,vec2(127.1,311.7)))*43758.5453);}
 void main(){vec3 N=normalize(n),V=normalize(uEye-p);vec3 L=normalize(vec3(-.8,-1.,1.55)),F=normalize(vec3(1.2,-.1,.8)),B=normalize(vec3(.7,1.2,1.1));float nl=max(dot(N,L),0.),nf=max(dot(N,F),0.),nb=max(dot(N,B),0.);
 vec3 c=uColor;float rough=uRough;float rim=pow(1.-max(dot(N,V),0.),3.);
 if(uKind<.5){float weave=sin(p.x*640.+p.z*190.)*sin(p.y*690.+p.z*460.);c*=1.+.008*weave+.019*(noise(floor(p.xy*690.+p.z*310.))-.5);}
 else if(uKind<1.5){float g=sin(110.*p.x+35.*p.y+3.*sin(p.z*13.+p.y*15.)+1.3*sin(p.x*33.+p.z*6.));float fine=sin(480.*p.x+140.*p.y+7.*sin(p.z*7.));c*=1.+.066*g+.021*fine;}
 float amb=.47+.13*max(N.z,0.);float key=.50*nl+.19*nf+.15*nb;
 float ao=.76+.24*smoothstep(0.,.34,p.z);vec3 lit=c*(amb+key)*ao;
 vec3 H=normalize(L+V);float spec=pow(max(dot(N,H),0.),mix(90.,10.,rough))*(1.-rough);
 if(uKind>1.5&&uKind<2.5){vec3 R=reflect(-V,N);float band=smoothstep(-.38,.2,R.z);float stripe=pow(max(0.,1.-abs(R.x+.2)*2.8),7.);lit=c*(.46+.39*band+.2*nl)+vec3(.22)*stripe+vec3(.34)*spec;}
 else if(uKind>3.5&&uKind<4.5){lit=c*(.72+.28*nl)+vec3(.17,.21,.22)*spec+vec3(.02)*rim;}
 else if(uKind>4.5){lit=c*(.85+.15*nl);}
 else{lit+=vec3(.19,.16,.13)*spec+vec3(.065,.05,.035)*rim*(.5+.5*nb);}
 gl_FragColor=vec4(clamp(lit,0.,1.),1.);}`;
 const sv='attribute vec3 aPosition;uniform mat4 uVP;varying vec2 xy;void main(){xy=aPosition.xy;gl_Position=uVP*vec4(aPosition,1.0);}';
 const sf='precision mediump float;varying vec2 xy;void main(){float q=length(xy/vec2(.38,.34));float a=.24*exp(-q*q*2.4)+.12*exp(-q*q*.75);gl_FragColor=vec4(.27,.20,.14,a); }';
 function compile(type,src){let s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
 function makeProgram(v,f){let p=gl.createProgram(),vs=compile(gl.VERTEX_SHADER,v),fs=compile(gl.FRAGMENT_SHADER,f);gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p}
 function decode(b64){let str=atob(b64),v=new Uint8Array(str.length);for(let i=0;i<str.length;i++)v[i]=str.charCodeAt(i);return v.buffer}
 function init(){
  gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false,preserveDrawingBuffer:false});
  if(!gl||!window.ECOTECH_MODEL){fallback('Vista estática · WebGL no disponible');return false}
  program=makeProgram(vShader,fShader);shadowProgram=makeProgram(sv,sf);
  loc={p:gl.getAttribLocation(program,'aPosition'),n:gl.getAttribLocation(program,'aNormal'),vp:gl.getUniformLocation(program,'uVP'),eye:gl.getUniformLocation(program,'uEye'),color:gl.getUniformLocation(program,'uColor'),kind:gl.getUniformLocation(program,'uKind'),rough:gl.getUniformLocation(program,'uRough')};
  shadowLoc={p:gl.getAttribLocation(shadowProgram,'aPosition'),vp:gl.getUniformLocation(shadowProgram,'uVP')};
  batches=window.ECOTECH_MODEL.map(m=>{const vb=gl.createBuffer(),ib=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(decode(m.vertices)),gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(decode(m.indices)),gl.STATIC_DRAW);return {...m,vb,ib}});
  shadowBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,shadowBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1.5,-1.5,-.002,1.5,-1.5,-.002,1.5,1.5,-.002,-1.5,-1.5,-.002,1.5,1.5,-.002,-1.5,1.5,-.002]),gl.STATIC_DRAW);
  gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);
  stage.dataset.ready='true';status.textContent='Modelo 3D interactivo';return true
 }
 function render(){
   const rect=canvas.getBoundingClientRect();if(rect.width<1||rect.height<1)return;
   const scale=Math.min(window.devicePixelRatio||1,1.65),w=Math.max(1,Math.round(rect.width*scale)),h=Math.max(1,Math.round(rect.height*scale));
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
   const cameraScale=Math.max(1,.86/(w/h));const d=current.d*cameraScale,t=current.target;
   const eye=[t[0]+d*Math.cos(current.el)*Math.sin(current.az),t[1]-d*Math.cos(current.el)*Math.cos(current.az),t[2]+d*Math.sin(current.el)];
   const vp=mult(perspective(37*PI/180,w/h,.035,25),lookAt(eye,t));
   gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
   gl.useProgram(shadowProgram);gl.uniformMatrix4fv(shadowLoc.vp,false,vp);gl.bindBuffer(gl.ARRAY_BUFFER,shadowBuffer);gl.enableVertexAttribArray(shadowLoc.p);gl.vertexAttribPointer(shadowLoc.p,3,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLES,0,6);gl.disableVertexAttribArray(shadowLoc.p);
   gl.depthMask(true);gl.disable(gl.BLEND);gl.useProgram(program);gl.uniformMatrix4fv(loc.vp,false,vp);gl.uniform3fv(loc.eye,eye);gl.enableVertexAttribArray(loc.p);gl.enableVertexAttribArray(loc.n);
   for(const b of batches){gl.bindBuffer(gl.ARRAY_BUFFER,b.vb);gl.vertexAttribPointer(loc.p,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(loc.n,3,gl.FLOAT,false,24,12);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,b.ib);gl.uniform3fv(loc.color,b.color);gl.uniform1f(loc.kind,b.kind);gl.uniform1f(loc.rough,b.rough);gl.drawElements(gl.TRIANGLES,b.count,gl.UNSIGNED_SHORT,0)}
   if(selectedFeature){const f=features[selectedFeature],p=f.pos;let x=vp[0]*p[0]+vp[4]*p[1]+vp[8]*p[2]+vp[12],y=vp[1]*p[0]+vp[5]*p[1]+vp[9]*p[2]+vp[13],z=vp[3]*p[0]+vp[7]*p[1]+vp[11]*p[2]+vp[15];const sx=(x/z*.5+.5)*rect.width,sy=(.5-y/z*.5)*rect.height;pin.hidden=!(z>0&&sx>20&&sx<rect.width-20&&sy>35&&sy<rect.height-35);pin.style.left=sx+'px';pin.style.top=sy+'px'}else pin.hidden=true;
 }
 function frame(time){running=false;if(!visible)return;let delta=last?clamp((time-last)/1000,0,.045):.016;last=time;if(auto){desired.az+=delta*.27;if(desired.az>PI*4){desired.az-=PI*2;current.az-=PI*2}}
   let smooth=reduced?1:1-Math.exp(-delta*10);let total=0;for(let k of ['az','el','d']){let q=desired[k]-current[k];current[k]+=q*smooth;total+=Math.abs(q)}
   for(let i=0;i<3;i++){let q=desired.target[i]-current.target[i];current.target[i]+=q*smooth;total+=Math.abs(q)}
   if(needsRender||auto||total>.0001){render();needsRender=false}
   if(auto||total>.0001)schedule();else last=0;
 }
 function schedule(){if(!running&&visible){running=true;requestAnimationFrame(frame)}}
 function refresh(){needsRender=true;schedule()}
 function clearFeatures(){selectedFeature=null;pin.hidden=true;summary.textContent=initialSummary;document.querySelectorAll('.feature3d').forEach(b=>{b.classList.remove('active');b.setAttribute('aria-pressed','false')})}
 function selectCamera(key){document.querySelectorAll('.view3d').forEach(b=>{const on=b.dataset.camera===key;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on))})}
 function setAuto(on){auto=on;rotationButton.classList.toggle('active',on);rotationButton.setAttribute('aria-pressed',String(on));rotationButton.setAttribute('aria-label',on?'Pausar giro automático':'Activar giro automático');rotationButton.title=on?'Pausar giro automático':'Giro automático';refresh()}
 function goTo(cam){let a=cam.az;while(a-current.az>PI)a-=2*PI;while(a-current.az<-PI)a+=2*PI;desired={az:a,el:cam.el,d:cam.d,target:[...cam.target]};if(reduced)current={...desired,target:[...desired.target]};refresh()}
 function preset(key){setAuto(false);clearFeatures();selectCamera(key);goTo(cameras[key])}
 function selectFeature(key){setAuto(false);selectCamera('');selectedFeature=key;const f=features[key];summary.textContent=f.text;pinLabel.textContent=f.label;document.querySelectorAll('.feature3d').forEach(b=>{let active=b.dataset.feature===key;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});goTo(f)}
 function zoom(factor){setAuto(false);desired.d=clamp(desired.d*factor,.63,4);refresh()}
 function manual(){setAuto(false);selectCamera('');clearFeatures()}
 try{if(!init())return;}catch(err){console.error('ECOTECH 3D:',err);fallback('Vista estática · Modelo no disponible');return}
 document.querySelectorAll('.view3d').forEach(b=>b.addEventListener('click',()=>preset(b.dataset.camera)));
 document.querySelectorAll('.feature3d').forEach(b=>b.addEventListener('click',()=>selectFeature(b.dataset.feature)));
 document.getElementById('zoom-out-3d').addEventListener('click',()=>zoom(1.18));document.getElementById('zoom-in-3d').addEventListener('click',()=>zoom(.85));
 document.getElementById('reset-3d').addEventListener('click',()=>preset('perspective'));
 rotationButton.addEventListener('click',()=>{if(auto)setAuto(false);else{clearFeatures();selectCamera('');goTo({...cameras.perspective,az:current.az});setAuto(true)}});
 const full=document.getElementById('viewer-fullscreen');
 function fullLabel(on){full.setAttribute('aria-label',on?'Cerrar visor ampliado':'Ampliar visor');full.title=on?'Cerrar visor ampliado':'Ampliar visor';refresh()}
 full.addEventListener('click',async()=>{if(document.fullscreenElement===card){await document.exitFullscreen();return}if(card.classList.contains('expanded')){card.classList.remove('expanded');fullLabel(false);return}try{if(card.requestFullscreen){await card.requestFullscreen();return}}catch(e){}card.classList.add('expanded');fullLabel(true)});
 document.addEventListener('fullscreenchange',()=>fullLabel(document.fullscreenElement===card));
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&card.classList.contains('expanded')){card.classList.remove('expanded');fullLabel(false)}});
 const pointers=new Map();let prevPinch=0;
 canvas.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});prevPinch=0;manual();if(e.pointerType==='mouse')canvas.focus({preventScroll:true})});
 canvas.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;const p=pointers.get(e.pointerId),dx=e.clientX-p.x,dy=e.clientY-p.y;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size>1){let a=[...pointers.values()],distance=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);if(prevPinch>0&&distance>0)desired.d=clamp(desired.d*prevPinch/distance,.63,4);prevPinch=distance}else{desired.az-=dx*.009;desired.el=clamp(desired.el+dy*.007,-.13,1.25)}refresh()});
 function release(e){pointers.delete(e.pointerId);prevPinch=0}
 canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);canvas.addEventListener('lostpointercapture',release);
 canvas.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey&&document.activeElement!==canvas)return;e.preventDefault();zoom(Math.exp(clamp(e.deltaY,-200,200)*.0018))},{passive:false});
 canvas.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','=','Home',' '].includes(e.key)){e.preventDefault();if(e.key==='Home'){preset('perspective');return}if(e.key===' '){rotationButton.click();return}if(e.key==='+'||e.key==='='){zoom(.85);return}if(e.key==='-'){zoom(1.18);return}manual();if(e.key==='ArrowLeft')desired.az+=.18;if(e.key==='ArrowRight')desired.az-=.18;if(e.key==='ArrowUp')desired.el=clamp(desired.el+.14,-.13,1.25);if(e.key==='ArrowDown')desired.el=clamp(desired.el-.14,-.13,1.25);refresh()}});
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback('Vista estática · Visor interrumpido');visible=false});
 canvas.addEventListener('webglcontextrestored',()=>{try{if(init()){layout.classList.remove('viewer-disabled');controls.forEach(b=>b.disabled=false);canvas.tabIndex=0;visible=true;refresh()}}catch(e){fallback('Vista estática · Visor no disponible')}});
 if('ResizeObserver' in window)new ResizeObserver(refresh).observe(stage);else window.addEventListener('resize',refresh);
 if('IntersectionObserver' in window)new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;last=0;needsRender=true;if(visible)schedule()},{rootMargin:'120px'}).observe(stage);
 document.addEventListener('visibilitychange',()=>{last=0;if(!document.hidden)refresh()});
 if(!reduced){selectCamera('');setAuto(true)}else refresh();
})();
