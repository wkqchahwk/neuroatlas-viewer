'use strict';
// Retained geometry: step changes only touch uniforms; no mesh tessellation or
// Plotly scene reconstruction on the playback path. Coordinates stay MNI mm.
window.CircuitGPU=(()=>{
 const instances=new WeakMap();
 function bounds(items){const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];let count=0;for(const item of items)for(const p of item.geometry.vertices){count++;for(let d=0;d<3;d++){min[d]=Math.min(min[d],p[d]);max[d]=Math.max(max[d],p[d]);}}return count?{min,max,center:min.map((x,d)=>(x+max[d])/2),radius:Math.max(2,Math.hypot(...min.map((x,d)=>max[d]-x))*.7)}:null;}
 // Match the actual screen projection, not the diagonal of a 3D bounding box.
 function fit(items,width,height,yaw,pitch){
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),r=[cy,sy,0],u=[-sy*sp,cy*sp,cp],z=[sy*cp,-cy*cp,sp],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];let count=0;
  for(const item of items)for(const p of item.geometry.vertices){count++;for(const [i,axis]of [r,u,z].entries()){const v=axis.reduce((s,x,d)=>s+x*p[d],0);min[i]=Math.min(min[i],v);max[i]=Math.max(max[i],v);}}
  if(!count)return null;const mid=min.map((x,i)=>(x+max[i])/2),aspect=Math.max(1,width)/Math.max(1,height),radius=Math.max(2,(max[0]-min[0])/2/Math.max(1,aspect),(max[1]-min[1])/2/Math.min(1,aspect))/0.84;
  return {center:[0,1,2].map(d=>r[d]*mid[0]+u[d]*mid[1]+z[d]*mid[2]),radius};
 }
 const vertex=`attribute vec3 position;attribute vec3 normal;uniform mat4 matrix;varying vec3 n;void main(){n=normal;gl_Position=matrix*vec4(position,1.0);}`;
 const fragment=`precision mediump float;varying vec3 n;uniform vec4 color;uniform float picking;void main(){float light=.72+.28*abs(dot(normalize(n),normalize(vec3(.3,-.5,.8))));gl_FragColor=vec4(color.rgb*mix(light,1.0,picking),color.a);}`;
 function create(host,options={}){
  const canvas=document.createElement('canvas');canvas.setAttribute('aria-label',options.label||'회로 뇌 3D · 드래그로 회전, 두 손가락으로 확대');canvas.draggable=false;canvas.style.cssText='width:100%;height:100%;display:block;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none';
  // Safari can select the canvas as a replaced element while it is dragged.
  // Block native selection/dragging only on this interaction surface.
  canvas.addEventListener('selectstart',e=>e.preventDefault());
  canvas.addEventListener('dragstart',e=>e.preventDefault());
  const gl=canvas.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:false});if(!gl)return null;
  function shader(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
  const program=gl.createProgram(),vs=shader(gl.VERTEX_SHADER,vertex),fs=shader(gl.FRAGMENT_SHADER,fragment);gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  const loc={position:gl.getAttribLocation(program,'position'),normal:gl.getAttribLocation(program,'normal'),matrix:gl.getUniformLocation(program,'matrix'),color:gl.getUniformLocation(program,'color'),picking:gl.getUniformLocation(program,'picking')};
  host.replaceChildren(canvas);const uint=gl.getExtension('OES_element_index_uint');
  const state={canvas,gl,meshes:[],key:null,frame:0,yaw:-.87,pitch:.48,zoom:1,center:[0,0,0],radius:100,projectionSize:null,selection:null,draws:0,uploads:0,lost:false,restoreCamera:host._cameraBeforeLoss||null};delete host._cameraBeforeLoss;
  function buffer(data){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);return b;}
  const retained=new Map();let retainedBytes=0;
  state.hasGeometry=geometry=>retained.has(geometry);
  function upload(item){
   const g=item.geometry,v=g.vertices,f=g.faces,c=g.columns,vertexCount=c?c.x.length:v.length,faceCount=c?c.i.length:f.length,normals=new Float32Array(vertexCount*3),positions=new Float32Array(vertexCount*3),indices=new Uint32Array(faceCount*3),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
   for(let i=0;i<vertexCount;i++)for(let d=0;d<3;d++){const value=c?c[['x','y','z'][d]][i]:v[i][d];positions[i*3+d]=value;lo[d]=Math.min(lo[d],value);hi[d]=Math.max(hi[d],value);}g.bounds={min:lo,max:hi};
   function accumulate(a,b,d,ax,ay,az,bx,by,bz,cx,cy,cz){const ux=bx-ax,uy=by-ay,uz=bz-az,wx=cx-ax,wy=cy-ay,wz=cz-az,nx=uy*wz-uz*wy,ny=uz*wx-ux*wz,nz=ux*wy-uy*wx;for(const index of [a,b,d]){normals[index*3]+=nx;normals[index*3+1]+=ny;normals[index*3+2]+=nz;}}
   for(let n=0;n<faceCount;n++){const a=c?c.i[n]:f[n][0],b=c?c.j[n]:f[n][1],d=c?c.k[n]:f[n][2];indices[n*3]=a;indices[n*3+1]=b;indices[n*3+2]=d;if(c)accumulate(a,b,d,c.x[a],c.y[a],c.z[a],c.x[b],c.y[b],c.z[b],c.x[d],c.y[d],c.z[d]);else accumulate(a,b,d,v[a][0],v[a][1],v[a][2],v[b][0],v[b][1],v[b][2],v[d][0],v[d][1],v[d][2]);}
   for(let i=0;i<normals.length;i+=3){const len=Math.hypot(normals[i],normals[i+1],normals[i+2])||1;normals[i]/=len;normals[i+1]/=len;normals[i+2]/=len;}
   // WebGL 1 on older devices may lack 32-bit element indices. Expand only once.
   let position,normal,index=null,type,count=faceCount*3,bytes;
   if(vertexCount<=65535||uint){position=buffer(positions);normal=buffer(normals);index=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);const elements=vertexCount<=65535?new Uint16Array(indices):indices;gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,elements,gl.STATIC_DRAW);type=vertexCount<=65535?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT;bytes=positions.byteLength+normals.byteLength+elements.byteLength;}
   else{const p=new Float32Array(count*3),n=new Float32Array(count*3);for(let j=0;j<count;j++){p.set(positions.subarray(indices[j]*3,indices[j]*3+3),j*3);n.set(normals.subarray(indices[j]*3,indices[j]*3+3),j*3);}position=buffer(p);normal=buffer(n);bytes=p.byteLength+n.byteLength;}
   state.uploads++;return {...item,position,normal,index,type,count,bytes};
  }
  function free(m){gl.deleteBuffer(m.position);gl.deleteBuffer(m.normal);if(m.index)gl.deleteBuffer(m.index);}
  function release(){for(const m of options.retainMeshes?retained.values():state.meshes)free(m);retained.clear();retainedBytes=0;state.meshes=[];}
  function depthScale(axis){
   let extent=1;for(const m of state.meshes){const b=m.geometry.bounds;if(!b)continue;for(let n=0;n<8;n++){const p=[0,1,2].map(d=>((n&(1<<d))?b.max[d]:b.min[d])-state.center[d]);extent=Math.max(extent,Math.abs(axis.reduce((sum,v,d)=>sum+v*p[d],0)));}}
   return .95/extent; // Orthographic depth covers the scene independently of screen zoom.
  }
  function matrix(){
   const cy=Math.cos(state.yaw),sy=Math.sin(state.yaw),cp=Math.cos(state.pitch),sp=Math.sin(state.pitch),r=[cy,sy,0],u=[-sy*sp,cy*sp,cp],z=[sy*cp,-cy*cp,sp],aspect=canvas.width/canvas.height,s=state.zoom/state.radius,scale=[s*(state.projectionSize||Math.min(canvas.clientWidth,canvas.clientHeight))/Math.max(1,canvas.clientWidth),s*(state.projectionSize||Math.min(canvas.clientWidth,canvas.clientHeight))/Math.max(1,canvas.clientHeight),depthScale(z)],m=new Float32Array(16);
   for(let d=0;d<3;d++){m[d*4]=r[d]*scale[0];m[d*4+1]=u[d]*scale[1];m[d*4+2]=-z[d]*scale[2];}m[12]=-r.reduce((a,x,d)=>a+x*state.center[d],0)*scale[0];m[13]=-u.reduce((a,x,d)=>a+x*state.center[d],0)*scale[1];m[14]=z.reduce((a,x,d)=>a+x*state.center[d],0)*scale[2];m[15]=1;return m;
  }
  function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);}
  function draw(pick=false){
   if(state.lost)return;const rect=canvas.getBoundingClientRect(),ratio=Math.min(window.devicePixelRatio||1,1.5),w=Math.max(1,Math.round(rect.width*ratio)),h=Math.max(1,Math.round(rect.height*ratio));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
   gl.viewport(0,0,w,h);gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.useProgram(program);gl.uniformMatrix4fv(loc.matrix,false,matrix());gl.uniform1f(loc.picking,pick?1:0);gl.enableVertexAttribArray(loc.position);gl.enableVertexAttribArray(loc.normal);
   gl.disable(gl.DITHER);if(pick){gl.disable(gl.BLEND);gl.depthMask(true);}else{gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);}
   // First draw opaque selected structures with depth writes, then transparent
   // context. Background never hides selected structures or intercepts picking.
   const cp=Math.cos(state.pitch),zAxis=[Math.sin(state.yaw)*cp,-Math.cos(state.yaw)*cp,Math.sin(state.pitch)];
   const depth=m=>{const b=m.geometry.bounds;return b?zAxis.reduce((sum,v,d)=>sum+v*(b.min[d]+b.max[d])/2,0):0;};
   // Opaque surfaces write depth first. Transparent objects blend back-to-front.
   const meshes=pick?state.meshes.filter(m=>m.meta):[...state.meshes].sort((a,b)=>(b.opacity>=.9)-(a.opacity>=.9)||depth(a)-depth(b));
   for(const m of meshes){if(m.opacity<=0)continue;const id=state.meshes.indexOf(m)+1,c=pick?[(id&255)/255,((id>>8)&255)/255,((id>>16)&255)/255]:rgb(m.color);if(!pick)gl.depthMask(m.opacity>=.9);gl.uniform4f(loc.color,c[0],c[1],c[2],pick?1:m.opacity);gl.bindBuffer(gl.ARRAY_BUFFER,m.position);gl.vertexAttribPointer(loc.position,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,m.normal);gl.vertexAttribPointer(loc.normal,3,gl.FLOAT,false,0,0);if(m.index){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.index);gl.drawElements(gl.TRIANGLES,m.count,m.type,0);}else gl.drawArrays(gl.TRIANGLES,0,m.count);}
   gl.depthMask(true);state.draws++;state.onDraw?.();
  }
  function request(){if(!state.frame)state.frame=requestAnimationFrame(()=>{state.frame=0;draw();});}
  function fitItems(items,resetZoom=true){const rect=canvas.getBoundingClientRect();let fitting=items.map(item=>window.NeuralAxis?.fitGeometry?{...item,geometry:window.NeuralAxis.fitGeometry(item)}:item);if(options.boundsOnly){const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(const item of items){const b=item.geometry.bounds;if(b)for(let d=0;d<3;d++){min[d]=Math.min(min[d],b.min[d]);max[d]=Math.max(max[d],b.max[d]);}}if(Number.isFinite(min[0])){const corners=[];for(let n=0;n<8;n++)corners.push([0,1,2].map(d=>(n&(1<<d))?max[d]:min[d]));fitting=[{geometry:{vertices:corners}}];}}const b=fit(fitting,rect.width,rect.height,state.yaw,state.pitch);if(!b)return false;state.fitItems=items;state.projectionSize=Math.max(1,Math.min(rect.width,rect.height));state.center=b.center;state.radius=b.radius;if(resetZoom)state.zoom=1;request();return true;}
  state.fitOverview=(resetZoom=true)=>{fitItems(state.overviewItems||[],resetZoom);state.focusedNode=null;};
  state.fitNode=id=>{const selected=state.meshes.filter(m=>m.node===id).map(m=>['pam50','spine-amu7t'].includes(m.geometry.source_atlas)?m:{...m,neuralAxisScene:false});if(!fitItems(selected))return false;state.radius=Math.max(state.radius,22);state.focusedNode=id;return true;};
  state.setScene=(key,items,settings={})=>{if(state.key===key)return;if(!options.retainMeshes)release();state.key=key;state.meshes=items.map(item=>{if(!options.retainMeshes)return upload(item);let m=retained.get(item.geometry);if(m){retained.delete(item.geometry);retained.set(item.geometry,m);}else{m=upload(item);retained.set(item.geometry,m);retainedBytes+=m.bytes;}return {...m,...item};});const active=new Set(items.map(m=>m.geometry));for(const [key,m]of retained){if(retainedBytes<=(options.cacheBytes||32*1024*1024))break;if(!active.has(key)){free(m);retained.delete(key);retainedBytes-=m.bytes;}}state.cachedBytes=retainedBytes;const background=items.filter(m=>m.background);state.overviewItems=background.length?[...background,...items.filter(m=>m.anatomyExtent||m.parent)]:items.filter(m=>m.node||m.anatomyExtent||m.parent);if(!state.overviewItems.length)state.overviewItems=items;if(!settings.preserveCamera)state.fitOverview();else{state.fitItems=state.overviewItems;request();}};
  state.update=(styles,reset)=>{for(const m of state.meshes){const style=styles(m);if(style)Object.assign(m,style);}if(reset!==state.reset){state.reset=reset;}request();};
  state.dispose=()=>{if(state.disposed)return;state.disposed=true;cancelAnimationFrame(state.frame);observer.disconnect();release();gl.deleteProgram(program);gl.getExtension('WEBGL_lose_context')?.loseContext();canvas.remove();instances.delete(host);};
  const pointers=new Map();let moved=false,start=null,lastDistance=0,lastHover=0,pan=false;
  function panPixels(dx,dy){const cy=Math.cos(state.yaw),sy=Math.sin(state.yaw),sp=Math.sin(state.pitch),cp=Math.cos(state.pitch),r=[cy,sy,0],u=[-sy*sp,cy*sp,cp],units=2*state.radius/Math.max(1,state.projectionSize||Math.min(canvas.clientWidth,canvas.clientHeight))/state.zoom;for(let d=0;d<3;d++)state.center[d]+=(-dx*r[d]+dy*u[d])*units;}
  if(options.allowPan)canvas.addEventListener('contextmenu',e=>e.preventDefault());
  if(options.keyboard){canvas.tabIndex=0;canvas.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-','_','Home'].includes(e.key))return;e.preventDefault();if(e.key==='Home'){state.yaw=-.87;state.pitch=.48;state.fitOverview();}else if(['+','='].includes(e.key))state.zoom=Math.min(12,state.zoom*1.15);else if(['-','_'].includes(e.key))state.zoom=Math.max(.08,state.zoom/1.15);else if(e.shiftKey&&options.allowPan)panPixels(e.key==='ArrowLeft'?-20:e.key==='ArrowRight'?20:0,e.key==='ArrowUp'?-20:e.key==='ArrowDown'?20:0);else if(e.key==='ArrowLeft'||e.key==='ArrowRight')state.yaw+=e.key==='ArrowLeft'?-.12:.12;else state.pitch=Math.max(-1.5,Math.min(1.5,state.pitch+(e.key==='ArrowUp'?-.12:.12)));request();});}
  canvas.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0&&!(options.allowPan&&e.button===2))return;pan=options.allowPan&&(e.button===2||e.shiftKey);if(e.cancelable)e.preventDefault();canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);start=[e.clientX,e.clientY];moved=false;lastDistance=0;});
  canvas.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId)){if(state.inspect&&e.pointerType==='mouse'&&performance.now()-lastHover>80){lastHover=performance.now();end({type:'pointerup',pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY,hover:true});}return;}const old=pointers.get(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>4)moved=true;if(pointers.size===2){const [a,b]=[...pointers.values()],distance=Math.hypot(a[0]-b[0],a[1]-b[1]);if(lastDistance)state.zoom=Math.max(.08,Math.min(12,state.zoom*distance/lastDistance));lastDistance=distance;}else if(pan){panPixels(e.clientX-old[0],e.clientY-old[1]);}else{state.yaw+=(e.clientX-old[0])*.008;state.pitch=Math.max(-1.5,Math.min(1.5,state.pitch+(e.clientY-old[1])*.008));}request();});
  function end(e){pointers.delete(e.pointerId);lastDistance=0;if((!moved||e.hover)&&state.inspect&&e.type==='pointerup'){draw(true);const rect=canvas.getBoundingClientRect(),pixel=new Uint8Array(4);gl.readPixels(Math.min(canvas.width-1,Math.max(0,Math.floor((e.clientX-rect.left)*canvas.width/rect.width))),Math.min(canvas.height-1,Math.max(0,Math.floor((rect.bottom-e.clientY)*canvas.height/rect.height))),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);const m=state.meshes[(pixel[0]+(pixel[1]<<8)+(pixel[2]<<16))-1];if(m?.meta)state.onInspect?.(m.meta);draw();}}
  canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);canvas.addEventListener('wheel',e=>{e.preventDefault();state.zoom=Math.max(.08,Math.min(12,state.zoom*Math.exp(-e.deltaY*.001)));request();},{passive:false});
  canvas.addEventListener('webglcontextlost',e=>{if(state.disposed)return;e.preventDefault();host._cameraBeforeLoss={yaw:state.yaw,pitch:state.pitch,zoom:state.zoom,center:[...state.center],radius:state.radius,projectionSize:state.projectionSize};state.lost=true;});canvas.addEventListener('webglcontextrestored',()=>{if(state.disposed)return;state.dispose();host.dispatchEvent(new CustomEvent('circuit-gpu-restore'));});
  const observer=new ResizeObserver(()=>request()); /* Layout changes redraw; only explicit camera actions reframe. */observer.observe(host);instances.set(host,state);return state;
 }
 return {bounds,fit,get:host=>instances.get(host),create,clear:host=>instances.get(host)?.dispose()};
})();
