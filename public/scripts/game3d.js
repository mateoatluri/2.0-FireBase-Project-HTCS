/* A local WebGL renderer. Game rules and input remain in game.js. */
(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const rgb = hex => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255);
  const mint = rgb('#83e7ad'), gold = rgb('#e9c977'), skin = rgb('#bc8e69');
  const dark = rgb('#172b26'), white = rgb('#eee9d2'), orange = rgb('#e68c42');
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  const smooth = t => { t=clamp(t,0,1); return t*t*(3-2*t); };
  const mix = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);
  const motion = {
    scale: 1.5, rimHeight: 180, rimRadius: 16, ballRadius: 7.5,
    chargeTime: .30, jumpDuration: .56, jumpHeight: 28,
    upperArm: 22, forearm: 24, shoulderHeight: 92, gravity: 1900,
    lift(p) {
      const t=clamp(1-(p.shotJump||0)/this.jumpDuration,0,1);
      return this.jumpHeight*4*t*(1-t);
    },
    dunkLift(t) { return t<.36?64*smooth(t/.36):t<.78?64:64*(1-smooth((t-.78)/.22)); },
    // Two rigid links: the hand target is clamped before the elbow is solved.
    arm(shoulder,target,pole) {
      const delta=target.map((v,i)=>v-shoulder[i]);
      const length=Math.hypot(...delta),d=clamp(length,Math.abs(this.upperArm-this.forearm)+.01,this.upperArm+this.forearm-.01);
      const n=length>.001?delta.map(v=>v/length):[0,0,-1];
      const hand=shoulder.map((v,i)=>v+n[i]*d);
      const along=(this.upperArm**2-this.forearm**2+d*d)/(2*d);
      let bend=pole.map((v,i)=>v-n[i]*pole.reduce((sum,x,j)=>sum+x*n[j],0));
      if(Math.hypot(...bend)<.001) bend=Math.abs(n[2])<.9?[-n[1],n[0],0]:[1,0,0];
      const size=Math.hypot(...bend),height=Math.sqrt(Math.max(0,this.upperArm**2-along*along));
      const elbow=shoulder.map((v,i)=>v+n[i]*along+bend[i]/size*height);
      return {shoulder,elbow,hand};
    },
    point(p,x,y,z,lift=0) {
      const yaw=p.yaw||0;
      return [p.x+x*Math.cos(yaw)-y*Math.sin(yaw),p.y+x*Math.sin(yaw)+y*Math.cos(yaw),z+lift];
    },
    gatherBall(p,fill) {
      const t=smooth(fill/.7);
      const target=this.point(p,5,-18,101+29*t,this.lift(p));
      return p.gatherFrom?mix(p.gatherFrom,target,smooth(fill/.25)):target;
    },
    dribbleBall(p) {
      const r=this.ballRadius,phase=p.dribblePhase||0;
      const u=clamp(1-(p.dribble||0)/.18,0,1);
      let x=p.hand*30,y=-12,z=r+52*(.5+.5*Math.cos(phase*TAU));
      if(p.dribble>0) {
        x=p.hand*(-30+60*smooth(u));y=-12-8*Math.sin(u*Math.PI);
        const start=p.crossHeight||r+52;
        z=u<.5?r+(start-r)*(1-smooth(u*2)):r+52*smooth((u-.5)*2);
      }
      return this.point(p,x,y,z);
    },
    pose(p,s,isYou) {
      const hasBall=s.owner===(isYou?'you':'cpu');
      const shooting=s.shot&&s.shot.who===(isYou?'you':'cpu');
      const dunk=shooting&&s.shot.kind==='dunk',t=shooting?clamp(s.shot.t/s.shot.duration,0,1):0;
      const gathering=hasBall&&((isYou&&s.charge!==null)||(p.gather||0)>0);
      const fill=isYou?s.charge/this.chargeTime:(.21-(p.gather||0))/this.chargeTime;
      const lift=dunk?this.dunkLift(t):(p.shotJump||0)>0?this.lift(p):p.jump>0?Math.max(0,Math.sin(p.jump/.65*Math.PI))*32:0;
      // Stumble, sink onto a bent knee, then stand up again.
      const fall=p.fallen>0?clamp((1.1-p.fallen)/1.1,0,1):0;
      const collapse=p.fallen>0?smooth(fall/.32)*(1-smooth((fall-.62)/.38)):0;
      const stagger=p.fallen>0?Math.sin(Math.min(1,fall/.45)*Math.PI):0;
      const crouch=p.slide?9:(p.shotJump||0)>0&&p.shotJump<.10?Math.sin(p.shotJump/.10*Math.PI)*4:0;
      const cross=p.dribble>0?p.hand*Math.sin((1-p.dribble/.18)*Math.PI)*4:0;
      const point=(x,y,z)=>this.point(p,x+cross*z/120+stagger*10*z/120,y+collapse*11*z/120,z-collapse*Math.min(z,39)-crouch*Math.min(1,z/55),lift);
      const moving=clamp(Math.hypot(p.vx,p.vy)/180,0,1);
      const stride=(p.shotJump||0)>0?0:Math.sin(s.time*13)*moving*13;
      const legs=[-1,1].map(side=>({hip:point(side*6,0,57),knee:point(side*(p.slide?15:8)+stagger*side*8,side*stride*.5+collapse*(side>0?17:-8),30),ankle:point(side*(p.slide?23:9)+stagger*side*13,side*stride+collapse*(side>0?22:-12),5+Math.max(0,side*stride*.3))}));
      const arms=[-1,1].map(side=>{
        const shoulder=point(side*12,0,this.shoulderHeight);
        let target=point(side*(p.slide?33:18),-3,56);
        if(hasBall&&s.phase==='play'&&!gathering) {
          const u=clamp(1-(p.dribble||0)/.18,0,1),x=p.dribble>0?p.hand*(-30+60*smooth(u)):p.hand*30;
          if(side===p.hand||p.dribble>0) target=point(x+side*2,-12,61+9*Math.cos((p.dribblePhase||0)*TAU));
        }
        if(gathering) { const b=this.gatherBall(p,fill);target=[b[0]+side*6,b[1],b[2]]; }
        else if(shooting) {
          if(dunk&&t<.85) target=[s.ball.x+side*5,s.ball.y,s.ball.z];
          else {
            const extend=smooth(s.shot.t/.09),relax=smooth((s.shot.t-.22)/.32);
            const start=s.shot.releaseHand||point(side*7,-18,130);
            const follow=point(side===p.hand?8:-11,-21,side===p.hand?134:119);
            target=mix(mix(start,follow,extend),point(side*18,-4,59),relax);
          }
        } else if(p.jump>0) target=point(side*15,-8,134);
        else if(p.steal>0&&side===(p.reachSide||1)) {
          const sweep=Math.sin(clamp((.28-p.steal)/.28,0,1)*Math.PI);
          const rest=point(side*18,-3,56),goal=p.reachTarget||point(side*20,-30,62);
          target=mix(rest,goal,sweep);
        }
        if(p.fallen>0) target=point(side*(28+stagger*8),-10,64+stagger*25);
        const yaw=p.yaw||0,pole=[side*Math.cos(yaw)+.5*Math.sin(yaw),side*Math.sin(yaw)-.5*Math.cos(yaw),-.15];
        return this.arm(shoulder,target,pole);
      });
      return {point,legs,arms,lift,collapse,gathering};
    }
  };
  class Garden3D {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = this.gl = canvas.getContext('webgl', {antialias:true,alpha:false});
      if (!gl) throw new Error('WebGL unavailable');
      const shader = (kind, source) => {
        const s = gl.createShader(kind); gl.shaderSource(s,source); gl.compileShader(s);
        if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const program = this.program = gl.createProgram();
      gl.attachShader(program,shader(gl.VERTEX_SHADER,`
        attribute vec3 position; attribute vec3 color; varying vec3 shade;
        void main(){
          // A low, slightly diagonal perspective makes volume and height readable.
          vec2 ground = position.xy - vec2(500.0,420.0);
          float side = ground.x * .985 - ground.y * .174;
          float forward = ground.x * .174 + ground.y * .985;
          float depth = forward * .84 + position.z * .54;
          float w = 1.0 - depth / 1500.0;
          float vertical = forward * .54 - position.z * .84;
          gl_Position = vec4(side / 500.0, -vertical / 380.0 - .21 * w, -depth / 1500.0, w);
          shade = color;
        }`));
      gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
        precision mediump float; varying vec3 shade;
        void main(){gl_FragColor=vec4(shade,1.0);}`));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error('3D initialization failed');
      this.buffer = gl.createBuffer();
      this.position = gl.getAttribLocation(program,'position');
      this.color = gl.getAttribLocation(program,'color');
      this.storage = new Float32Array(600000); this.count = 0;
      gl.enable(gl.DEPTH_TEST); gl.clearColor(.025,.075,.064,1);
      canvas.addEventListener('webglcontextlost', e => {
        e.preventDefault(); this.lost = true;
        document.getElementById('restart').click();
        document.getElementById('game-mode').value = '2d';
        document.getElementById('mode-note').textContent = 'The 3D connection was lost. Choose 2D to keep playing, or retry 3D.';
      });
    }
    tri(a,b,c,color,light=1) {
      if (this.modelTransform) { const f=this.modelTransform; a=f(a);b=f(b);c=f(c); }
      if (this.count + 18 > this.storage.length) { const larger = new Float32Array(this.storage.length * 2); larger.set(this.storage); this.storage = larger; }
      for (const p of [a,b,c]) {
        for (let i=0;i<3;i++) this.storage[this.count++]=p[i];
        for (let i=0;i<3;i++) this.storage[this.count++]=color[i]*light;
      }
    }
    quad(a,b,c,d,col,light=1) { this.tri(a,b,c,col,light);this.tri(a,c,d,col,light); }
    box(x,y,z,w,d,h,col) {
      const a=[x-w/2,y-d/2,z],b=[x+w/2,y-d/2,z],c=[x+w/2,y+d/2,z],e=[x-w/2,y+d/2,z];
      const A=[a[0],a[1],z+h],B=[b[0],b[1],z+h],C=[c[0],c[1],z+h],E=[e[0],e[1],z+h];
      this.quad(A,B,C,E,col,1.08);this.quad(a,b,B,A,col,.65);this.quad(b,c,C,B,col,.82);this.quad(c,e,E,C,col,.93);this.quad(e,a,A,E,col,.72);
    }
    sphere(p,r,col,rings=5,sides=8) {
      const point=(i,j)=>{const lat=-Math.PI/2+i*Math.PI/rings,lon=j*TAU/sides;return [p[0]+r*Math.cos(lat)*Math.cos(lon),p[1]+r*Math.cos(lat)*Math.sin(lon),p[2]+r*Math.sin(lat)];};
      for(let i=0;i<rings;i++)for(let j=0;j<sides;j++)this.quad(point(i,j),point(i,j+1),point(i+1,j+1),point(i+1,j),col,.50+.38*(i/rings)+.22*Math.cos(j*TAU/sides+1));
    }
    limb(a,b,r,col,sides=7) {
      const v=b.map((x,i)=>x-a[i]),len=Math.hypot(...v)||1,n=v.map(x=>x/len);
      const ref=Math.abs(n[2])<.9?[0,0,1]:[0,1,0];
      const u=[n[1]*ref[2]-n[2]*ref[1],n[2]*ref[0]-n[0]*ref[2],n[0]*ref[1]-n[1]*ref[0]];
      const ul=Math.hypot(...u);for(let i=0;i<3;i++)u[i]/=ul;
      const w=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]];
      const pt=(p,t)=>p.map((x,i)=>x+r*(u[i]*Math.cos(t)+w[i]*Math.sin(t)));
      for(let j=0;j<sides;j++) {const t=j*TAU/sides,T=(j+1)*TAU/sides,A=pt(a,t),B=pt(a,T),C=pt(b,T),D=pt(b,t);this.quad(A,B,C,D,col,.66+.32*Math.cos(t-1));this.tri(b,D,C,col);}
    }
    ring(x,y,z,r,col,width=1.4,start=0,end=TAU,segments=48) {
      for(let i=0;i<segments;i++) {const a=start+(end-start)*i/segments,b=start+(end-start)*(i+1)/segments;this.limb([x+Math.cos(a)*r,y+Math.sin(a)*r,z],[x+Math.cos(b)*r,y+Math.sin(b)*r,z],width,col,4);}
    }
    court() {
      this.box(500,420,-16,950,680,12,rgb('#102d25'));
      this.box(500,417,-5,794,557,5,rgb('#896644'));
      for(let i=0;i<39;i++) {
        const c=rgb(i%3===0?'#b19463':i%3===1?'#bba071':'#b59a6b');
        this.box(120+i*20,417,.05,19.4,545,.25,c);
      }
      this.box(500,274,.5,224,255,.4,rgb('#235844'));
      const line=(a,b,col=white,r=1.3)=>this.limb([...a,1.4],[...b,1.4],r,col,4);
      line([110,145],[890,145]);line([890,145],[890,690]);line([890,690],[110,690]);line([110,690],[110,145]);
      line([388,145],[388,401]);line([612,145],[612,401]);line([388,401],[612,401]);
      this.ring(500,401,1.5,80,white,1.2,0,Math.PI,32);
      this.ring(500,163,1.5,66,white,1.1,0,Math.PI,26);
      this.ring(500,690,1.5,68,white,1.2,Math.PI,TAU,30);
    }
    crowd(s) {
      // Low bleachers and a restrained crowd, with team-colored shirts.
      for(let side=0;side<2;side++)for(let row=0;row<2;row++) {
        const x=side?935+row*23:65-row*23;
        this.box(x,420,0,20,490,12+row*12,rgb('#1c3e31'));
        for(let j=0;j<14;j++) {
          const y=190+j*34,z=12+row*12,col=side?gold:mint;
          const cheering=s.cheer.time>0&&s.cheer.team===(side?'cpu':'you');
          this.limb([x,y,z],[x,y,z+13],4,col,5);this.sphere([x,y,z+20],4.5,skin,3,5);
          for(const sign of [-1,1])this.limb([x,y+sign*4,z+10],[x+(cheering?Math.sin(s.time*12+j)*3:0),y+sign*9,z+(cheering?25:4)],1.6,skin,4);
        }
      }
    }
    basket() {
      const h=motion.rimHeight,r=motion.rimRadius;
      this.box(500,113,0,38,32,9,dark);
      this.limb([500,113,9],[500,113,h+18],3,dark,10);
      this.limb([500,113,h+18],[500,141,h+18],2.5,dark,10);
      this.box(500,141,h-2,84,3,49,rgb('#b9c9bb'));
      this.box(500,143,h+5,32,1,22,white);this.box(500,144,h+7,28,1,18,rgb('#729187'));
      this.limb([500,144,h],[500,163,h],1.7,orange);
      this.ring(500,163,h,r,orange,1.5,0,TAU,36);
      this.ring(500,163,h-24,r*.62,white,.5,0,TAU,16);
      for(let i=0;i<12;i++) {
        const a=i*TAU/12;
        for(const sign of [-1,1])this.limb([500+r*Math.cos(a),163+r*Math.sin(a),h-1],[500+r*.62*Math.cos(a+sign*TAU/24),163+r*.62*Math.sin(a+sign*TAU/24),h-24],.45,white,4);
      }
    }
    player(p,s,isYou) {
      const col=isYou?mint:gold,pose=motion.pose(p,s,isYou),point=pose.point;
      this.ring(p.x,p.y,1.8,22,col,1.1);
      for(let j=0;j<16;j++)this.tri([p.x,p.y,1.7],[p.x+18*Math.cos(j*TAU/16),p.y+12*Math.sin(j*TAU/16),1.7],[p.x+18*Math.cos((j+1)*TAU/16),p.y+12*Math.sin((j+1)*TAU/16),1.7],rgb('#54734c'));
      for(const leg of pose.legs) {
        this.limb(leg.hip,leg.knee,3.3,dark,10);this.sphere(leg.knee,3.1,skin,5,8);
        this.limb(leg.knee,leg.ankle,2.6,skin,10);
        const shoe=motion.point(p,0,-7,0),toe=[leg.ankle[0]+shoe[0]-p.x,leg.ankle[1]+shoe[1]-p.y,leg.ankle[2]];
        this.limb(leg.ankle,toe,3.4,white,10);
      }
      // A tapered jersey, narrow waist, long legs, and rounded joints.
      for(let i=0;i<12;i++) {
        const a=i*TAU/12,b=(i+1)*TAU/12;
        const waist=t=>point(Math.cos(t)*7,Math.sin(t)*4.5,58);
        const chest=t=>point(Math.cos(t)*11,Math.sin(t)*6,92);
        this.quad(waist(a),waist(b),chest(b),chest(a),col,.72+.25*Math.cos(a-1));
        this.tri(point(0,0,92),chest(a),chest(b),col);
      }
      this.limb(point(-6,0,55),point(6,0,55),4.2,dark,10);
      this.limb(point(0,0,92),point(0,0,103),3.3,skin,10);
      this.sphere(point(0,-1,112),8,skin,9,14);this.sphere(point(0,0,116),6.8,dark,7,12);
      for(const arm of pose.arms) {
        this.sphere(arm.shoulder,3,col,5,8);this.limb(arm.shoulder,arm.elbow,2.55,skin,10);
        this.sphere(arm.elbow,2.6,skin,5,8);this.limb(arm.elbow,arm.hand,2.15,skin,10);this.sphere(arm.hand,2.6,skin,5,8);
      }
      this.limb(point(-5,6,77),point(5,6,77),1.2,white,6);
      if(isYou) {
        const head=point(0,0,137);this.tri([head[0]-5,head[1],head[2]],[head[0]+5,head[1],head[2]],[head[0],head[1],head[2]-8],mint);
        if(s.charge!==null) {
          const fill=Math.min(1,s.charge/motion.chargeTime);
          this.box(p.x+43,p.y,27,6,3,65,dark);
          this.box(p.x+43,p.y+2,27+s.green.low*65,6,2,(s.green.high-s.green.low)*65,mint);
          this.box(p.x+43,p.y+4,27+fill*65,8,2,2,white);
        }
      }
    }
    ball(s) {
      const b=s.ball;if(!b)return;
      const z=Math.max(motion.ballRadius,b.z);
      for(let j=0;j<16;j++)this.tri([b.x,b.y,2],[b.x+9*Math.cos(j*TAU/16),b.y+7*Math.sin(j*TAU/16),2],[b.x+9*Math.cos((j+1)*TAU/16),b.y+7*Math.sin((j+1)*TAU/16),2],rgb('#685b3c'));
      const team=s.shot?s.shot.who:s.owner||b.lastOwner;
      if(team&&s.streaks[team]>=3)for(let i=0;i<5;i++)this.sphere([b.x+Math.sin(i*2+s.time*10)*5,b.y,z+9+i*3],5-i*.7,i%2?gold:orange,3,5);
      this.sphere([b.x,b.y,z],motion.ballRadius,orange,10,16);
      // Three great-circle seams turn with the ball.
      const spin=s.time*4;
      for(let axis=0;axis<3;axis++)for(let i=0;i<24;i++) {
        const pt=t=>{const c=Math.cos(t+spin)*(motion.ballRadius+.08),d=Math.sin(t+spin)*(motion.ballRadius+.08);return axis===0?[b.x+c,b.y+d,z]:axis===1?[b.x+c,b.y,z+d]:[b.x,b.y+c,z+d];};
        this.limb(pt(i*TAU/24),pt((i+1)*TAU/24),.48,rgb('#593a23'),4);
      }
    }
    render(s) {
      if (this.lost) return;
      const ratio=Math.min(window.devicePixelRatio||1,2),width=Math.round(this.canvas.clientWidth*ratio)||1000,height=Math.round(width*.76);
      if(this.canvas.width!==width||this.canvas.height!==height){this.canvas.width=width;this.canvas.height=height;}
      if (!this.staticMesh) {
        this.count=0;this.court();
        this.basket();
        this.staticMesh=this.storage.slice(0,this.count);
      }
      this.storage.set(this.staticMesh);this.count=this.staticMesh.length;
      this.ring(500,163,1.5,330,s.cleared?white:mint,s.cleared?1.5:2.6,0,Math.PI,72);
      this.crowd(s);this.player(s.you,s,true);this.player(s.cpu,s,false);this.ball(s);
      const gl=this.gl;gl.viewport(0,0,width,height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);
      gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferData(gl.ARRAY_BUFFER,this.storage.subarray(0,this.count),gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.position);gl.vertexAttribPointer(this.position,3,gl.FLOAT,false,24,0);
      gl.enableVertexAttribArray(this.color);gl.vertexAttribPointer(this.color,3,gl.FLOAT,false,24,12);
      gl.drawArrays(gl.TRIANGLES,0,this.count/6);
    }
  }
  Garden3D.motion=motion;
  window.Garden3D=Garden3D;
})();
