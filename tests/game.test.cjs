// Run with: node --test tests/game.test.cjs
// Headless rule tests use the real game loop with a minimal DOM/canvas adapter.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function game(random = .5, AudioContext, difficulty = 'normal', mode = '2d') {
  const nodes = new Map();
  let recording = false; const commands = [];
  const context = new Proxy({}, { get: (_, key) => key === 'createRadialGradient' ? () => ({addColorStop(){}}) : (...args) => {if(recording)commands.push({method:key,args});}, set: (_,key,value) => {if(recording)commands.push({property:key,value});return true;} });
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, {style:{},value:id === 'difficulty' ? difficulty : id === 'game-mode' ? mode : '',textContent:'',hidden:false,listeners:{},addEventListener(name,callback){this.listeners[name]=callback;},setAttribute(){},focus(){},getContext:()=>context});
    return nodes.get(id);
  };
  const gl = new Proxy({
    getShaderParameter:()=>true,getProgramParameter:()=>true,getAttribLocation:()=>0,
    bufferData(_target,data){ assert.ok(data.length>0); assert.ok(Array.from(data).every(Number.isFinite),'3D vertices must be finite'); },
    drawArrays(_mode,_start,count){ assert.ok(count>0); }
  }, {get:(target,key)=>target[key] || (()=>({}))});
  get('game3dCanvas').getContext=()=>gl;
  const math = Object.create(Math); math.random = () => random;
  const sandbox = {Math:math, document:{getElementById:get,addEventListener(){},querySelectorAll:()=>[]},window:{AudioContext,addEventListener(){}},requestAnimationFrame(){}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/scripts/game3d.js'),'utf8'),sandbox);
  const source = fs.readFileSync(path.join(__dirname,'../public/scripts/game.js'),'utf8').replace('reset();requestAnimationFrame(frame);', `
    reset();
    globalThis.game = { start, reset, pause, press, release, update, render, shoot, possession, beginCharge, crossover, timingWindow, crossBall, attemptSteal, dunk, motion:window.Garden3D.motion,
      get you(){return you}, get cpu(){return cpu}, get ball(){return ball}, get scores(){return scores},
      get state(){return state}, get phase(){return phase}, get owner(){return owner}, get cleared(){return cleared},
      get streaks(){return streaks}, get cheer(){return cheer}, get green(){return green}, get shot(){return shot}, get clock(){return clock}, get charge(){return charge},
      set clock(v){clock=v}, set scores(v){scores=v}
    };`);
  vm.runInNewContext(source,sandbox);
  const g = sandbox.game; g.start();
  for(let i=0;i<80;i++)g.update(1/60);
  g.captureRender = () => {commands.length=0;recording=true;g.render();recording=false;return commands.slice();};
  g.click = id => get(id).listeners.click();
  g.text = id => get(id).textContent;
  g.node = get;
  return g;
}
function advance(g, seconds) { for(let i=0;i<seconds*60;i++)g.update(1/60); }
function openShot(g, y=550, release=.70) {
  g.you.x=500;g.you.y=y;g.cpu.x=800;g.cpu.y=300;g.possession('you',false);g.beginCharge();g.shoot('you',release);
}
test('green release awards three outside arc and maker keeps ball',()=>{
  const g=game();openShot(g);assert.equal(g.shot.value,3);assert.equal(g.shot.made,true);
  advance(g,1.6);assert.equal(g.scores.you,3);assert.equal(g.owner,'you');
  advance(g,3);assert.equal(g.owner,'you');assert.equal(g.phase,'play');
});
test('inside arc is two; reaching 11 ends game and restart resets it',()=>{
  const g=game();g.scores={you:9,cpu:6};openShot(g,320);assert.equal(g.shot.value,2);
  advance(g,1.6);assert.equal(g.scores.you,11);assert.equal(g.state,'over');
  g.start();assert.equal(g.scores.you,0);assert.equal(g.scores.cpu,0);assert.equal(g.state,'live');
});
test('hold and release space produces green shot at the meter target',()=>{
  const g=game();g.cpu.x=800;g.press('Space');assert.equal(g.charge,0);
  advance(g,.45);g.release('Space');assert.equal(g.phase,'shot');assert.equal(g.shot.made,true);
});
test('holding past meter end automatically releases a late shot',()=>{
  const g=game(.99);g.cpu.x=800;g.press('Space');advance(g,.66);
  assert.equal(g.phase,'shot');assert.equal(g.charge,null);assert.equal(g.shot.made,false);
});
test('misses create a live rebound; defensive rebound must clear',()=>{
  const g=game(.99);openShot(g,550,0);advance(g,1.6);assert.equal(g.phase,'loose');
  // Place CPU at the loose ball and allow the bounce to settle.
  for(let i=0;i<180&&g.phase==='loose';i++){g.cpu.x=g.ball.x;g.cpu.y=g.ball.y;g.update(1/60);}
  assert.equal(g.owner,'cpu');assert.equal(g.cleared,false);
  g.shoot('cpu',.8);assert.equal(g.shot,null);
  g.cpu.x=500;g.cpu.y=600;g.update(1/60);assert.equal(g.cleared,true);
});
test('a steal changes possession, clears the charge, and enforces clearing',()=>{
  const g=game(.1);g.cpu.x=500;g.cpu.y=320;g.you.x=520;g.you.y=340;g.possession('cpu',false);
  g.crossover();assert.equal(g.owner,'you');assert.equal(g.cleared,false);g.beginCharge();assert.equal(g.charge,null);
  g.you.y=600;g.update(1/60);assert.equal(g.cleared,true);g.beginCharge();assert.equal(g.charge,0);
});
test('crossover switches ball hand and briefly beats a nearby defender',()=>{
  const g=game();const hand=g.you.hand;g.crossover();assert.equal(g.you.hand,-hand);assert.ok(g.cpu.stun>0);
});
test('clock expiration switches possession and resets the clock',()=>{
  const g=game();g.clock=.01;g.update(.02);assert.equal(g.owner,'cpu');assert.equal(g.clock,24);assert.equal(g.phase,'check');
});
test('pause freezes rules and cancels held inputs; resume continues',()=>{
  const g=game();g.press('Space');g.pause();const clock=g.clock,y=g.you.y;
  g.press('KeyW');advance(g,2);assert.equal(g.clock,clock);assert.equal(g.you.y,y);assert.equal(g.charge,null);
  g.pause();assert.equal(g.state,'live');
});
test('CPU can attack, score and win a complete unattended game',()=>{
  const g=game(.5);let steps=0;
  while(g.state!=='over'&&steps<60*300){g.update(1/60);steps++;if(steps%60===0)g.render();}
  assert.equal(g.state,'over');assert.ok(g.scores.cpu>=11);assert.ok(Number.isFinite(g.cpu.x));
});
test('movement stays on court and cannot pass through a defender',()=>{
  const g=game();g.press('KeyA');g.press('KeyS');advance(g,10);g.release('KeyA');g.release('KeyS');
  assert.ok(g.you.x>=128);assert.ok(g.you.y<=672);assert.ok(Math.hypot(g.you.x-g.cpu.x,g.you.y-g.cpu.y)>=35.9);
});

