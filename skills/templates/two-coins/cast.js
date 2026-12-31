// The cast and the pen of this Style: round heads, faces, hair, clothes, hand-drawn capitals. Carried over from the mind games look of
// Stickman Video Director (MIT, see LICENSE.txt), nearly as it is there. motion.js uses it; a Scene loads this file before motion.js.
//
//   castOf.actor(d, { x, y, s, turn, gaze, down, tilt, brow, blink, mouth, outfit, style, cloth, hair, skin, armL, armR, frontArm, cel })
//
// The middle of the head is x, y, its radius 60 times s. d is the pen that castOf.studio(canvas, scale) gives.
const castOf = (() => {
const ink = (() => {
const K='#100e14', W='#fffbe7',PI=Math.PI,TAU=2*PI
const {sin,cos,abs,min,max}=Math
const clamp=v=>min(1,max(0,v)), norm=(a,b,x)=>clamp((x-a)/(b-a)),mix=(a,b,k)=>a+(b-a)*k
const ease=(a,b,x)=>{let k=norm(a,b,x);return k*k*(3-2*k)}
const easeOut=(a,b,x)=>1-(1-norm(a,b,x))**3
const pop=(a,b,x)=>{let u=norm(a,b,x)-1;return 1+2.55*u*u*u+1.55*u*u}
const noise=i=>{let n=sin(i*124.65+.3)*2435.345;return n-Math.floor(n)}
function studio(c,S){
 const g=c.getContext('2d')
 const at=(x,y,r,s,fn,sy=s)=>{g.save();g.translate(x,y);g.rotate(r);g.scale(s,sy);fn();g.restore()}
 function fade(a,fn){if(a<=0)return;g.save();g.globalAlpha*=min(1,a);fn();g.restore()}
 function paint(f,l=K,d=1.8){if(f){g.fillStyle=f;g.fill()}if(l){g.strokeStyle=l;g.lineWidth=d;g.stroke()}}
 function R(x,y,w,h,f,l=K,d=1.8,r=0){g.beginPath();if(r)g.roundRect(x,y,w,h,r);else g.rect(x,y,w,h);paint(f,l,d)}
 function O(x,y,a,b,f,l=K,d=1.8){g.beginPath();g.ellipse(x,y,a,b,0,0,TAU);paint(f,l,d)}
 function P(s,f,l=K,d=1.8){let p=new Path2D(s);if(f){g.fillStyle=f;g.fill(p)}if(l){g.lineWidth=d;g.strokeStyle=l;g.stroke(p)}}
 function L(v,l=K,d=1.8,f){g.beginPath();g.moveTo(v[0],v[1]);for(let i=2;i<v.length;i+=2)g.lineTo(v[i],v[i+1]);if(f)g.closePath();paint(f,l,d)}
 const poly=(v,f,l=K,d=1.8)=>L(v,l,d,f)
 function clip(x,y,w,h,fn){g.save();g.beginPath();g.rect(x,y,w,h);g.clip();fn();g.restore()}
 function grad(x,y,X,Y,...cols){let a=g.createLinearGradient(x,y,X,Y);cols.forEach((z,i)=>a.addColorStop(i/(cols.length-1),z));return a}
 function spot(x,y,r,...cols){let a=g.createRadialGradient(x,y,0,x,y,r);cols.forEach((z,i)=>a.addColorStop(i/(cols.length-1),z));return a}
 function glow(x,y,r,col='#ffce6666',s=1){at(x,y,0,1,()=>R(-r,-r,r*2,r*2,spot(0,0,r,col,col.slice(0,7)+'00'),null),s)}
 function light(x,y,r,color='#ffee9c'){glow(x,y,r,color+'33');glow(x,y,r*.52,color+'57');glow(x,y,r*.21,color+'91')}
 function cam(x,y,z,fn,roll=0){at(480,270,roll,z,()=>at(-x,-y,0,1,fn))}
 function begin(){g.setTransform(S,0,0,S,0,0);g.lineCap=g.lineJoin='round';R(-1,-1,962,542,'#1b1823',null)}
 function end(power=.28){fade(power,()=>R(0,0,960,540,spot(480,266,568,'#120a1f00','#10091c09','#0b041247','#070415'),null))}
 function sparkle(x,y,a,s,col=W){if(s<=0)return;at(x,y,a,s,()=>{glow(0,0,29,'#ffea8266');P('M0 -21 Q1 -2 16 0 Q1 1 0 21 Q-1 1 -16 0 Q-1 -1 0 -21Z',col,null)})}
 function hand(x,y,X,Y,bend=25,fingers=0,width=4,rim=null){
  let a=Math.atan2(Y-y,X-x),cx=(X+x)*.5-sin(a)*bend,cy=(Y+y)*.5+cos(a)*bend
  if(rim&&fingers){
   if(!/^#[0-9a-f]{6}$/i.test(rim))throw Error('Use a hex rim on the fingers')
   const k=.78
   const bx=(1-k)*x+k*cx,by=(1-k)*y+k*cy,ex=(1-k)*cx+k*X,ey=(1-k)*cy+k*Y
   g.beginPath();g.moveTo((1-k)*bx+k*ex,(1-k)*by+k*ey);g.quadraticCurveTo(ex,ey,X,Y);paint(null,rim,width+2.5)
   at(X,Y,Math.atan2(Y-cy,X-cx),fingers,()=>{L([8,-7,0,0,11,0],rim,6);L([0,0,8,6],rim,6)})
  }
  g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(cx,cy,X,Y);paint(null,K,width)
  if(fingers)at(X,Y,Math.atan2(Y-cy,X-cx),fingers,()=>{L([8,-7,0,0,11,0],K,3.25);L([0,0,8,6],K,3.25)})
 }
 function lettering(str,x,y,size,col=W,edge=0,align='center',chalk=false){
  str=String(str).toUpperCase();let step=(chalk?.793:.73)*size
  let measure=s=>Array.from(s).reduce((w,a)=>w+(a==' '?.55:('I!.:'.includes(a)?.49:1))*step,0)
  let w=measure(str)-.14*size
  let b=align==='center'?-w/2:align==='right'?-w:0
  at(x,y,0,1,()=>{
   g.transform(1,0,-.222,1,0,0)
   if(edge)draw(edge)
   draw(0)
   function draw(q){
    let j=b
    Array.from(str).forEach((a,i)=>{
     let coords=abc[a];if(!coords&&a!==' ')throw Error('Unsupported display glyph '+a)
     if(coords)at(j,(noise(i+5)-.5)*size*.045,(noise(i)-.5)*.077,size/10,()=>{for(let seg of coords.split('/')){
      if(chalk&&script62[a]){if(seg===coords.split('/')[0])P(script62[a],null,q?K:col,1.03+q);return}
      if(curves[a]){if(seg===coords.split('/')[0])P(curves[a],null,q?K:col,1.24+q);return}
      let v=[];for(let k=0;k<seg.length;k+=2)v.push(+seg[k]*.91,4.5-Number(seg[k+1]))
      L(v,q?K:col,(chalk?1.03:1.38)+q)
     }})
     j+=measure(a)
    })
   }
  })
 }
 function slug(str,x,y,size=21,accent='#f3b646'){let w=(str.length*.73+.94)*size
  R(x,y,w,1.79*size,'#0b0a11d9',null,0,4);R(x,y,size*.14,1.79*size,accent,null)
  lettering(str,x+size*.49,y+size*.91,size,W,0,'left')}
 return {S,g,c,at,fade,R,O,P,L,poly,clip,grad,spot,glow,light,cam,begin,end,sparkle,hand,txt:lettering,slug}
}
const script62={
 A:'M-.7 4.7 Q.4 -1.5 3.1 -4.6 Q4.9 -2.8 5.6 4.4 M.3 1.3 L5 .9',
 C:'M5.6 -3.4 C.1 -9.1 -2.8 8.9 5.6 3.4',
 D:'M.6 4.4 L.5 -4.4 C7.9 -5.2 7.7 4.8 .6 4.4Z',
 E:'M5.5 -4.2 L.5 -4.5 Q.1 -.4 .3 4.4 L5.7 4 M.3 0 L4.8 -.4',
 H:'M-.1 4.7 L.3 -4.6 M5.5 4.6 L5.2 -4.4 M-.1 .2 Q2.8 .6 5.3 -.2',
 L:'M.5 -4.6 Q-.1 2.6 .4 4.4 L5.2 3.9',
 M:'M-.2 4.6 Q0 -3 .5 -4.3 L3 .7 L5.9 -4.5 Q6.4 .6 6 4.4',
 N:'M.1 4.4 Q-.1 -4 .4 -4.5 Q4.4 3.9 5.5 4.5 L5.9 -4.5',
 O:'M3.3 -4.4 C-.4 -5.4 -1.7 4.4 2.4 4.5 C6.4 4.2 6.5 -4.9 2.8 -4.4',
 P:'M.4 4.6 L.2 -4.2 C7.2 -6.1 7.7 .8 .4 .6',
 R:'M.5 4.5 L.2 -4.3 C7.4 -6 7.3 .7 .4 .3 L5.9 4.4',
 S:'M5.5 -3.5 C1.8 -6.5 -2.1 -1.5 2.2 -.3 C9.4 1.5 3 6.9 -.3 3.1',
 T:'M-.7 -4.5 Q2.5 -4.1 5.9 -4.6 M2.7 -4.2 L2.4 4.6',
 U:'M.2 -4.3 C-1.1 7.5 5.7 7.6 5.4 -4.4',
 Y:'M-.4 -4.5 L2.7 -.4 L5.5 -4.7 M2.7 -.5 L2.3 4.6'
}
const curves={
 '3':'M0 -4 Q6 -5.8 5 -2.3 Q4.7 -.5 1.7 -.25 C8 -1 6 6 0 4.1',
 '5':'M5.4 -4.5 H.7 L.2 -.3 Q5.8 -2 5.5 2 Q5 5.9 0 4',
 '8':'M2.7 -.15 C-1.1 -1 -.35 -4.6 2.7 -4.6 C6 -4.6 6.5 -1.1 2.7 -.15 C-1.5 1 -.7 4.6 2.7 4.6 C6.1 4.6 7.2 1.1 2.7 -.15Z',
 '$':'M5.1 -3 C2 -5.5 -2.8 -1.8 2.6 -.2 C8.4 1.4 3.8 5.5 .1 3 M2.7 -5.1 L2.7 5.1',
 'S':'M5.2 -3.5 C1.7 -6.5 -2.7 -1.8 2.6 -.2 C8.2 1.3 3.5 6.3 .1 3.6'
}
const abc={"0":"190702205062674919","1":"072920/0050","2":"08194968560060","3":"081949685634/3463512001","4":"5059/290363","5":"690905456452412001","6":"5949190702104061644515","7":"096920","8":"1545684919071545635120010215","9":"054566491907154566625120","A":"003960/1555","B":"000949685634/043454624000","C":"6749190702104062","D":"000929486762402000","E":"69090060/0535","F":"000969/0545","G":"67491907021040626333","H":"0900/0565/6960","I":"1910","J":"29696241201002","K":"0900/0369/2460","L":"090060","M":"0009346960","N":"00096069","O":"18070310406167594818","P":"00094968563404","Q":"190702205062674919/3260","R":"00094968563404/3460","S":"68491907154362411001","T":"0969/3930","U":"090220406269","V":"093069","W":"0910365069","X":"0960/0069","Y":"093469/3430","Z":"09690060","$":"68491907154362411001/3930","+":"0565/3832","-":"1565",".":"1110","!":"19131110","?":"071949586734/3130","/":"0069",":":"1615/1211","%":"0069/091928170709/415262604041"}
return {studio,K,W,PI,TAU,sin,cos,abs,min,max,clamp,norm,mix,ease,easeOut,pop,noise}
})()
const {K,W,PI,abs,min,max,sin,cos,clamp,mix} = ink
const cel = (() => {
// Shade the round face before painting the linework. The light stays put as the neck tilts.
function skin(d,p){
 const {O,g,P,at,grad,spot,R}=d,c=p.cel
 let {side=-1,strength=.8,angle=-.25,edge=22,warm='#fff1ac'}=c
 if(![1,-1].includes(side)||![strength,angle,edge].every(Number.isFinite)||strength<0||strength>1||!/^#[a-f0-9]{6}$/i.test(warm))throw Error('Invalid face light')
 const tone=p.skin??'#f6ce9b'
 O(0,0,60,59,tone,null)
 g.save()
 g.beginPath();g.ellipse(0,0,60,59,0,0,PI*2);g.clip()
 const a=angle-(p.tilt??0)-(p.roll??0)
 at(0,0,a,-side,()=>d.fade(strength,()=>{
  R(-66,-66,132,132,spot(-25,-8,93,warm+'b3',warm+'38','#5423382c'),null)
  const path='M'+(edge-13)+' -67 Q'+(edge+32)+' 3 '+(edge-16)+' 67 L70 68 L70 -67Z'
  P(path,grad(edge-16,0,66,0,'#47213445','#34183780','#110e24be'),null)
  P('M-58 -14 Q-66 22 -28 52 Q-60 38 -58 -14Z',warm+'9c',null)
 }),1)
 g.restore()
 O(0,0,60,59,null,c.ink??'#0e0812',2.05)
}
function bob(d,p){
 const {P}=d
 P('M-60 12 C-63 -30 -39 -65 0 -65 C35 -65 64 -33 60 6 Q53 -23 33 -23 Q-2 -20 -33 -24 Q-49 -22 -60 12Z',p.hair??'#23161d',K,2)
 P('M-39 -41 Q-8 -65 25 -50 M-35 -39 Q-27 -46 -17 -47',null,'#fff0ca15',1.5)
}
function tux(d,p){
 const {P,L,O}=d
 P('M-26 46 L0 123 L26 46Z','#fff3d9')
 P('M-24 51 L-36 67 L-24 70 L-31 76 L0 125 L-19 52 M24 51 L36 67 L24 70 L31 76 L0 125 L19 52','#141020')
 P('M-19 59 L0 64 L18 58 L18 76 L0 69 L-18 75Z',p.trim??'#bd2e37')
 O(0,67,5,5,'#801624')
 for(let y of [84,93,102])O(0,y,1.45,1.45,K,null)
 L([-36,99,-20,97],'#f7d68d',2)
}
return {skin,tux,bob}
})()
const {eye,glassesRig} = (() => {
// Optical plane in head coordinates. A glance alone cannot displace the bridge.
function glassesRig(p,eyes){
 const f=p.glasses===true?{}:p.glasses
 if(!f||p.back)return null
 const u=Math.min(1,abs(p.turn||0)),side=(p.turn||0)<0?-1:1
 const x=(eyes[0]+eyes[1])*.5+(f.dx??0), y=(f.dy??0)+.8, r=f.roll??0
 const frame=f.frame??'#39231d', a=f.weight??1.6, c=f.radius??3
 const shift=(eyes[1]-eyes[0])*.5
 const parts=[-1,1].map(q=>{
  const w=Math.max(6.5,Math.min(shift-1.65,(f.half??11.35)*(q===side?1-u*u*.5:1)))
  const X=q*(shift+w),Y=-1
  return {q,x:q*shift,w,edge:X,hinge:[x+X*cos(r)-Y*sin(r),y+Y*cos(r)+X*sin(r)]}
 })
 function draw(d){
  let {R,L,at,P}=d
  for(let {q,hinge:[X,Y]} of parts){
   if(q===side&&u>.49)continue
   let off=clamp(f.off??0)
   L([X,Y,mix(q*57,X+q*8,off),mix(-6,Y-3,off)],frame,a*.82)
  }
  at(x,y,r,1,()=>{
   let [l,h]=parts
   const fade=p.swivel?1-clamp((u-.49)/.36):1
   if(fade<1){
    d.fade(fade,()=>L([l.x+l.w,-2,h.x-h.w,-2],frame,a))
    for(const {q,x:X,w} of parts)d.fade(q===side?fade:1,()=>{
     const half=q===side?w:w+(9-w)*(1-fade)
     if(f.round)d.O(X,-.9,half,Math.min(11,half),f.lens??'#fff7ce11',frame,a)
     else R(X-half,-8,half*2,16,f.lens??'#fff7ce14',frame,a,c)
    })
    return
   }
   L([l.x+l.w,-2,h.x-h.w,-2],frame,a)
   for(let {x:X,w} of parts){
    if(f.round)d.O(X,-.9,w,Math.min(11,w),f.lens??'#fff7ce11',frame,a)
    else R(X-w,-8,w*2,16,f.lens??'#fff7ce14',frame,a,c)
    if(f.glint) d.fade(f.glint,()=>L([X-w+2,0,X-w+6,-6],W,1.5))
   }
  })
 }
 const grip=p.adjust
 if(grip&&!['L','R'].includes(grip.side))throw Error('adjust.side must be L or R')
 function contact(){
  if(!grip)return null
  let j=grip.side,q=j==='R'?1:-1,[X,Y]=parts[q<0?0:1].hinge,t=p.tilt??0
  let k=clamp(grip.reach??1),[ax,ay,ab]=p['arm'+j]??[q*52,132,q*12]
  let hx=X*cos(t)-Y*sin(t),hy=X*sin(t)+Y*cos(t)
  let tx=mix(ax,hx,k)+q*(grip.arc??26)*4*k*(1-k),ty=mix(ay,hy,k)
  return {side:j,q,tx,ty,hx,hy,k,bend:mix(ab??q*12,q*(grip.bend??42),k)}
 }
 return {draw,contact:contact()}
}
// Lower a straight upper lid over the iris. Keep its actual height and highlight underneath.
function eye(d,p,i,u,side){
 const {blink=0,down=0,gaze=0,brow=0,mouth}=p,{P,O,L,at,clip}=d
 const sh=mouth==='shock',o=i?1:-1,b=(i?p.browR:p.browL)??brow
 const lx=gaze*2.7+side*u,ly=down*2.8, lid=clamp((i?p.lidR:p.lidL)??p.lid??0)
 if(blink>.88||mouth==='laugh')P('M-5.5 1 Q0 -3 5.5 1',null,K,2.15)
 else{
  const h=sh?11:7,top=ly-h+2*h*lid
  const dot=()=>{
   if(sh)O(0,0,10,11,W,K,1.5)
   O(lx,ly,sh?2:3.8,(sh?3:6.8)*(1-blink*.88),K,null)
   if(!sh&&blink<.45)O(lx-1.15,ly-2.7,.97,1.45,W,null)
  }
  if(lid>.015){
   clip(-14,top,28,31,dot)
   d.fade(Math.min(lid*6,1),()=>L([lx-(sh?10:5.6),top,lx+(sh?10:5.6),top+.3],K,1.28))
  }else dot()
 }
 at(0,(sh?-16:-15)-3*b,-o*b*.36,1,()=>P('M-8 1 Q0 -3 8 0',null,'#392624',1.6))
}
return {eye,glassesRig}
})()
const wardrobe = (() => {
const uniforms=['guard','chef','royal','server']
function suit(d,p){
 const {L,P,R,O,at,poly,grad}=d
 const col=p.trim??'#edbe55',u=p.outfit
 if(u==='royal'){
  P('M-40 49 L-26 47 Q0 93 26 47 L40 49 Q37 102 0 119 Q-37 102 -40 49Z','#ffeed1')
  P('M-32 57 Q0 131 32 57',null,col,6)
  for(const q of [1,-1])for(let j=0;j<4;j++)O(q*(31-5*j),70+11*j,1.7,3,'#332328',null)
  poly([-10,101,0,90,10,101,0,115],col)
  poly([-6,101,0,95,6,101,0,109],'#3f9bb5',K,1)
  return
 }
 if(u==='chef'){
  P('M-27 46 Q-5 72 27 46 L27 62 L-9 76 L-9 160',null,'#6c5e50',1.5)
  P('M-32 46 L0 63 L30 46 L14 69 L5 73 L10 93 L-4 88 L-8 73 L-22 64Z',p.trim??'#ad3a2d')
  for(let y of [96,115,134])for(let x of [-23,15])O(x,y,2.4,2.4,K,null)
  L([-54,146,54,146],'#827e71',2)
  return
 }
 P('M-25 48 L0 101 L24 48Z','#f5e7c6')
 P('M-30 50 L-10 71 L0 60 L11 71 L29 50Z','#f3eddd')
 L([0,90,0,159],K,1.3)
 if(u==='guard'){
  P('M-6 65 L0 60 L6 65 L2 70 L6 91 L0 102 L-6 91 L-2 70Z','#152031')
  P('M10 87 L20 83 L30 87 Q31 100 20 105 Q9 100 10 87Z',col,K,1.38)
  O(20,92,4,4,'#b57d3b',null)
  R(-32,88,22,6,'#ded7c2',K,1)
  for(let q of [-1,1])at(q*38,67,q*.45,1,()=>{R(-11,-4,22,8,'#202538');L([-7,0,7,0],col,2.7)})
  R(-62,132,124,16,'#22202c')
  R(-10,132,20,15,col);R(-7,135,14,9,'#3b2c23',null)
 }else{
  P('M-17 59 L0 64 L17 59 L15 74 L0 68 L-15 74Z',p.trim??'#b93129')
  R(-4,62,8,7,'#441c21',K,1,1)
  P('M-57 111 Q-1 121 54 111 L55 164 L-61 164Z','#fff6d7')
  R(-17,122,32,23,'#ded6bb',K,1.1,4)
 }
 for(let y of [109,124])O(0,y,2.35,2.35,col,K,1)
}
function hat(d,p){
 const {at,O,R,P,L,grad,poly}=d
 const u=p.outfit,m=p.turn??0,q=m<0?-1:1
 if(u==='guard')at(0,0,0,q,()=>{
  let v=abs(m)
  P('M-57 -24 Q-76 -41 -74 -56 Q-66 -74 -5 -79 Q48 -82 70 -61 Q73 -47 55 -27Z',grad(-4,-80,-2,-27,'#3d4b63','#1a2845'))
  P('M-59 -39 Q-6 -52 59 -40 L58 -25 Q10 -35 -58 -21Z','#202336')
  P('M-57 -34 Q-4 -46 57 -35',null,p.trim??'#e6c160',3.5)
  at(47*v,0,0,1-.43*v,()=>{
   P('M-12 -55 L0 -59 L12 -55 Q12 -38 0 -35 Q-12 -38 -12 -55Z','#f1c852')
   poly([0,-55,2,-51,8,-50,4,-47,5,-42,0,-45,-5,-42,-4,-47,-8,-50,-2,-51],'#92602c',null)
  },1)
  at(35*v,0,0,1-.27*v,()=>{
   P('M-57 -25 Q7 -37 60 -27 Q66 -19 49 -17 L13 -19 Q-43 -24 -57 -25Z','#151721',K,1.7)
   P('M13 -23 L42 -22 Q51 -22 55 -24',null,'#74829b',1.6)
  },1)
 },1)
 if(u==='chef'){
  P('M-48 -46 L-54 -84 C-76 -112 -46 -133 -26 -125 Q-10 -153 15 -131 Q52 -143 55 -107 Q69 -96 54 -77 L47 -46Z',grad(-54,-86,56,-86,'#d9d4c7','#fffcf1','#fbf4e7'),K,2.4)
  for(let i=-1;i<=1;i++)L([i*22,-60,i*27,-86+5*i],'#d0c5b8',1.75)
  P('M-51 -57 Q-2 -64 51 -57 L53 -35 Q-2 -41 -53 -35Z','#fff9e9',K,2.1)
 }
}
function near(d,p,side){
 // A three-quarter turn with one visible eye. Keep cheek space below the brow.
 const {at,O,P,L,R}=d
 at(0,0,0,side,()=>{
  const blink=p.blink??0,hair=p.hair??'#332324',down=p.down??0
  const x=40+7*clamp((abs(p.turn)-.78)/.22),y=3*down
  const mouth=p.mouth??'smile'
  if(p.sideburn)P('M-44 -21 L-8 -34 L4 -20 L-15 3 L-18 16 L-25 13 L-22 -6Z',hair,null)
  at(x,y,0,.83,()=>eye(d,{...p,gaze:side*(p.gaze??0)},side>0?1:0,.7,1),1)
  if(p.glasses){
   const color=p.glasses.frame??'#352435'
   L([-20,-3,x-7,0],color,1.5);R(x-8,y-7,16,16,'#ffffff15',color,1.65,3)
  }
  at(48,22+y*.54,0,.72,()=>{
   if(['o','shock','talk'].includes(mouth))O(-1,1,4,mouth==='shock'?7:5,'#551d1f')
   else if(mouth==='flat')L([-7,0,6,0],K,2.1)
   else if(mouth==='hmm')P('M-8 2 Q-4 -3 6 0',null,K,2.1)
   else P('M-10 0 Q-3 6 6 -1',null,K,2.2)
  },1)
  if(p.moustache)P('M33 17 Q43 7 50 13 L54 18 Q46 14 33 17Z',hair)
 },1)
}
function whiskers(d,p,x,y){
 d.at(x,y,0,1-.32*abs(p.turn??0),()=>{
  for(const side of [-1,1])d.at(0,0,0,side,()=>d.P('M0 -8 Q5 -14 12 -9 Q19 -5 22 -13 Q24 0 13 -2 Q4 -6 0 -3Z',p.hair??K,K,1.55),1)
 },1)
}
return {suit,hat,near,whiskers,uniforms}
})()
const reverse = (() => {
const {hat} = wardrobe
// Rear views have their own wardrobe. 'turn' is the visible side of the cheek in screen space.
function jacket(d,p){
 const {P,L,R,O}=d,u=p.outfit
 const seam='#0e102488'
 P('M-40 48 Q0 76 40 48 L33 60 Q0 78 -33 60Z',p.cloth??'#425ea2',seam,1.2)
 if(u==='vest'){
  P('M-56 36 L-32 38 L-19 74 L19 74 L32 38 L56 36 L61 165 L-61 165Z','#e0c731')
  L([-53,122,53,122],'#fff5ac',11);L([-40,57,0,103,40,57],'#fff5ac',8)
 }else if(u==='apron'||u==='server'||u==='chef'){
  const col=u==='apron'?'#3c7369':'#eee3cf'
  if(u==='apron')L([-28,46,29,119,27,119,-28,119,30,46],col,8)
  R(-57,112,114,9,col,K,1.1)
  P('M0 116 C-32 91 -34 131 -1 118 C31 130 28 95 0 116 L12 149 L3 146 L-1 122 L-11 142 L-17 142Z',col,K,1.3)
  if(u==='chef')L([-28,57,0,66,28,57],p.trim??'#ad3a2d',6)
 }else if(u==='hood'||u==='scarf'||u==='sailor'){
  if(u==='hood')P('M-44 56 Q0 32 44 56 Q55 89 2 100 Q-46 98 -44 56Z','#303954')
  if(u==='scarf'){P('M-39 46 Q0 56 39 46 L40 68 Q0 83 -40 68Z','#c74e30');L([-37,61,0,67,37,61],'#faad50',4)}
  if(u==='sailor'){R(-33,51,66,45,'#28457c');L([-27,58,-27,89,27,89,27,58],'#faf3dc',3)}
 }else{
  P('M0 67 Q-1 95 0 154 M-41 72 Q-1 78 41 72',null,seam,1.2)
  if(u==='guard'){
   R(-62,132,124,16,'#192034');for(let q of [-32,32])R(q-4,129,8,21,p.cloth??'#33466b',K,1)
   for(let z of [-1,1])L([z*23,57,z*46,67],p.trim??'#e7bd62',3.4)
  }
  if(u==='royal')P('M-45 55 Q1 73 45 55 L52 83 Q0 108 -52 83Z','#ffefd3')
 }
}
function bob(d,p,facing){
 if(p.style==='bob')d.P('M-59 1 Q-64 28 -60 59 Q-6 73 62 56 Q65 28 58 -7Z',p.hair??'#332324')
}
function head(d,p){
 const {at,P,L,O,grad,fade}=d
 const {style='part',hair='#332324',turn=0}=p,m=clamp(abs(turn)),dir=turn<0?-1:1
 at(0,0,0,dir,()=>{
  const lift=32*m
  if(style==='crop'||style==='curl'){
   let path=style==='curl'?'M-58 20 Q-77 13 -62 -6 Q-76 -24 -56 -32 Q-60 -48 -40 -49 Q-30 -69 -13 -58 Q0 -73 17 -58 Q36 -66 42 -49 Q61 -52 59 -31 Q72 -21 61 -7':'M-59 18 L-65 3 L-61 -14 L-66 -24 L-54 -34 L-49 -48 L-26 -50 L-14 -64 L4 -59 L23 -65 L39 -52 L52 -50 L54 -34 L65 -24 L61 -9'
   P(path+' L54 '+(18-lift)+' L41 '+(21-lift*.9)+' Q10 '+(41-lift*.6)+' -21 33 L-46 28 Z',hair)
  }else if(style==='bob'){
   P('M-60 16 Q-70 -65 0 -64 Q70 -65 60 -8 Q59 42 61 53 Q-1 69 -59 54Z',hair)
   P('M-48 -14 Q-41 -58 10 -53 M-52 18 L-53 46',null,'#ffffff12',2)
  }else if(style!=='bald'){
   P('M-59 13 C-73 -90 68 -91 60 -8 Q48 '+(28-lift)+' 8 '+(36-22*m)+' Q-32 37 -59 13Z',hair)
   P('M-44 -25 Q-24 -55 12 -54',null,'#ffffff14',1.7)
  }
  P('M-56 23 Q2 67 53 25 Q37 58 2 59 Q-35 59 -56 23Z','#240e2026',null)
  if(p.glasses&&m>.38)fade((m-.38)/.62,()=>{L([55-28*m,15-12*m,57,3,62,6],K,2);L([59,-2,60,11],K,2)})
  if(style==='bun'){O(-32*m,-37,22,9,'#d3974d');O(-32*m,-52,25,23,hair);P('M'+(-14-32*m)+' -63 q8 -8 20 -6',null,'#ffffff21',2)}
  if(style==='helmet'||style==='cap'){
   const hard=style==='helmet'
   P('M-64 -11 Q-56 -76 1 -72 Q57 -70 64 -10 Q0 7 -64 -11Z',hard?'#f2b12e':(p.rearHat??'#b13d29'))
   P('M-65 -19 Q0 -2 65 -19 L66 -10 Q0 6 -65 -10Z',hard?'#ffcf49':(p.rearHat??'#d14c27'))
   if(hard)P('M-6 -21 L-4 -72 L6 -72 L7 -21 M-35 -28 L-25 -59 M33 -28 L22 -59',null,'#ae6f1b',2)
  }
  if(p.outfit==='guard'){
   if(m>.2)P('M40 -23 L'+(57+29*m)+' -19 Q79 -9 47 -11Z','#111927')
   P('M-57 -16 Q-73 -38 -72 -55 Q-62 -78 0 -77 Q62 -78 72 -55 Q73 -38 57 -16 Q0 -3 -57 -16Z',grad(0,-77,0,-11,'#38496c','#172343'))
   P('M-61 -32 Q0 -19 61 -32 L58 -16 Q0 -3 -58 -16Z','#182034')
   P('M-58 -25 Q0 -13 58 -25',null,p.trim??'#e6be62',2)
  }
  if(p.outfit==='chef')hat(d,p)
  if(p.rim)fade(abs(p.rim),()=>P('M-56 -20 Q-26 -90 40 -48 Q-11 -80 -56 -20Z',p.edge??'#ffe7bb',null))
 },1)
}
return {head,jacket,bob}
})()
// Each local head is 120 units wide. Body and face turn independently.
function actor(d,p){
 const {at,fade,O,R,P,L,poly,grad,spot,glow,g,hand}=d
 const {x,y,s=1,tilt=0,turn=0,body=0,gaze=0,down=0,blink=0,brow=0,
   mouth='smile',hair='#332324',style='part',skin='#f2c69b',outfit='tee',cloth='#425ea2',rim=0,
   glasses=false,legs=false,armL,armR,back=false,wide=1,step=0}=p
 const facing=p.part??(body<0?-1:1),side=turn<0?-1:1,u=min(1,abs(turn)),cx=turn*46
 const eyes=side<0?[cx-16*(1-u*.79),cx+16*(1-u*.22)]:[cx-16*(1-u*.22),cx+16*(1-u*.79)]
 const arc=p.swivel?clamp((u-.49)/.36):0
 if(arc)eyes[side>0?0:1]+=side*13*arc
 const near=p.view==='near'&&u>=.78
 if(near&&p.adjust)throw Error('Show both eyes before adjusting glasses')
 const away=!near&&p.profile&&u>.94
 const rig=away||near?null:glassesRig(p,eyes),grip=rig?.contact
 at(x,y,0,s,()=>{
  if(d.inspect)d.inspect(p.rear?{...p,back:true}:p,g.getTransform(),grip)
  if(legs){O(1,240,63,8,'#08051355',null);for(let q of [-1,1]){
   let a=step*q,b=16*q+36*a,c=239-15*max(0,a)
   P('M'+13*q+' 149 Q'+(13*q+17*a)+' '+(207-8*a)+' '+b+' '+c,null,K,4.2)
   if(outfit==='vest')O(b+4,c,11,3,K)
  }}
  if(p.rear||style==='bob')reverse.bob(d,p,facing)
  at(0,0,0,wide*(1-.14*abs(body)),()=>{
   const bod=p.paper?'M-17 39 C-43 52 -55 113 -46 152 C-40 185 39 186 46 152 C55 113 43 52 17 39Z':'M-18 37 C-46 51 -58 113 -50 150 C-40 191 42 191 50 150 C58 113 46 51 18 37Z'
   P(bod,cloth)
   g.save();g.clip(new Path2D(bod))
   if(p.rear)reverse.jacket(d,p)
   else at(19*body,0,0,1,()=>{
    if(outfit==='tux')cel.tux(d,p)
    else if(wardrobe.uniforms.includes(outfit))wardrobe.suit(d,p)
    else if(outfit==='sailor'){
     P('M-31 46 L0 95 L31 46Z','#fff6dd')
     for(let y of [67,77])L([-12,y,12,y],'#203f66',3)
     P('M-43 48 L0 90 L43 48 L49 62 L0 104 L-49 62Z','#315f94')
     L([-44,57,0,99,44,57],'#fff9dc',2)
     P('M-4 93 L-11 118 L-3 114 L3 124 L5 94Z','#ffd440')
     O(0,94,6,4,'#ed9e2a')
     for(let x of [-21,21])for(let y of [123,139])O(x,y,2.6,2.6,'#ffc346',K,1.1)
    }else if(outfit==='apron'){
     P('M-37 50 L-28 51 L-25 86 L25 86 L28 50 L37 50 L39 160 L-39 160Z','#367769')
     R(-22,110,44,25,'#29534a',K,1.2,4);L([-22,114,22,114],'#9bb897',1.2)
     O(0,99,7,5,'#dfb579',null);L([-3,103,4,95],'#76452a',1.4)
    }else if(outfit==='vest'){
     P('M-62 42 L-28 42 L-10 91 L-9 167 L-62 165Z M62 42 L28 42 L10 91 L9 167 L62 165Z','#e8d438')
     L([-62,122,-11,122],'#fff9ad',12);L([10,122,63,122],'#fff9ad',12);L([0,72,0,159],K,1)
     P('M-20 50 L-12 75 L0 65 L12 75 L20 50Z','#454858')
    }else if(outfit==='hood'){
     P('M-36 58 Q-66 31 0 36 Q66 31 36 58 L0 86Z','#334163')
     P('M-30 137 L-21 118 L21 118 L30 137',null,K,1.5);L([-9,72,-12,96],W,2);L([10,72,12,88],W,2)
    }else if(outfit==='shirt'){
     P('M-24 44 L-11 74 L0 62 L11 74 L24 44Z','#f9f8ed',K,1.36)
     P('M-3 69 L-7 117 L0 126 L7 117 L3 69Z',p.tie??'#83bd2e',K,1.45)
     P('M-7 62 L0 57 L7 62 L3 70 L-3 70Z',p.tie??'#83bd2e',K,1.35)
    }else if(outfit==='coat'){
     P('M-27 46 L0 110 L27 46Z','#faf4e6')
     poly([-8,51,8,51,4,67,10,92,0,109,-10,92,-4,67],'#b3473a')
     L([-26,51,-35,69,-26,71,-34,81,0,117,34,81,26,71,35,69,26,51])
     L([0,118,0,159])
    }else if(outfit==='scarf'){
     P('M-23 59 Q-17 106 -35 117 L-11 127 Q4 120 12 55Z','#d15e30')
     L([-27,112,-12,118],'#ffc966',4)
     P('M-33 46 Q0 36 33 46 L37 64 Q6 80 -37 64Z','#e97a3d')
     P('M-34 54 Q0 68 33 53',null,'#ffc165',3)
    }else P('M-28 51 Q0 84 28 51',null,'#12151dbb',3)
   })
   P('M-56 151 Q0 161 56 151 L59 181 L-58 181Z','#27283b')
   if(!p.paper)P(bod,grad(-56,0,56,0,'#12132852','#ffffff00','#14152430'),null)
   P('M-69 109 Q1 157 63 100 L61 187 L-61 187Z','#16152a24',null)
   O(0,38,47,26,'#190e1d44',null);g.restore()
  },p.tall)
  for(let [a,q] of [[armL,-1],[armR,1]])if(a&&grip?.q!==q&&p.frontArm!==(q>0?"R":"L"))hand(q*34*wide,74,...a)
  at(0,0,tilt,1,()=>{
   if(style==='bun'&&!p.rear){O(-43*facing,-47,24,22,hair);O(-38*facing,-37,20,10,'#eead48')}
   if(p.paper){O(0,0,60,59,skin,'#09060a',1.72);P('M-57 15 Q-21 74 42 39 C21 64 -43 72 -57 15Z','#77312237',null)}
   else if(p.cel)cel.skin(d,p)
   else O(0,0,60,59,spot(10*rim,-6,89,skin,skin,'#b08065'))
   if(p.rear)return reverse.head(d,p)
   if(back){
    P('M-59 12 L-63 -21 L-55 -26 L-53 -41 L-34 -47 L-16 -60 L-2 -58 L10 -65 L29 -55 L41 -56 L56 -36 Q74 17 45 42 L32 39 L26 48 L12 46 L0 52 L-20 46 L-25 51 Q-54 37 -59 12Z',hair)
    P('M-54 -31 Q-13 -65 17 -51 M-46 -25 Q-33 -36 -19 -37',null,'#ffffff0f',2)
    return
   }
   if(!p.cel&&!p.pen&&!p.paper)P('M-58 8 C-42 46 4 60 53 24 C35 73 -48 72 -58 8Z','#6c372921',null)
   if(away||near){
    at(0,0,0,side,()=>{
     if(style==='curl') P('M-54 28 Q-75 22 -62 4 Q-79 -7 -61 -23 Q-66 -38 -46 -42 Q-41 -59 -25 -54 Q-18 -74 -1 -60 Q20 -77 31 -55 Q52 -58 52 -37 Q72 -27 58 -16 Q38 -20 26 -4 Q19 -7 3 7 L-16 20 Q-27 23 -34 32Z',hair)
     else P(style==='crop'?'M-43 43 L-61 38 L-56 24 L-64 23 L-60 7 L-66 -20 L-57 -25 L-55 -40 L-37 -46 L-21 -59 L-5 -57 L7 -66 L28 -55 L39 -57 L56 -36 L62 -16 L46 -20 L25 -3 L17 -3 L-5 16 L-15 17Z':'M-56 34 L-65 34 L-59 22 L-64 19 L-61 8 C-70 -72 32 -87 60 -22 Q39 -21 23 -6 Q10 12 -9 17Z',hair)
     P('M-48 -24 Q-29 -52 -2 -51 M-30 -47 L-12 -54',null,'#ffffff1f',2)
     if(away&&p.glasses){L([0,-8,53,2,59,5],'#332322',1.7);L([55,-3,55,8,59,8],'#332322',1.6)}
    },1)
   }
   at(0,0,0,p.swivel&&['part','crop'].includes(style)&&!p.paper?.cut?1:facing,()=>{
    if(!away&&!near){
    if(style==='bob'&&p.cel)cel.bob(d,p)
    else if(style==='curl'){
     P('M-57 21 Q-72 15 -62 1 Q-77 -14 -62 -26 Q-68 -41 -47 -46 Q-45 -62 -25 -58 Q-16 -74 4 -62 Q23 -73 33 -56 Q55 -58 56 -40 Q71 -27 59 -14 L47 -25 Q37 -20 25 -31 Q13 -23 4 -31 Q-2 -21 -17 -26 Q-22 -14 -37 -18 Q-35 1 -48 4Z',hair)
    }else if(style==='bun'){
     P('M-60 24 Q-74 -18 -51 -43 Q-18 -80 28 -55 Q57 -45 62 -12 Q43 -23 31 -37 Q18 -19 1 -16 Q-26 -11 -44 -8 L-57 27Z',hair)
     P('M-50 -28 Q-31 -52 4 -51 M-44 -21 Q-33 -33 -17 -32',null,'#ffffff24',2)
    }else if(style==='crop'){
     P('M-60 13 L-66 -22 L-59 -25 L-56 -40 L-36 -46 L-21 -59 L-5 -57 L7 -66 L28 -55 L39 -57 L56 -36 L62 -16 L38 -27 L25 -23 L1 -34 L-12 -23 L-33 -22 L-49 -4Z',hair)
    }else{
     P('M-59 13 L-64 2 L-62 -18 Q-48 -64 0 -63 Q41 -65 60 -22 Q47 -20 34 -32 Q12 -23 -28 -21 L-49 -13Z',hair)
     P('M-32 -52 Q-15 -52 1 -36 M-19 -57 L-3 -47',null,'#ffffff28',2)
    }
    }
    if(style==='cap'||style==='helmet'){
     let hard=style==='helmet'
     P('M-63 -13 Q-55 -73 -2 -71 Q45 -72 60 -25 L60 -14 Q1 -34 -63 -6Z',hard?'#f3ab19':'#af3d29')
     P(hard?'M-64 -15 Q15 -34 73 -18 L75 -12 Q5 -22 -64 -5Z':'M-63 -26 Q5 -45 60 -29 L63 -14 Q7 -30 -63 -9Z',hard?'#ffc336':'#e5572d')
     if(hard)P('M-14 -31 L-10 -72 L5 -72 L11 -31 M-36 -29 Q-35 -51 -25 -61 M27 -58 Q37 -52 38 -30',null,'#99631a',2)
     else for(let i=-48;i<54;i+=12)L([i,-31+.0019*i*i,i+1,-22+.0019*i*i],'#8e3326',1.4)
    }
   },1)
   wardrobe.hat(d,p)
   if(rim){
    at(0,0,0,Math.sign(rim),()=>fade(abs(rim),()=>{
     P('M26 -50 C70 -28 66 57 -5 57 Q53 38 55 2 Q57 -26 26 -50Z','#ffeb9ecc',null)
     glow(39,13,84,'#ffec8f64')
    }),1)
   }
   if(p.sideLight){
    const {strength=.5,edge=4,angle=0,side=-1}=p.sideLight
    at(0,0,angle,side<0?1:-1,()=>fade(strength,()=>{
     // Off-axis desk light. A broader penumbra on the cheek than in the hair.
     g.save()
     g.beginPath();g.ellipse(0,0,59,58,0,0,PI*2);g.clip()
     const l=grad(edge-21,0,edge+24,0,'#ffd88722','#33152836','#16122d94','#100c21c9')
     R(-68,-65,136,130,l,null)
     glow(-40,2,63,'#ffe29268')
     g.restore()
    }),1)
   }
   if(away)return
   if(near)return wardrobe.near(d,p,side)
   const by=down*3,sh=mouth==='shock'
   for(let i=0;i<2;i++){
    let far=(i===1)===(side===1),k=far?1-u*u*.63:1
    if((u>.955||arc>=1)&&far)continue
    if(far)k*=1-arc
    at(eyes[i],by,0,k,()=>eye(d,p,i,u,side),1)
   }
   rig?.draw(d)
   if(p.moustache)wardrobe.whiskers(d,p,cx,23+by*.55)
   at(cx,23+by*.55,0,1-u*.32,()=>{
    if(mouth==='laugh'||mouth==='talk'){P('M-12 -4 L12 -4 Q9 13 0 12 Q-9 12 -12 -4Z','#511921');P('M-7 7 Q0 0 7 7 Q0 15 -7 7Z','#f4786e',null);L([-9,-2,9,-2],W,3)}
    else if(mouth==='grin')P('M-10 -3 L9 -3 Q6 9 -3 5 Q-9 4 -10 -3Z',W,K,1.5)
    else if(mouth==='hmm')P('M-9 2 Q-2 -3 2 1 L9 1',null,K,2)
    else if(sh||mouth==='o')O(0,1,sh?5.5:4,sh?8:5,'#541d24')
    else if(mouth==='sip')O(0,0,2,1,K)
    else if(mouth==='flat')L([-7,0,7,0],K,2.3)
    else P('M-9 0 Q0 7 9 -1',null,K,2.2)
   },1)
  })
  if(p.frontArm&&!p.afterProps)forearm(d,p,grip)
  if(grip){
   const {q,tx,ty,bend,k}=grip
   hand(q*34*wide,74,tx,ty,bend)
   O(tx,ty,2+k*.8,2+k*.8,K,null)
  }
 })
}
function forearm(d,p,grip){
 const {hand,O,L,at}=d,{tilt=0,down=0,turn=0,wide=1,armR,armL}=p,cx=turn*46
  if(p.frontArm){
   const q=p.frontArm==="R"?1:-1,a=q===1?armR:armL
   if(a&&grip?.q!==q){
    const b=p.hush??0
    if(!Number.isFinite(b)||b<0||b>1)throw Error('Use hush 0 to 1')
    if(!b){hand(q*34*wide,74,...a);O(a[0],a[1],3,3,K,null)}
    else{
     // The fingertip follows the turned mouth while the elbow folds.
     const ang=q*(1-b)*1.62,px=cx*cos(tilt)-(23+down*1.65)*sin(tilt),py=cx*sin(tilt)+(23+down*1.65)*cos(tilt)
     const wx=a[0]*(1-b)+b*(px+q*1.7),wy=a[1]*(1-b)+b*(py+13)
     hand(q*34*wide,74,wx,wy,(a[2]??18)*(1-b)+q*b*28,0,a[4]??3.4)
     at(wx,wy,ang,1,()=>{O(0,0,3,3,K,null);L([0,0,0,-10-6*b],K,3.2);L([q*5,-5,0,0,-q*5,-4],K,2.7)})
    }
   }
  }
}
return {...ink, actor}
})()