test('slower meter accepts green releases around 0.45 seconds',()=>{
  for(const hold of [.40,.45,.50]) {
    const g=game();g.cpu.x=850;g.cpu.y=200;g.press('Space');advance(g,hold);g.release('Space');
    assert.equal(g.shot.made,true,`hold ${hold}s should be green`);
    assert.ok(g.shot.t<.02,'release occurs before the meter expires');
  }
});
test('Shift gives a faster defensive slide with a visible stance',()=>{
  const normal=game(),slide=game();
  for(const g of [normal,slide]){g.you.x=200;g.cpu.x=800;g.possession('cpu',false);g.press('KeyS');}
  slide.press('ShiftLeft');advance(normal,.2);advance(slide,.2);
  assert.ok(slide.you.y>normal.you.y+10);assert.equal(slide.you.slide,true);slide.render();
  slide.release('ShiftLeft');slide.update(1/60);assert.equal(slide.you.slide,false);
  slide.possession('you',false);slide.press('ShiftLeft');slide.update(1/60);assert.equal(slide.you.slide,false);
});
test('K steps away from the rim, preserves the ball, and has a cooldown',()=>{
  const g=game();g.you.y=450;g.cpu.x=800;g.possession('you',false);
  g.press('KeyK');g.release('KeyK');assert.ok(g.you.step>0);advance(g,.28);
  assert.ok(g.you.y>530);assert.equal(g.owner,'you');assert.equal(g.you.step,0);
  g.press('KeyK');g.release('KeyK');assert.equal(g.you.step,0);
  advance(g,1);g.press('KeyK');assert.ok(g.you.step>0);
});
test('crossover animates the dribble across the body',()=>{
  const g=game();g.cpu.x=850;g.press('KeyJ');g.update(1/60);
  assert.ok(g.you.dribble>0);assert.ok(g.ball.x>g.you.x);
  advance(g,.24);assert.ok(g.ball.x<g.you.x);g.render();
});
test('E steals from the ball side and cannot steal from far away',()=>{
  const g=game(.1);g.cpu.x=500;g.cpu.y=300;g.you.x=540;g.you.y=320;g.possession('cpu',false);
  g.press('KeyE');assert.equal(g.owner,'you');assert.equal(g.cleared,false);
  const far=game(.1);far.cpu.x=800;far.you.x=200;far.possession('cpu',false);far.press('KeyE');assert.equal(far.owner,'cpu');
});
test('Space dunks near the rim with a leap, slam, two points, and retained possession',()=>{
  const g=game();g.you.x=500;g.you.y=270;g.cpu.x=850;g.possession('you',false);g.press('Space');
  assert.equal(g.shot.kind,'dunk');advance(g,.3);assert.ok(g.you.y<270);assert.ok(g.ball.z>40);g.render();
  advance(g,.9);assert.equal(g.scores.you,2);assert.equal(g.owner,'you');assert.equal(g.phase,'scored');
});
test('dunks are unavailable from long range or before clearing the ball',()=>{
  const g=game();g.press('Space');assert.equal(g.charge,0);g.release('Space');assert.equal(g.shot.kind,'jumper');
  const uncleared=game();uncleared.you.y=250;uncleared.possession('you');uncleared.press('Space');assert.equal(uncleared.shot,null);assert.equal(uncleared.charge,null);
});
test('Space after CPU release blocks a reachable live shot into a loose ball',()=>{
  const g=game();g.cpu.x=500;g.cpu.y=350;g.you.x=540;g.you.y=365;g.possession('cpu',false);g.shoot('cpu',.8);
  assert.equal(g.phase,'shot');g.press('Space');assert.ok(g.you.jump>0);advance(g,.12);
  assert.equal(g.phase,'loose');assert.equal(g.scores.cpu,0);assert.equal(g.shot,null);assert.equal(g.ball.lastOwner,'cpu');
});
test('a defender must be near the live ball to block it',()=>{
  const g=game();g.cpu.x=500;g.cpu.y=350;g.you.x=850;g.you.y=650;g.possession('cpu',false);g.shoot('cpu',.8);
  g.press('Space');advance(g,.2);assert.equal(g.phase,'shot');assert.ok(g.shot);
});
test('CPU dunks can be blocked on takeoff',()=>{
  const g=game();g.cpu.x=500;g.cpu.y=265;g.you.x=535;g.you.y=270;g.possession('cpu',false);
  g.press('Space');
  // The CPU begins its own dunk through its real decision loop near the rim.
  for(let i=0;i<150&&(!g.shot||g.shot.kind!=='dunk');i++){
    g.cpu.x=500;g.cpu.y=265;g.you.x=535;g.you.y=270;g.update(1/60);
  }
  assert.equal(g.shot.kind,'dunk');g.you.jump=0;g.you.jumpCooldown=0;g.release('Space');g.press('Space');advance(g,.12);
  assert.equal(g.phase,'loose');assert.equal(g.scores.cpu,0);
});

test('slower gather retains a quick flight; a spaced green is not auto-blocked',()=>{
  const g=game(.99);g.cpu.x=800;g.cpu.y=300;g.press('Space');advance(g,.45);g.release('Space');
  assert.equal(g.shot.made,true);assert.ok(g.shot.duration<.7);
  advance(g,.75);assert.equal(g.scores.you,3);assert.equal(g.phase,'scored');
});
test('green window shrinks progressively as defense crowds the shooter',()=>{
  const g=game();const widths=[];
  for(const gap of [180,95,65,37]){
    g.cpu.x=g.you.x;g.cpu.y=g.you.y-gap;
    const w=g.timingWindow();widths.push(w.high-w.low);
  }
  assert.ok(widths[0]<.28);assert.ok(widths[0]>widths[1]);assert.ok(widths[1]>widths[2]);assert.ok(widths[2]>widths[3]);
  assert.ok(widths[3]<widths[0]/2);
});
test('green window responds to a closeout during the charge',()=>{
  const g=game();g.cpu.x=850;g.press('Space');const initial=g.green.high-g.green.low;
  g.cpu.x=g.you.x;g.cpu.y=g.you.y-40;g.update(1/120);
  assert.ok(g.green.high-g.green.low<initial/2);
});
test('clear-required arc glows only until the ball is taken outside',()=>{
  const g=game();g.you.x=500;g.you.y=350;g.cpu.x=850;g.possession('you');
  assert.equal(g.cleared,false);
  assert.ok(g.captureRender().some(c=>c.property==='shadowColor'&&c.value==='#83ffb0'));
  g.you.y=600;g.update(1/60);assert.equal(g.cleared,true);
  assert.ok(!g.captureRender().some(c=>c.property==='shadowColor'&&c.value==='#83ffb0'));
});
test('crossovers can be repeated after 0.23 seconds',()=>{
  const g=game();g.cpu.x=850;g.press('KeyJ');g.release('KeyJ');const hand=g.you.hand;
  advance(g,.1);g.press('KeyJ');g.release('KeyJ');assert.equal(g.you.hand,hand);
  advance(g,.14);g.press('KeyJ');assert.equal(g.you.hand,-hand);
});
test('driving toward the hoop and pressing Space automatically animates a dunk',()=>{
  const g=game();g.you.x=500;g.you.y=300;g.cpu.x=850;g.possession('you',false);
  g.press('KeyW');g.press('Space');assert.equal(g.shot.kind,'dunk');assert.equal(g.charge,null);
  advance(g,.2);assert.ok(g.ball.z>40);g.render();advance(g,.65);assert.equal(g.scores.you,2);
});
test('Space triggers a dunk animation at the rim even while stationary or retreating',()=>{
  for(const direction of [null,'KeyS']){
    const g=game();g.you.y=290;g.cpu.x=850;g.possession('you',false);if(direction)g.press(direction);
    g.press('Space');assert.equal(g.phase,'shot');assert.equal(g.shot.kind,'dunk');assert.equal(g.charge,null);
  }
});
test('CPU reaching during a crossover breaks its ankles without a turnover',()=>{
  const g=game(.1);g.you.x=500;g.you.y=400;g.cpu.x=500;g.cpu.y=350;
  g.press('KeyJ');g.update(1/60);assert.ok(g.cpu.fallen>0);assert.equal(g.owner,'you');
  assert.ok(g.text('play-call').includes('ANKLES'));g.render();
  const position=[g.cpu.x,g.cpu.y];advance(g,.3);assert.equal(g.cpu.x,position[0]);assert.equal(g.cpu.y,position[1]);
});
test('crossing in response to an active reach also breaks ankles',()=>{
  const g=game();g.cpu.x=g.you.x+50;g.cpu.y=g.you.y;g.cpu.steal=.2;g.press('KeyJ');
  assert.ok(g.cpu.fallen>0);assert.equal(g.owner,'you');
});
test('a player who reaches into a CPU crossover falls and then recovers',()=>{
  const g=game();g.cpu.x=500;g.cpu.y=330;g.you.x=580;g.you.y=330;g.possession('cpu',false);
  g.crossBall(g.cpu,g.you);g.press('KeyE');assert.ok(g.you.fallen>0);assert.equal(g.owner,'cpu');
  const x=g.you.x;g.press('KeyD');advance(g,.3);assert.equal(g.you.x,x);g.release('KeyD');
  advance(g,1);assert.equal(g.you.fallen,0);g.press('KeyD');advance(g,.1);assert.ok(g.you.x>x);
});
test('a crossover without a reach does not cause an ankle-break knockdown',()=>{
  const g=game();g.cpu.x=g.you.x+60;g.cpu.y=g.you.y;g.press('KeyJ');assert.equal(g.cpu.fallen,0);
});
test('three consecutive makes ignite the ball, survive check-up, and a miss ends fire',()=>{
  const g=game(.99);
  for(let i=1;i<=3;i++){openShot(g);advance(g,.75);assert.equal(g.streaks.you,i);}
  assert.equal(g.scores.you,9);assert.equal(g.cheer.team,'you');assert.ok(g.cheer.time>0);
  assert.ok(g.captureRender().some(c=>c.method==='quadraticCurveTo'));assert.equal(g.text('you-heat'),'ON FIRE');
  advance(g,2.9);assert.equal(g.streaks.you,3);assert.equal(g.owner,'you');
  openShot(g,550,0);advance(g,.75);assert.equal(g.streaks.you,0);
  assert.ok(!g.captureRender().some(c=>c.method==='quadraticCurveTo'));assert.equal(g.text('you-heat'),'');
});
test('a block resets a hot shooter streak and the CPU has an independent streak',()=>{
  const g=game(.1);
  for(let i=0;i<3;i++){
    g.cpu.x=500;g.cpu.y=350;g.you.x=850;g.you.y=650;g.possession('cpu',false);g.shoot('cpu',.8);advance(g,.65);
  }
  assert.equal(g.streaks.cpu,3);assert.equal(g.streaks.you,0);assert.equal(g.cheer.team,'cpu');
  g.cpu.x=500;g.cpu.y=350;g.you.x=540;g.you.y=365;g.possession('cpu',false);g.shoot('cpu',.8);g.press('Space');advance(g,.12);
  assert.equal(g.phase,'loose');assert.equal(g.streaks.cpu,0);
});
test('fans cheer for the scorer, settle down, and new game clears streaks',()=>{
  const g=game();openShot(g);advance(g,.75);assert.equal(g.cheer.team,'you');assert.ok(g.cheer.time>2);
  const cheering=g.captureRender();advance(g,2.5);assert.equal(g.cheer.time,0);
  const idle=g.captureRender();assert.notDeepEqual(cheering.filter(c=>c.method==='lineTo').slice(0,20),idle.filter(c=>c.method==='lineTo').slice(0,20));
  g.reset();assert.equal(g.streaks.you,0);assert.equal(g.streaks.cpu,0);assert.equal(g.cheer.time,0);
});
test('crowd sound plays after scoring and the mute button prevents later playback',()=>{
  let plays=0;
  class Audio {
    constructor(){this.state='running';this.sampleRate=8000;this.currentTime=0;this.destination={};}
    createBuffer(){return {getChannelData:()=>new Float32Array(4800)};}
    node(){return {connect(){return this;},start(){plays++;},stop(){}};}
    createBufferSource(){return this.node();}
    createGain(){const n=this.node();n.gain={setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}};return n;}
    createOscillator(){const n=this.node();n.frequency={setValueAtTime(){},linearRampToValueAtTime(){}};return n;}
    suspend(){this.state='suspended';return Promise.resolve();}
    resume(){this.state='running';return Promise.resolve();}
  }
  const g=game(.5,Audio);openShot(g);advance(g,.75);assert.equal(plays,9);
  g.click('crowd-sound');assert.equal(g.text('crowd-sound'),'Crowd: off');openShot(g);advance(g,.75);assert.equal(plays,9);
});

test('quarter-second release is now early and a half-filled meter keeps charging',()=>{
  const g=game(.99);g.cpu.x=850;g.cpu.y=200;g.press('Space');advance(g,.24);g.release('Space');
  assert.equal(g.shot.made,false);assert.equal(g.text('play-call').startsWith('EARLY'),true);
  const held=game();held.cpu.x=850;held.press('Space');advance(held,.4);assert.equal(held.phase,'play');assert.ok(held.charge>=.39);
});
test('court scoreboard updates on scores and resets for a new game',()=>{
  const g=game();openShot(g);advance(g,.75);
  assert.equal(g.text('court-you-score'),'03');assert.equal(g.text('court-cpu-score'),'00');
  assert.equal(g.text('score-announcement'),'You 3, CPU 0');
  g.click('restart');assert.equal(g.state,'intro');assert.equal(g.text('court-you-score'),'00');
  g.node('difficulty').value='hard';g.start();assert.equal(g.text('cpu-level'),'Hard');
});
test('difficulty scales CPU defense speed and shooting accuracy',()=>{
  const easy=game(.8,undefined,'easy'),hard=game(.8,undefined,'hard');
  for(const g of [easy,hard]){g.cpu.x=800;g.cpu.y=350;g.you.x=500;g.you.y=550;g.update(1/60);}
  assert.ok(Math.hypot(hard.cpu.vx,hard.cpu.vy)>Math.hypot(easy.cpu.vx,easy.cpu.vy));
  for(const g of [easy,hard]){g.cpu.x=500;g.cpu.y=350;g.you.x=850;g.you.y=600;g.possession('cpu',false);g.shoot('cpu',.8);}
  assert.equal(easy.shot.made,false);assert.equal(hard.shot.made,true);
});
test('difficulty persists through pause and restart; invalid selection falls back to Normal',()=>{
  const g=game(.5,undefined,'easy');assert.equal(g.text('cpu-level'),'Easy');
  g.pause();assert.equal(g.node('difficulty-picker').hidden,true);g.node('difficulty').value='hard';g.pause();assert.equal(g.text('cpu-level'),'Easy');
  g.click('restart');assert.equal(g.node('difficulty-picker').hidden,false);g.start();assert.equal(g.text('cpu-level'),'Hard');
  g.click('restart');g.node('difficulty').value='unknown';g.start();assert.equal(g.text('cpu-level'),'Normal');
});
test('F no longer triggers a dunk or shot',()=>{
  const g=game();g.you.y=260;g.cpu.x=850;g.press('KeyF');assert.equal(g.shot,null);assert.equal(g.charge,null);
});

test('CPU scores are reflected in both scoreboards',()=>{
  const g=game(.1);g.cpu.x=500;g.cpu.y=350;g.you.x=850;g.you.y=600;g.possession('cpu',false);g.shoot('cpu',.8);advance(g,.75);
  assert.equal(g.text('court-cpu-score'),'02');assert.equal(g.text('cpu-score'),'02');assert.equal(g.text('score-announcement'),'You 0, CPU 2');
});
test('difficulty scales CPU steal success',()=>{
  for(const [level,expected] of [['easy','you'],['normal','you'],['hard','cpu']]){
    const g=game(.4,undefined,level);g.you.x=500;g.you.y=400;g.cpu.x=540;g.cpu.y=400;
    g.attemptSteal(g.cpu,g.you,'cpu');assert.equal(g.owner,expected);
  }
});


test('3D selection shares scoring, win conditions, and preserves mode through pause',()=>{
  const g=game(.5,undefined,'normal','3d');
  assert.equal(g.node('game3dCanvas').hidden,false);
  openShot(g);assert.ok(g.shot.duration<.9);g.pause();const ball={...g.ball};advance(g,1);assert.deepEqual({...g.ball},ball);
  g.pause();advance(g,1.5);assert.equal(g.scores.you,3);assert.equal(g.owner,'you');
  g.scores={you:9,cpu:0};g.possession('you',false);g.you.y=320;g.cpu.x=850;g.shoot('you',.7);advance(g,1.5);assert.equal(g.state,'over');
});
test('3D shots rise, descend through the elevated rim, then score',()=>{
  const g=game(.5,undefined,'normal','3d');openShot(g);
  const rimTime=g.shot.rimTime;
  advance(g,.5);assert.ok(g.ball.z>110);
  g.update(rimTime-g.shot.t);assert.ok(Math.abs(g.ball.z-180)<.001);assert.ok(Math.abs(g.ball.y-163)<.001);
  assert.equal(g.scores.you,0);g.update(.09);assert.ok(g.ball.z<180);assert.equal(g.scores.you,0);
  advance(g,.12);assert.equal(g.scores.you,3);assert.equal(g.phase,'scored');
});
test('3D misses deflect off rim into gravity-driven bounces and defensive rebounds',()=>{
  const g=game(.99,undefined,'normal','3d');openShot(g,550,0);advance(g,g.shot.duration+.03);
  assert.equal(g.phase,'loose');assert.equal(g.scores.you,0);assert.ok(g.ball.z>40);
  let previous=g.ball.z,bounced=false;
  for(let i=0;i<120&&g.phase==='loose';i++) {g.you.x=128;g.you.y=650;g.cpu.x=850;g.cpu.y=650;g.update(1/60);if(g.ball.z>previous&&g.ball.vz>0)bounced=true;previous=g.ball.z;assert.ok(g.ball.z>=7.5);}
  assert.ok(bounced);
  for(let i=0;i<180&&g.phase==='loose';i++){g.cpu.x=g.ball.x;g.cpu.y=g.ball.y;g.update(1/60);}
  assert.equal(g.owner,'cpu');assert.equal(g.cleared,false);
});
test('3D dribble bounces above the floor, crosses hands, and gathers to shoot',()=>{
  const g=game(.5,undefined,'normal','3d');g.cpu.x=850;
  const heights=[];for(let i=0;i<30;i++){g.update(1/60);heights.push(g.ball.z);}
  assert.ok(Math.max(...heights)>40);assert.ok(Math.min(...heights)<12);
  g.crossover();g.update(1/60);assert.ok(g.ball.x>g.you.x);advance(g,.2);assert.ok(g.ball.x<g.you.x);
  g.beginCharge();advance(g,.09);assert.ok(g.ball.z>=100);
});
test('3D blocks live shots, animates dunks, and builds finite mesh geometry',()=>{
  const g=game(.5,undefined,'normal','3d');g.render();
  g.cpu.x=500;g.cpu.y=350;g.you.x=485;g.you.y=315;g.possession('cpu',false);g.shoot('cpu',.8);g.press('Space');advance(g,.25);
  assert.equal(g.phase,'loose');g.render();
  g.you.x=500;g.you.y=270;g.cpu.x=850;g.possession('you',false);g.dunk('you');advance(g,.3);g.render();assert.ok(g.ball.z>100);
  advance(g,.6);assert.equal(g.scores.you,2);g.render();
  g.click('restart');g.node('game-mode').value='2d';g.start();assert.equal(g.node('game3dCanvas').hidden,true);g.render();
});
test('3D CPU completes a game without stuck rebounds or invalid positions',()=>{
  const g=game(.5,undefined,'hard','3d');
  for(let i=0;i<60*300&&g.state!=='over';i++){g.update(1/60);assert.ok(Number.isFinite(g.ball.z));}
  assert.equal(g.state,'over');assert.ok(g.scores.cpu>=11);
});


test('3D shot begins rising on press, releases near the apex at .21 seconds, and lands smoothly',()=>{
  const g=game(.99,undefined,'normal','3d');g.cpu.x=850;g.you.y=550;
  g.press('Space');assert.ok(g.you.shotJump>0);assert.equal(g.charge,0);
  g.update(1/60);const earlyHeight=g.ball.z;assert.ok(g.motion.lift(g.you)>0);assert.equal(g.phase,'play');
  advance(g,.19);assert.ok(g.ball.z>earlyHeight+45);assert.equal(g.phase,'play');
  g.release('Space');assert.equal(g.shot.made,true);assert.equal(g.text('play-call').startsWith('GREEN'),true);
  const remaining=g.you.shotJump,releaseHeight=g.ball.z;
  g.update(1/60);assert.ok(g.you.shotJump<remaining,'release must not restart the jump');
  assert.ok(g.ball.z>releaseHeight,'the ball leaves the hand upward immediately');
  assert.ok(g.ball.z-releaseHeight<15,'no discontinuity when releasing');
  advance(g,.6);assert.equal(g.you.shotJump,0);g.render();
});
test('3D meter is faster with a smaller green window and auto-releases at .30 seconds',()=>{
  const g=game(.99,undefined,'normal','3d');g.cpu.x=850;
  const open=g.timingWindow();assert.ok(open.high-open.low<=.121);
  g.cpu.x=g.you.x;g.cpu.y=g.you.y-40;
  const contested=g.timingWindow();assert.ok(contested.high-contested.low<open.high-open.low);
  g.cpu.x=850;g.press('Space');advance(g,.32);assert.equal(g.charge,null);assert.equal(g.phase,'shot');assert.equal(g.shot.made,false);
});
test('3D spaced jumpers evade blocks; a late jump cannot swat a departed ball',()=>{
  const g=game(.5,undefined,'normal','3d');g.cpu.x=500;g.cpu.y=350;g.you.x=540;g.you.y=365;
  g.possession('cpu',false);g.shoot('cpu',.8);g.press('Space');advance(g,.42);assert.equal(g.phase,'shot');
  g.release('Space');g.you.jumpCooldown=0;g.you.x=g.ball.x;g.you.y=g.ball.y;g.press('Space');advance(g,.05);assert.equal(g.phase,'shot');
});


test('3D arms retain both bone lengths during far steals, dribbles, shots, and ankle breakers',()=>{
  const g=game(.5,undefined,'normal','3d');
  const state=()=>({owner:g.owner,shot:g.shot,phase:g.phase,charge:g.charge,time:0,ball:g.ball});
  const check=p=>{
    const pose=g.motion.pose(p,state(),p===g.you);
    for(const a of pose.arms) {
      const length=(x,y)=>Math.hypot(...x.map((v,i)=>v-y[i]));
      assert.ok(Math.abs(length(a.shoulder,a.elbow)-g.motion.upperArm)<1e-6);
      assert.ok(Math.abs(length(a.elbow,a.hand)-g.motion.forearm)<1e-6);
    }
  };
  g.you.reachTarget=[10000,-10000,-500];g.you.reachSide=1;
  for(const timer of [.28,.21,.14,.07,.001]){g.you.steal=timer;check(g.you);}
  for(const target of [[0,0,0],[1,0,0],[5000,5000,5000]]) {
    const a=g.motion.arm([0,0,0],target,[1,0,0]);
    assert.ok(Math.abs(Math.hypot(...a.elbow)-g.motion.upperArm)<1e-6);
  }
  for(let i=0;i<70;i++){g.update(1/60);check(g.you);check(g.cpu);}
  g.cpu.x=850;g.beginCharge();for(let i=0;i<13;i++){g.update(1/60);check(g.you);}
  g.release('Space');for(let i=0;i<20;i++){g.update(1/60);check(g.you);}
  for(const fall of [1.1,.9,.6,.3,.01]){g.cpu.fallen=fall;check(g.cpu);}
});
test('3D ball handles face the basket even while retreating; rendering does not change facing',()=>{
  const g=game(.5,undefined,'normal','3d');g.cpu.x=250;g.cpu.y=400;g.you.x=850;g.possession('cpu');
  advance(g,.25);const expected=Math.atan2(500-g.cpu.x,g.cpu.y-163);
  assert.ok(Math.abs(Math.atan2(Math.sin(g.cpu.yaw-expected),Math.cos(g.cpu.yaw-expected)))<.12);
  const yaw=g.cpu.yaw;g.render();assert.equal(g.cpu.yaw,yaw);
});
test('3D dribble hand does not chase the ball to the floor; crossover stays continuous',()=>{
  const g=game(.5,undefined,'normal','3d');g.cpu.x=850;
  let previous={...g.ball};
  for(let i=0;i<35;i++) {
    g.update(1/60);const pose=g.motion.pose(g.you,{owner:g.owner,phase:g.phase,charge:g.charge,time:i/60,ball:g.ball},true);
    assert.ok(pose.arms[1].hand[2]>40);
    assert.ok(Math.abs(g.ball.z-previous.z)<8);previous={...g.ball};
  }
  g.crossover();let maxStep=0;
  for(let i=0;i<20;i++){g.update(1/60);maxStep=Math.max(maxStep,Math.hypot(g.ball.x-previous.x,g.ball.y-previous.y,g.ball.z-previous.z));previous={...g.ball};}
  assert.ok(maxStep<18,'crossover and return to dribble must not teleport');
});
test('3D long jumpers visibly arc above the rim and descend to a proportionate basket',()=>{
  const g=game(.5,undefined,'normal','3d');g.cpu.x=850;g.beginCharge();advance(g,.216);g.release('Space');
  const start=g.ball.z,flight=g.shot.rimTime;
  g.update(flight*.5);const apex=g.ball.z;
  assert.ok(apex>g.motion.rimHeight+50);assert.ok(apex>start+60);
  g.update(flight*.5);assert.ok(Math.abs(g.ball.z-g.motion.rimHeight)<1e-6);
  assert.ok(g.motion.rimHeight>120*1.45);assert.ok(g.motion.rimRadius/g.motion.ballRadius<2.2);
});
test('3D ankle-break pose bends a knee and recovers instead of replacing the model',()=>{
  const g=game(.5,undefined,'normal','3d'),s={owner:g.owner,phase:g.phase,charge:null,time:0,ball:g.ball};
  const head=p=>g.motion.pose(p,s,false).point(0,0,112)[2];
  const standing=head(g.cpu);g.cpu.fallen=1.1;const first=head(g.cpu);g.cpu.fallen=.65;const down=head(g.cpu);g.cpu.fallen=.01;const recovered=head(g.cpu);
  assert.equal(first,standing);assert.ok(down>60&&down<standing-25);assert.ok(Math.abs(recovered-standing)<1);
});
test('3D defender reads stale positions and sometimes hesitates, with difficulty scaling errors',()=>{
  const g=game(.1,undefined,'easy','3d');g.you.x=650;g.cpu.x=400;g.update(1/60);
  const target=g.cpu.defenseTarget;assert.ok(g.cpu.hesitate>0);g.you.x=200;g.update(1/60);assert.equal(g.cpu.defenseTarget,target);
  const hard=game(.2,undefined,'hard','3d');hard.cpu.defenseTimer=0;hard.cpu.hesitate=0;hard.update(1/60);assert.equal(hard.cpu.hesitate,0);
});
test('3D steals cannot take the ball from outside actual hand reach',()=>{
  const g=game(.01,undefined,'normal','3d');g.you.x=150;g.cpu.x=800;g.possession('cpu',false);g.press('KeyE');
  assert.equal(g.you.pendingSteal,true);assert.equal(g.owner,'cpu');advance(g,.18);assert.equal(g.you.pendingSteal,false);assert.equal(g.owner,'cpu');
});


test('3D timed steal contacts the live ball during the reach and preserves clearing rules',()=>{
  const g=game(.1,undefined,'normal','3d');g.cpu.x=500;g.cpu.y=350;g.you.x=545;g.you.y=330;g.possession('cpu',false);
  g.cpu.dribblePhase=.5;g.update(.001);g.press('KeyE');assert.equal(g.owner,'cpu');advance(g,.16);
  assert.equal(g.owner,'you');assert.equal(g.cleared,false);
});
