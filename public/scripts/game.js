(() => {
  'use strict';
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const el = id => document.getElementById(id);
  const hoop = { x: 500, y: 163 };
  const court = { left: 110, right: 890, top: 145, bottom: 690 };
  const ARC = 330, RADIUS = 18, CHARGE_TIME = .64, SHOT_TARGET = .70, DRIBBLE_TIME = .18;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const keys = new Set();
  const player = (x, y, color, name) => ({ x, y, color, name, vx: 0, vy: 0, hand: 1, yaw: 0, dribblePhase: 0, gather: 0, defenseTimer: 0, hesitate: 0, cross: 0, dribble: 0, drive: 0, fallen: 0, jump: 0, shotJump: 0, jumpCooldown: 0, steal: 0, stun: 0, slide: false, step: 0, stepCooldown: 0, stepX: 0, stepY: 1 });
  const difficulties = {
    easy: { label: 'Easy', speed: .78, accuracy: .52, steal: .16, stealDelay: 2.5, reaction: .28, decision: 1.35, cross: .55 },
    normal: { label: 'Normal', speed: 1, accuracy: .70, steal: .32, stealDelay: 1.7, reaction: .14, decision: 1, cross: 1.1 },
    hard: { label: 'Hard', speed: 1.16, accuracy: .84, steal: .46, stealDelay: 1.15, reaction: .08, decision: .75, cross: 1.65 }
  };
  let difficulty = 'normal', mode = '2d', scene3d;
  const is3d = () => mode === '3d';
  const motion3d = window.Garden3D.motion;
  const chargeTime = () => is3d() ? motion3d.chargeTime : CHARGE_TIME;
  const opponent = () => difficulties[difficulty];
  let you, cpu, ball, owner, scores, state = 'intro', phase, cleared, clock, charge, shot, delay;
  let time = 0, last = 0, aiTime = 0, aiTarget, aiDecision = 0, aiSteal = 0, feedbackTime = 0, particles = [];
  let message = '', messageTime = 0, shotFeedback = 'Hold Space to charge';
  let green = { low: .565, high: .835 }, resumeState = 'live';
  let streaks = { you: 0, cpu: 0 }, cheer = { team: null, time: 0 };
  let soundOn = true, audioContext, applause;

  function initAudio() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!soundOn || !Audio) return;
    try {
      if (!audioContext) {
        audioContext = new Audio();
        applause = audioContext.createBuffer(1, Math.floor(audioContext.sampleRate * .6), audioContext.sampleRate);
        const samples = applause.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / samples.length * 4);
      }
      if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    } catch { audioContext = null; }
  }
  function crowdCheer(team) {
    cheer = { team, time: 2.4 };
    if (!soundOn || !audioContext || audioContext.state !== 'running') return;
    for (let i = 0; i < 8; i++) {
      const start = audioContext.currentTime + i * .12;
      const source = audioContext.createBufferSource(), gain = audioContext.createGain();
      source.buffer = applause; gain.gain.setValueAtTime(.055, start); gain.gain.exponentialRampToValueAtTime(.001, start + .55);
      source.connect(gain).connect(audioContext.destination); source.start(start); source.stop(start + .6);
    }
    const woo = audioContext.createOscillator(), gain = audioContext.createGain(), now = audioContext.currentTime;
    woo.frequency.setValueAtTime(team === 'you' ? 330 : 280, now); woo.frequency.linearRampToValueAtTime(490, now + .3); woo.frequency.linearRampToValueAtTime(310, now + .8);
    gain.gain.setValueAtTime(.001, now); gain.gain.linearRampToValueAtTime(.025, now + .15); gain.gain.exponentialRampToValueAtTime(.001, now + .9);
    woo.connect(gain).connect(audioContext.destination); woo.start(now); woo.stop(now + .9);
  }

  function say(text, duration = 2.5) { message = text; messageTime = duration; el('play-call').textContent = text; }
  function updateScore() {
    el('you-score').textContent = String(scores.you).padStart(2, '0');
    el('cpu-score').textContent = String(scores.cpu).padStart(2, '0');
    el('court-you-score').textContent = String(scores.you).padStart(2, '0');
    el('court-cpu-score').textContent = String(scores.cpu).padStart(2, '0');
    el('score-announcement').textContent = `You ${scores.you}, CPU ${scores.cpu}`;
  }
  function possession(who, needsClear = true) {
    owner = who; cleared = !needsClear || distance(who === 'you' ? you : cpu, hoop) > ARC + 12;
    clock = 24; charge = null; aiTime = 0; aiDecision = 0; aiTarget = null; phase = 'play';
    ball = { x: (who === 'you' ? you : cpu).x, y: (who === 'you' ? you : cpu).y, z: 0 };
    if (is3d()) {
      const p=who==='you'?you:cpu;p.dribblePhase=0;
      p.yaw=Math.atan2(hoop.x-p.x,p.y-hoop.y);
      const b=motion3d.dribbleBall(p);ball={x:b[0],y:b[1],z:b[2]};
    }
  }
  function checkBall(who) {
    you.x = 500; you.y = who === 'you' ? 550 : 432;
    cpu.x = 500; cpu.y = who === 'cpu' ? 550 : 432;
    [you, cpu].forEach(p => { p.gather = p.defenseTimer = p.hesitate = 0; p.defenseTarget = null; p.pendingSteal = false; p.vx = p.vy = p.jump = p.shotJump = p.stun = p.step = p.stepCooldown = p.cross = p.dribble = p.jumpCooldown = p.steal = p.fallen = p.drive = 0; p.slide = false; });
    possession(who, false); phase = 'check'; delay = 1.15;
    say(who === 'you' ? 'Your ball. Check up.' : 'CPU ball. Get a stop.');
  }
  function reset() {
    you = player(500, 550, '#83e7ad', 'YOU'); cpu = player(500, 432, '#e9c977', 'CPU');
    scores = { you: 0, cpu: 0 }; particles = []; shot = null; charge = null; keys.clear();
    streaks = { you: 0, cpu: 0 }; cheer = { team: null, time: 0 }; aiSteal = 0;
    updateScore(); checkBall('you'); shotFeedback = 'Hold Space to charge'; feedbackTime = 0;
  }
  function showOverlay(title, description, button, showControls = false) {
    el('overlay-title').textContent = title; el('overlay-description').textContent = description;
    el('difficulty-picker').hidden = state === 'paused';
    el('mode-picker').hidden = state === 'paused';
    el('play').textContent = button; el('intro-controls').hidden = !showControls; el('overlay').hidden = false;
  }
  function start() {
    initAudio();
    if (state !== 'paused') {
      const requestedMode = el('game-mode').value;
      if (requestedMode === '3d' && (!scene3d || scene3d.lost)) {
        try { scene3d = new window.Garden3D(el('game3dCanvas')); }
        catch { el('mode-note').textContent = '3D needs WebGL. Enable hardware acceleration or choose 2D.'; return; }
      }
      mode = requestedMode === '3d' ? '3d' : '2d';
      el('game3dCanvas').hidden = !is3d();
      if (canvas.parentElement) canvas.parentElement.classList.toggle('is-3d', is3d());
      const selected = el('difficulty').value;
      difficulty = Object.hasOwn(difficulties, selected) ? selected : 'normal';
      el('cpu-level').textContent = opponent().label;
      reset();
    }
    state = state === 'paused' ? resumeState : 'live';
    el('overlay').hidden = true; el('pause').textContent = 'Pause · Esc'; canvas.focus();
  }
  function pause() {
    if (state === 'intro' || state === 'over') return;
    if (state === 'paused') { start(); return; }
    resumeState = state; state = 'paused'; charge = null; keys.clear();
    el('pause').textContent = 'Resume · Esc';
    showOverlay('Take a breather.', 'Your game is paused. Pick up right where you left off.', 'Back to the court');
  }
  function contest(shooter, defender) {
    if (defender.fallen > 0) return 0;
    const d = distance(shooter, defender);
    return clamp((115 - d) / 100, 0, .85) + (defender.jump > 0 && d < 100 ? .25 : 0) + (defender.slide && d < 90 ? .12 : 0);
  }
  function timingWindow() {
    const pressure = contest(you, cpu);
    let width = clamp(.27 - pressure * .23 - Math.max(0, distance(you, hoop) - 380) / 7000, .06, .27);
    if (is3d()) width = clamp(.12 - pressure * .075, .045, .12);
    return { low: SHOT_TARGET - width / 2, high: SHOT_TARGET + width / 2 };
  }
  function driving(p) {
    if (p.drive > 0) return true;
    if (p !== you) return false;
    const dx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const dy = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    return dx * (hoop.x - p.x) + dy * (hoop.y - p.y) > 15;
  }
  function jump(p) {
    if (p.jumpCooldown > 0 || p.stun > 0) return;
    p.jump = .65; p.jumpCooldown = .9;
  }
  function beginCharge() {
    if (state !== 'live' || you.fallen > 0) return;
    // A defender can jump after the shot is released, including during a dunk.
    if ((phase === 'play' && owner === 'cpu') || (phase === 'shot' && shot.who === 'cpu')) { jump(you); return; }
    if (phase !== 'play') return;
    if (owner === 'you') {
      if (!cleared) { say('Clear beyond the arc first!'); return; }
      if (charge !== null || you.step > 0) return;
      if (distance(you, hoop) <= 155) { dunk('you'); return; }
      green = timingWindow(); charge = 0;
      if (is3d()) { you.gatherFrom=[ball.x,ball.y,ball.z]; you.shotJump = motion3d.jumpDuration; you.vx = you.vy = 0; }
      feedbackTime = 0; shotFeedback = 'Release in the green';
    }
  }
  function shoot(who, release) {
    if (state !== 'live' || phase !== 'play' || owner !== who || !cleared) return;
    const p = who === 'you' ? you : cpu, defender = who === 'you' ? cpu : you;
    if (p.fallen > 0) return;
    const range = distance(p, hoop), pressure = contest(p, defender);
    if (range <= 155 && (who === 'you' || driving(p))) { dunk(who); return; }
    if (is3d() && who==='cpu' && !p.gatherReady) {
      if (!p.gather) { p.gatherFrom=[ball.x,ball.y,ball.z]; p.gather=.21; p.shotJump=motion3d.jumpDuration; p.vx=p.vy=0; }
      return;
    }
    if (who === 'you') green = timingWindow();
    const perfect = who === 'you' && release >= green.low && release <= green.high;
    let quality = who === 'you' ? clamp(1 - Math.abs(release - SHOT_TARGET) * 3.6, 0, 1) : opponent().accuracy + Math.random() * .26;
    let chance = quality * (.87 - pressure * .55) - Math.max(0, range - 355) * .0015;
    if (range < 115) chance += .15;
    chance = clamp(chance, .02, .94);
    // Green releases score unless the defender physically blocks the live ball.
    const made = perfect ? range < 475 : Math.random() < chance;
    const value = range > ARC ? 3 : 2;
    shot = { who, kind: 'jumper', from: { x: p.x + p.hand * 13, y: p.y - 12 }, t: 0, duration: .48 + range / 2000, made, value, blocked: false };
    if (who === 'you') {
      shotFeedback = perfect ? 'GREEN RELEASE' : release < green.low ? (release < .25 ? 'VERY EARLY' : 'EARLY') : 'LATE';
      feedbackTime = 2.5;
      say(`${shotFeedback}${pressure > .45 ? ' · Contested' : ' · Open'} · ${value}-point attempt`, 2);
    } else say(`CPU pulls up for ${value}. Space to block!`, 2);
    if (is3d()) {
      if (!p.shotJump) p.shotJump = motion3d.jumpDuration;
      shot.rimTime = clamp(.36 + range / 1100,.48,.82); shot.duration = shot.rimTime + .14;
      const b=motion3d.gatherBall(p,who==='you'&&charge!==null?charge/chargeTime():.7);
      shot.launchHeight=b[2];shot.from={x:b[0],y:b[1]};
      p.gatherReady=false;
      if (who === 'you' && charge !== null && charge > 0) { shot.from={x:ball.x,y:ball.y}; shot.launchHeight=ball.z; }
      shot.releaseHand = [shot.from.x,shot.from.y,shot.launchHeight];
    } else p.jump = .6;
    phase = 'shot'; charge = null;
  }
  function stepBack() {
    if (state !== 'live' || phase !== 'play' || owner !== 'you' || you.stepCooldown > 0) return;
    const d = distance(you, hoop) || 1;
    you.stepX = (you.x - hoop.x) / d; you.stepY = (you.y - hoop.y) / d;
    if (you.fallen > 0) return;
    if (is3d()) you.crossHeight=ball.z;
    you.step = .24; you.stepCooldown = 1.05; you.dribble = DRIBBLE_TIME; you.hand *= -1; charge = null;
    say('Step-back! Find your shot.', 1.1);
  }
  function dunk(who) {
    if (state !== 'live' || phase !== 'play' || owner !== who) return;
    const p = who === 'you' ? you : cpu;
    if (!cleared) { if (who === 'you') say('Clear beyond the arc first!'); return; }
    if (distance(p, hoop) > 155) { if (who === 'you') say('Drive closer to the rim and shoot to dunk.'); return; }
    if (p.step > 0 || p.fallen > 0) return;
    charge = null; p.vx = p.vy = 0;
    shot = { who, kind: 'dunk', from: { x: p.x, y: p.y }, t: 0, duration: .78, made: true, value: 2, blocked: false };
    phase = 'shot'; shotFeedback = 'TO THE RIM'; feedbackTime = 2;
    say(who === 'you' ? 'Taking flight!' : 'CPU goes up! Space to block!', 1.3);
  }
  function looseBall(x, y, lastOwner, blocked = false) {
    const angle = .25 + Math.random() * (Math.PI - .5), radius = 85 + Math.random() * 125;
    ball = { x, y, z: is3d() ? ball.z : 12, vx: (Math.random() - .5) * 130, vy: 100 + Math.random() * 80, vz: blocked ? 30 : 85, targetX: clamp(x + Math.cos(angle) * radius, 135, 865), targetY: clamp(y + Math.sin(angle) * radius, 190, 665), age: 0, lastOwner };
    shot = null; phase = 'loose'; owner = null; charge = null;
    say(blocked ? 'BLOCKED! Chase the loose ball.' : 'Off the rim! Chase the rebound.');
  }
  function tryBlock() {
    if (!shot || shot.t < (is3d()?.015:.06)) return false;
    const defender = shot.who === 'you' ? cpu : you;
    const activeJump = defender.jump > .12 && defender.jump < .62;
    // Blocks require proximity and timing while the ball is within arm's reach.
    if (!activeJump) return false;
    if (is3d()) {
      const pose=motion3d.pose(defender,{you,cpu,ball,owner,shot,phase,charge,time},defender===you);
      const contact=pose.arms.some(a=>Math.hypot(a.hand[0]-ball.x,a.hand[1]-ball.y,a.hand[2]-ball.z)<motion3d.ballRadius+6);
      if (!contact) return false;
      if (shot.kind==='jumper' && shot.t > .18) return false;
    } else if (distance(defender,ball)>67 || ball.z>105) return false;
    if (shot.kind === 'dunk' && shot.t / shot.duration > .74) return false;
    if (shot.kind === 'jumper' && shot.t / shot.duration > .35) return false;
    const shooter = shot.who, x = ball.x, y = ball.y;
    streaks[shooter] = 0;
    shotFeedback = 'BLOCKED'; feedbackTime = 2.5;
    looseBall(x, y, shooter, true);
    return true;
  }
  function breakAnkles(defender) {
    defender.fallen = 1.1; defender.stun = 1.1; defender.steal = defender.jump = 0;
    defender.vx = defender.vy = 0; defender.slide = false; defender.pendingSteal=false;
    say(`${defender === cpu ? 'CPU' : 'Your'} ANKLES BROKEN!`, 1.5);
  }
  function crossBall(attacker, defender) {
    if (is3d()) attacker.crossHeight=ball.z;
    attacker.hand *= -1; attacker.dribble = DRIBBLE_TIME;
    if (distance(attacker, defender) < 100 && defender.steal > 0) breakAnkles(defender);
    else if (distance(attacker, defender) < 120) defender.stun = Math.max(defender.stun, .18);
  }
  function attemptSteal(defender, attacker, next) {
    if (defender.fallen > 0) return;
    defender.steal = .28;
    if (distance(defender, attacker) < 100 && attacker.dribble > 0) { breakAnkles(defender); return; }
    if (is3d()) {
      defender.reachTarget=[ball.x,ball.y,ball.z+motion3d.ballRadius];
      const left=motion3d.point(defender,-12,0,motion3d.shoulderHeight),right=motion3d.point(defender,12,0,motion3d.shoulderHeight);
      const d=p=>Math.hypot(p[0]-ball.x,p[1]-ball.y);
      defender.reachSide=d(left)<d(right)?-1:1;defender.pendingSteal=true;
      return;
    }
    const ballSide = { x: attacker.x + attacker.hand * 19, y: attacker.y };
    const chance = defender === cpu ? opponent().steal : defender.slide ? .9 : .82;
    if (distance(defender, ballSide) < (defender.slide ? 78 : 70) && Math.random() < chance) {
      possession(next); attacker.stun = .35;
      say(`${next === 'you' ? 'Stolen! Your ball.' : 'CPU steals it!'}${cleared ? '' : ' Clear beyond the arc.'}`);
    } else { defender.stun = .12; say('Missed the steal. Stay in front.', 1); }
  }
  function crossover() {
    if (state !== 'live' || phase !== 'play' || you.cross > 0 || you.fallen > 0) return;
    if (owner === 'you' && charge === null) {
      you.cross = .23; crossBall(you, cpu);
      if (cpu.fallen <= 0) say('Crossover! Go to work.', .7);
    } else if (owner === 'cpu') {
      you.cross = .42; attemptSteal(you, cpu, 'you');
    }
  }
  function press(code) {
    if (code === 'Escape') { pause(); return; }
    if (state !== 'live') return;
    if (keys.has(code)) return;
    keys.add(code);
    if (code === 'Space') beginCharge();
    if (code === 'KeyJ' || code === 'KeyE') crossover();
    if (code === 'KeyK') stepBack();
  }
  function release(code) {
    keys.delete(code);
    if (code === 'Space' && charge !== null) shoot('you', clamp(charge / chargeTime(), 0, 1));
  }
  document.addEventListener('keydown', e => {
    if (['KeyW','KeyA','KeyS','KeyD','KeyJ','KeyE','KeyK','ShiftLeft','ShiftRight','Space','Escape','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) {
      // Leave normal button activation intact while an overlay is open.
      if (state === 'intro' || state === 'over') return;
      e.preventDefault(); if (!e.repeat) press(e.code);
    }
  });
  document.addEventListener('keyup', e => release(e.code));
  window.addEventListener('blur', () => { keys.clear(); if (state === 'live') pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'live') pause(); });
  el('play').addEventListener('click', start);
  el('crowd-sound').addEventListener('click', () => {
    soundOn = !soundOn; el('crowd-sound').textContent = `Crowd: ${soundOn ? 'on' : 'off'}`;
    el('crowd-sound').setAttribute('aria-pressed', String(soundOn));
    if (soundOn) initAudio();
    else if (audioContext && audioContext.state === 'running') audioContext.suspend().catch(() => {});
  });
  el('pause').addEventListener('click', pause);
  el('restart').addEventListener('click', () => {
    state = 'intro'; reset();
    el('pause').textContent = 'Pause · Esc';
    showOverlay('Own the night.', 'Choose your opponent. First to 11 wins. Twos and threes. Make it, take it.', 'Let’s play', true);
  });
  document.querySelectorAll('[data-key]').forEach(button => {
    button.addEventListener('pointerdown', e => { e.preventDefault(); button.setPointerCapture(e.pointerId); press(button.dataset.key); });
    button.addEventListener('pointerup', () => release(button.dataset.key));
    button.addEventListener('pointercancel', () => { keys.delete(button.dataset.key); charge = null; });
  });
  function move(p, dx, dy, speed, dt) {
    if (p === cpu) speed *= opponent().speed;
    if (p.fallen > 0) speed = 0;
    const length = Math.hypot(dx, dy);
    const oldVx=p.vx,oldVy=p.vy;
    p.vx = length > .01 ? dx / Math.max(1, length) * speed : 0;
    p.vy = length > .01 ? dy / Math.max(1, length) * speed : 0;
    if (is3d() && p===cpu && owner==='you' && phase==='play' && p.fallen<=0) {
      const dx=p.vx-oldVx,dy=p.vy-oldVy,d=Math.hypot(dx,dy),blend=Math.min(1,650*dt/Math.max(1,d));
      p.vx=oldVx+dx*blend;p.vy=oldVy+dy*blend;
    }
    p.x = clamp(p.x + p.vx * dt, court.left + RADIUS, court.right - RADIUS);
    p.y = clamp(p.y + p.vy * dt, court.top + 37, court.bottom - RADIUS);
    if (phase === 'play' && ((owner === 'you' && p === you) || (owner === 'cpu' && p === cpu))) {
      const towardRim = (p.vx * (hoop.x - p.x) + p.vy * (hoop.y - p.y)) / Math.max(1, distance(p, hoop));
      if (towardRim > 60) p.drive = .18;
    }
  }
  function cpuBrain(dt) {
    if (cpu.fallen > 0) { move(cpu, 0, 0, 0, dt); return; }
    if (phase === 'loose') { move(cpu, ball.x - cpu.x, ball.y - cpu.y, 183, dt); return; }
    if (is3d() && cpu.gather>0) { move(cpu,0,0,0,dt); return; }
    if (owner === 'you') {
      const d = Math.max(1,distance(you, hoop));
      const gap = d > ARC ? 76 : 65;
      let target = { x: you.x + (hoop.x - you.x) / d * gap, y: you.y + (hoop.y - you.y) / d * gap };
      if (is3d()) {
        cpu.defenseTimer-=dt;cpu.hesitate=Math.max(0,cpu.hesitate-dt);
        if(cpu.defenseTimer<=0||!cpu.defenseTarget) {
          cpu.defenseTimer=opponent().reaction+.10+Math.random()*.10;
          const mistake=Math.random()<(difficulty==='hard'?.12:difficulty==='easy'?.36:.24);
          const error=(Math.random()-.5)*(mistake?140:32);
          cpu.defenseTarget={x:clamp(target.x+error,128,872),y:clamp(target.y+(Math.random()-.5)*24,182,672)};
          if(mistake) cpu.hesitate=.18+Math.random()*.23;
        }
        target=cpu.defenseTarget;
      }
      const speed=cpu.stun>0?40:is3d()?Math.min(176,distance(cpu,target)*6)*(cpu.hesitate>0?.38:1):176;
      move(cpu, target.x - cpu.x, target.y - cpu.y, speed, dt);
      aiSteal -= dt;
      if (aiSteal <= 0 && distance(you, cpu) < 65 && charge === null) {
        aiSteal = opponent().stealDelay; attemptSteal(cpu, you, 'cpu');
      }
      // Only a smothering defender anticipates the gather; others react after release.
      if (charge !== null && charge > chargeTime() * SHOT_TARGET + opponent().reaction - .06 && distance(you, cpu) < 48) jump(cpu);
      return;
    }
    if (owner !== 'cpu') return;
    aiTime += dt; aiDecision -= dt;
    if (!cleared) {
      // Retreat radially, including along either sideline, until the ball is cleared.
      const d = distance(cpu, hoop) || 1;
      move(cpu, (cpu.x - hoop.x) / d, Math.max(.5, (cpu.y - hoop.y) / d), 184, dt);
      return;
    }
    if (aiDecision <= 0 || !aiTarget) {
      aiDecision = (1.2 + Math.random()) * opponent().decision;
      const angle = .35 + Math.random() * (Math.PI - .7);
      const radius = Math.random() < .38 ? 350 : 100 + Math.random() * 170;
      aiTarget = { x: clamp(hoop.x + Math.cos(angle) * radius, 150, 850), y: hoop.y + Math.sin(angle) * radius };
    }
    if (distance(cpu, you) < 85 && cpu.cross <= 0 && Math.random() < dt * opponent().cross) {
      cpu.cross = .35; crossBall(cpu, you); aiTarget.x = clamp(cpu.x + (you.x > cpu.x ? -140 : 140), 150, 850);
    }
    move(cpu, aiTarget.x - cpu.x, aiTarget.y - cpu.y, 165, dt);
    const open = distance(cpu, you) > 105;
    if (aiTime > 1.3 * opponent().decision && distance(cpu, hoop) < 115) { dunk('cpu'); return; }
    if ((aiTime > 2.2 * opponent().decision && open && distance(cpu, hoop) < 395) || aiTime > 6.5 * opponent().decision || clock < 1.5) shoot('cpu', .8);
  }
  function finishShot() {
    const s = shot; shot = null;
    if (s.made) {
      streaks[s.who]++; crowdCheer(s.who);
      scores[s.who] += s.value; updateScore();
      for (let i = 0; i < 24; i++) particles.push({ x: hoop.x, y: hoop.y, vx: (Math.random() - .5) * 210, vy: (Math.random() - .6) * 200, life: 1, color: s.who === 'you' ? '#83e7ad' : '#e9c977' });
      if (scores[s.who] >= 11) {
        state = 'over'; keys.clear();
        say(s.who === 'you' ? 'The Garden is yours.' : 'Run it back.');
        showOverlay(s.who === 'you' ? 'You own the night.' : 'One more run?', `${s.who === 'you' ? 'You win' : 'CPU wins'}, ${scores.you}–${scores.cpu}. First to 11.`, 'Run it back');
      } else {
        owner = s.who; phase = 'scored'; delay = 1.6;
        say(`${streaks[s.who] >= 3 ? 'ON FIRE! ' : ''}${s.kind === 'dunk' ? 'SLAM DUNK! ' : ''}${s.who === 'you' ? 'You' : 'CPU'} +${s.value}! Make it, take it.`, 2);
      }
      ball = { x: hoop.x, y: hoop.y, z: is3d() ? ball.z : 0, vx: 0, vy: 0, vz: is3d() ? -170-motion3d.gravity*.14 : 0 };
    } else {
      streaks[s.who] = 0;
      looseBall(is3d() ? ball.x : hoop.x, is3d() ? ball.y : hoop.y, s.who);
      if (is3d()) { ball.vx = 100; ball.vy = 75; ball.vz = 75 - motion3d.gravity * (s.duration - s.rimTime); }
    }
  }
  function facing3D(dt) {
    for(const p of [you,cpu]) {
      const attacking=owner===(p===you?'you':'cpu');
      const target=phase==='loose'?ball:attacking?hoop:p===cpu?you:cpu;
      const yaw=Math.atan2(target.x-p.x,p.y-target.y);
      const angle=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw));
      p.yaw+=angle*Math.min(1,dt*14);
    }
  }
  function resolveSteal3D(p) {
    p.pendingSteal=false;
    const next=p===you?'you':'cpu',other=p===you?'cpu':'you';
    if(p.fallen>0||owner!==other||phase!=='play') return;
    const pose=motion3d.pose(p,{you,cpu,ball,owner,shot,phase,charge,time},p===you);
    const hand=pose.arms[p.reachSide===-1?0:1].hand;
    const d=Math.hypot(hand[0]-ball.x,hand[1]-ball.y,hand[2]-ball.z);
    const chance=p===cpu?opponent().steal:p.slide?.9:.82;
    if(d<motion3d.ballRadius+7&&Math.random()<chance) {
      possession(next);const attacker=p===you?cpu:you;attacker.stun=.35;attacker.gather=0;
      say(`${next==='you'?'Stolen! Your ball.':'CPU steals it!'}${cleared?'':' Clear beyond the arc.'}`);
    } else say('Missed the steal. Stay in front.',1);
  }
  function update(dt) {
    if (state !== 'paused') time += dt;
    if (state !== 'paused') cheer.time = Math.max(0, cheer.time - dt);
    particles = particles.filter(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; p.life -= dt; return p.life > 0; });
    if (state !== 'live') return;
    for (const p of [you, cpu]) {
      for (const timer of ['cross', 'dribble', 'drive', 'fallen', 'jump', 'shotJump', 'jumpCooldown', 'stun', 'steal', 'step', 'stepCooldown']) p[timer] = Math.max(0, p[timer] - dt);
    }
    if(is3d()) {
      facing3D(dt);
      for(const p of [you,cpu]) {
        if(phase==='play'&&owner===(p===you?'you':'cpu')) p.dribblePhase=((p.dribblePhase||0)+dt*2.1)%1;
        if(p.pendingSteal&&p.steal<=.14) resolveSteal3D(p);
        if(p.gather>0) {
          p.gather=Math.max(0,p.gather-dt);
          if(p.gather===0&&owner==='cpu'&&p===cpu&&phase==='play') {p.gatherReady=true;shoot('cpu',.8);}
        }
      }
    }
    you.slide = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && (owner === 'cpu' || (phase === 'loose' && ball.lastOwner === 'cpu')) && you.jump <= 0 && you.fallen <= 0;
    messageTime -= dt; feedbackTime -= dt;
    if (messageTime <= 0) {
      const hint = phase === 'loose' ? 'Loose ball — get the rebound.' : !cleared ? 'Take it beyond the arc to clear.' : owner === 'you' ? 'J crossover · K step-back · Space shoot / dunk' : 'Shift + WASD slide · J / E steal · Space block';
      if (el('play-call').textContent !== hint) el('play-call').textContent = hint;
    }
    if (feedbackTime <= 0 && charge === null) shotFeedback = owner === 'you' ? 'Hold Space to charge' : 'Get a stop';
    if (phase === 'check' || phase === 'scored') {
      if (is3d() && phase === 'scored') { ball.vz -= motion3d.gravity * dt; ball.z += ball.vz * dt; if (ball.z < motion3d.ballRadius) { ball.z = motion3d.ballRadius; ball.vz = Math.abs(ball.vz) * .55; } }
      delay -= dt;
      if (delay <= 0) { if (phase === 'scored') checkBall(owner); else phase = 'play'; }
      return;
    }
    const dx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const dy = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    const dunking = phase === 'shot' && shot.kind === 'dunk' && shot.who === 'you';
    if (you.step > 0 && owner === 'you' && phase === 'play') move(you, you.stepX, you.stepY, 430, dt);
    else if (is3d() && you.shotJump > 0) move(you, 0, 0, 0, dt);
    else if (!dunking) move(you, dx, dy, you.stun > 0 ? 85 : charge !== null ? 110 : you.slide ? 290 : you.cross > .07 && owner === 'you' ? 275 : 218, dt);
    if (phase !== 'shot') cpuBrain(dt);
    else if (shot.who === 'you') {
      const target = shot.kind === 'dunk' ? hoop : shot.from;
      move(cpu, target.x - cpu.x, target.y - cpu.y, cpu.stun > 0 ? 30 : 150, dt);
      if (shot.t > opponent().reaction && shot.t < opponent().reaction + .16 && distance(cpu, ball) < 65) jump(cpu);
    } else move(cpu, 0, 0, 0, dt);
    // Solid bodies: pushing into a defender won't let the ball handler walk through them.
    const d = distance(you, cpu);
    if (d < RADIUS * 2 && d > .01 && !(phase === 'shot' && shot.kind === 'dunk')) {
      const nx = (you.x - cpu.x) / d, ny = (you.y - cpu.y) / d, push = (RADIUS * 2 - d) / 2;
      you.x = clamp(you.x + nx * push, court.left + RADIUS, court.right - RADIUS); you.y = clamp(you.y + ny * push, court.top + 37, court.bottom - RADIUS);
      cpu.x = clamp(cpu.x - nx * push, court.left + RADIUS, court.right - RADIUS); cpu.y = clamp(cpu.y - ny * push, court.top + 37, court.bottom - RADIUS);
    }
    if (phase === 'play') {
      const p = owner === 'you' ? you : cpu;
      if (!cleared && distance(p, hoop) > ARC + 12) { cleared = true; aiTime = 0; say('Ball cleared. Play on.', 1.2); }
      clock -= dt;
      if (clock <= 0) { const next = owner === 'you' ? 'cpu' : 'you'; checkBall(next); say(`Shot clock violation. ${next === 'you' ? 'Your' : 'CPU'} ball.`); return; }
      if (charge !== null) { green = timingWindow(); charge += dt; if (charge >= chargeTime()) shoot('you', 1); }
      const handBlend = p.dribble > 0 ? p.hand * (1 - 2 * p.dribble / DRIBBLE_TIME) : p.hand;
      ball.x = p.x + handBlend * (23 + Math.sin(time * 14) * 3); ball.y = p.y + 7;
      ball.z = p.dribble > 0 ? 3 + Math.abs(handBlend) * 14 : 7 + Math.abs(Math.sin(time * 10)) * 19;
      if (is3d()) {
        if(p.dribble>0) p.dribblePhase=0;
        const gathering=charge!==null||p.gather>0;
        const fill=charge!==null?charge/chargeTime():(.21-p.gather)/chargeTime();
        const b=gathering?motion3d.gatherBall(p,fill):motion3d.dribbleBall(p);
        ball.x=b[0];ball.y=b[1];ball.z=b[2];
      }
    } else if (phase === 'shot') {
      shot.t += dt; const t = clamp(shot.t / shot.duration, 0, 1);
      if (shot.kind === 'dunk') {
        const p = shot.who === 'you' ? you : cpu, approach = Math.min(1, t / .6);
        p.x = shot.from.x + (hoop.x - shot.from.x) * approach;
        p.y = shot.from.y + (hoop.y + (is3d()?28:52) - shot.from.y) * approach;
        const slam = clamp((t - .58) / .24, 0, 1);
        ball.x = p.x + p.hand * 15 * (1 - slam);
        ball.y = p.y + (hoop.y - p.y) * slam;
        ball.z = (dunkLift(t) + 40) * (1 - slam);
      } else {
        ball.x = shot.from.x + (hoop.x - shot.from.x) * t; ball.y = shot.from.y + (hoop.y - shot.from.y) * t; ball.z = 32 * (1 - t) + Math.sin(t * Math.PI) * 135;
      }
      if (is3d()) updateShot3D();
      if (tryBlock()) return;
      if (t >= 1) finishShot();
    } else if (phase === 'loose') {
      if (is3d()) { updateLoose3D(dt); return; }
      ball.age += dt; const blend = 1 - Math.exp(-dt * 3.8);
      ball.x += (ball.targetX - ball.x) * blend; ball.y += (ball.targetY - ball.y) * blend;
      ball.z = Math.abs(Math.sin(ball.age * 9)) * Math.max(0, 45 - ball.age * 19);
      if (ball.age > .55 && ball.z < 29) {
        const yd = distance(you, ball), cd = distance(cpu, ball);
        if (Math.min(yd, cd) < 38) {
          const next = yd <= cd ? 'you' : 'cpu', previous = ball.lastOwner;
          possession(next, next !== previous);
          say(`${next === 'you' ? 'You grab' : 'CPU grabs'} the rebound.${cleared ? ' Play on!' : ' Clear beyond the arc.'}`);
        }
      }
    }
  }

  // 3D keeps the shared rules, with height measured above the court (rim = 180).
  function updateShot3D() {
    const s = shot, p = s.who === 'you' ? you : cpu;
    const t = clamp(s.t / s.duration, 0, 1);
    if (s.kind === 'dunk') {
      const slam = clamp((t - .60) / .25, 0, 1);
      ball.x = p.x + p.hand * 13 * (1 - slam);
      ball.y = p.y + (hoop.y - p.y) * slam;
      ball.z = (132 + motion3d.dunkLift(t)) * (1 - slam) + motion3d.rimHeight * slam;
      if (t > .85) ball.z = motion3d.rimHeight - (t - .85) / .15 * 28;
      return;
    }
    const flight = s.rimTime;
    const u = clamp(s.t / flight, 0, 1);
    const targetX = hoop.x + (s.made ? 0 : motion3d.rimRadius);
    ball.x = s.from.x + (targetX - s.from.x) * u;
    ball.y = s.from.y + (hoop.y - s.from.y) * u;
    // Constant gravity parabola reaches the rim on its descending leg.
    ball.z = s.launchHeight * (1-u) + motion3d.rimHeight*u + .5*motion3d.gravity*flight*flight*u*(1-u);
    if (s.t > s.rimTime) {
      const after = s.t - s.rimTime;
      if (s.made) ball.z = motion3d.rimHeight - 170 * after - .5*motion3d.gravity*after*after;
      else { ball.x = targetX + 100 * after; ball.y = hoop.y + 75 * after; ball.z = motion3d.rimHeight + 75 * after - .5*motion3d.gravity*after*after; }
    }
  }
  function updateLoose3D(dt) {
    ball.age += dt; ball.vz -= motion3d.gravity * dt;
    ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.z += ball.vz * dt;
    if (ball.z < motion3d.ballRadius) { ball.z = motion3d.ballRadius; ball.vz = Math.abs(ball.vz) > 30 ? Math.abs(ball.vz) * .62 : 0; ball.vx *= .76; ball.vy *= .76; }
    if (ball.x < 128 || ball.x > 872) { ball.x = clamp(ball.x,128,872); ball.vx *= -.7; }
    if (ball.y < 182 || ball.y > 672) { ball.y = clamp(ball.y,182,672); ball.vy *= -.7; }
    if (ball.age > .55 && ball.z < 40) {
      const yd = distance(you,ball), cd = distance(cpu,ball);
      if (Math.min(yd,cd) < 38) {
        const next = yd <= cd ? 'you' : 'cpu', previous = ball.lastOwner;
        possession(next,next !== previous);
        say(`${next === 'you' ? 'You grab' : 'CPU grabs'} the rebound.${cleared ? ' Play on!' : ' Clear beyond the arc.'}`);
      }
    }
  }

  // The court and players are drawn locally; there are no game engine or asset dependencies.
  function dunkLift(t) { return Math.sin(Math.min(1, t / .92) * Math.PI) * 72; }
  function line(x1, y1, x2, y2, color, width = 2) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  function circle(x, y, r, color, stroke) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (color) { ctx.fillStyle = color; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  }
  function text(str, x, y, size, color, font = 'Arial') {
    ctx.textAlign = 'center'; ctx.fillStyle = color; ctx.font = `${size}px ${font}`; ctx.fillText(str, x, y);
  }
  function drawFan(x, y, team, index) {
    const cheering = cheer.time > 0 && cheer.team === team;
    const bounce = cheering ? Math.abs(Math.sin(time * 12 + index * .8)) * 5 : 0;
    const shirt = team === 'you' ? ['#4b9771', '#83bd96', '#e9efd0'][index % 3] : ['#aa8c52', '#e9c977', '#c7bc99'][index % 3];
    const skin = ['#bb835f', '#ddb38a', '#79513e'][index % 3];
    ctx.fillStyle = '#20382c'; ctx.fillRect(x - 7, y + 1, 14, 8);
    const top = y - bounce;
    line(x - 3, top, x - 8, top + (cheering ? -10 : 6), skin, 2.5);
    line(x + 3, top, x + 8, top + (cheering ? -10 : 6), skin, 2.5);
    ctx.fillStyle = shirt; ctx.fillRect(x - 4, top - 3, 8, 10);
    circle(x, top - 7, 3.8, skin);
  }
  function drawCrowd() {
    for (let row = 0; row < 3; row++) for (let col = 0; col < 32; col++) {
      drawFan(35 + col * 30, 67 + row * 19, col < 16 ? 'you' : 'cpu', row * 32 + col);
    }
    for (let row = 0; row < 16; row++) for (let col = 0; col < 3; col++) {
      drawFan(35 + col * 19, 185 + row * 31, 'you', row * 3 + col);
      drawFan(965 - col * 19, 185 + row * 31, 'cpu', row * 3 + col);
    }
    text(cheer.time > 0 && cheer.team === 'you' ? 'LET’S GO, GARDEN!' : 'GARDEN FAITHFUL', 250, 43, 10, '#83e7ad');
    text(cheer.time > 0 && cheer.team === 'cpu' ? 'LET’S GO, CPU!' : 'VISITING SUPPORTERS', 750, 43, 10, '#e9c977');
  }
  function drawCourt() {
    ctx.fillStyle = '#091f19'; ctx.fillRect(0, 0, 1000, 760);
    const glow = ctx.createRadialGradient(500, 300, 50, 500, 350, 600); glow.addColorStop(0, '#294d32'); glow.addColorStop(1, '#071912'); ctx.fillStyle = glow; ctx.fillRect(0, 0, 1000, 760);
    drawCrowd();
    ctx.save(); ctx.shadowColor = '#0009'; ctx.shadowBlur = 35; ctx.fillStyle = '#123c2c'; ctx.fillRect(88, 121, 824, 591); ctx.restore();
    ctx.fillStyle = '#ad8855'; ctx.fillRect(110, 145, 780, 545);
    for (let row = 0; row < 11; row++) for (let col = 0; col < 16; col++) {
      const x = 110 + col * 49, y = 145 + row * 50;
      ctx.fillStyle = ['#b48e5c','#b99461','#b08b59','#bd9865'][(row * 7 + col * 3) % 4]; ctx.fillRect(x, y, Math.min(48, 890 - x), Math.min(49, 690 - y));
      ctx.strokeStyle = '#73583024'; ctx.lineWidth = .7;
      for (let k = 1; k < 4; k++) { ctx.beginPath(); if ((row + col) % 2) {ctx.moveTo(x + k * 12, y);ctx.lineTo(x + k * 12, Math.min(y + 49, 690));} else {ctx.moveTo(x, y + k * 12);ctx.lineTo(Math.min(x + 48, 890), y + k * 12);} ctx.stroke(); }
    }
    ctx.fillStyle = '#174b38'; ctx.fillRect(391,145,218,225);
    const paint = '#f4eed3b0'; ctx.strokeStyle = paint; ctx.lineWidth = 2; ctx.strokeRect(110,145,780,545); ctx.strokeRect(391,145,218,225);
    ctx.beginPath(); ctx.arc(500,370,78,0,Math.PI); ctx.stroke();
    ctx.save(); ctx.setLineDash([6,7]); ctx.beginPath(); ctx.arc(500,370,78,Math.PI,Math.PI * 2); ctx.stroke(); ctx.restore();
    ctx.beginPath();ctx.arc(hoop.x,hoop.y,ARC,0,Math.PI);ctx.stroke();
    line(170,145,170,163,paint);line(830,145,830,163,paint);
    if (!cleared && phase === 'play') {
      ctx.save();
      ctx.strokeStyle = '#a1ffba'; ctx.lineWidth = 5;
      ctx.globalAlpha = .52 + Math.sin(time * Math.PI * 3) * .23;
      ctx.shadowBlur = 15; ctx.shadowColor = '#83ffb0';
      ctx.beginPath(); ctx.arc(hoop.x, hoop.y, ARC, 0, Math.PI); ctx.stroke();
      line(170,145,170,163,'#a1ffba',5);line(830,145,830,163,'#a1ffba',5);
      text('CLEAR BEYOND THE FLASHING LINE',500,527,13,'#173b29');
      ctx.restore();
    }
    ctx.beginPath();ctx.arc(500,163,49,0,Math.PI);ctx.stroke();
    ctx.beginPath();ctx.arc(500,690,72,Math.PI,Math.PI * 2);ctx.stroke();
    ctx.save();ctx.globalAlpha=.22;text('G A R D E N',500,585,36,'#173b29','Georgia');text('A F T E R   H O U R S',500,608,11,'#173b29');ctx.restore();
    text('B O S T O N   ·   H O M E   C O U R T',500,735,11,'#95b195');
    ctx.save(); ctx.translate(98,425); ctx.rotate(-Math.PI/2);text('MAKE IT. TAKE IT.',0,0,9,'#789b80');ctx.restore();
    ctx.save(); ctx.translate(902,425); ctx.rotate(Math.PI/2);text('FIRST TO ELEVEN',0,0,9,'#789b80');ctx.restore();
  }
  function drawHoop() {
    ctx.save();
    if (shot && shot.kind === 'dunk' && shot.t / shot.duration > .74) ctx.translate(0, Math.sin(shot.t * 65) * 3);
    line(500,115,500,135,'#8fa69b',7); line(452,139,548,139,'#f6f2db',7);
    ctx.strokeStyle='#bacbc1';ctx.lineWidth=1.2;ctx.strokeRect(477,137,46,13);
    for(let i=0;i<5;i++)line(485+i*7,164,490+i*5,185,'#f6f1da85',1);
    line(488,176,512,176,'#f6f1da85',1);line(490,184,510,184,'#f6f1da85',1);
    ctx.save();ctx.scale(1,.55);circle(500,163/.55,17,null,'#f18a4c');ctx.restore();
    ctx.restore();
  }
  function drawPlayer(p) {
    if (p.fallen > 0) {
      ctx.save();ctx.translate(p.x,p.y+5);ctx.rotate(-.8 * Math.min(1, p.fallen * 5));
      line(-16,8,12,8,'#1a2921',9);line(8,8,29,3,p.color,19);circle(38,-1,10,'#c99b72');
      line(21,1,25,-17,'#bc8e69',6);ctx.restore();
      text('ANKLES!',p.x,p.y-30,11,'#e9c977');
      text('✦',p.x-22,p.y-12,16,'#e9c977');text('✦',p.x+23,p.y-22,12,'#e9c977');
      return;
    }
    const dunking = shot && shot.kind === 'dunk' && (shot.who === 'you' ? you : cpu) === p;
    const lift = dunking ? dunkLift(shot.t / shot.duration) : p.jump > 0 ? Math.sin((p.jump / .65) * Math.PI) * 38 : p.step > 0 ? Math.sin(p.step / .24 * Math.PI) * 9 : 0;
    const crouch = p.slide ? 8 : p.dribble > 0 ? 4 : 0;
    const y = p.y - Math.max(0,lift) + crouch, stride = Math.sin(time * 15) * (Math.hypot(p.vx,p.vy)>5 ? 7 : 0), stance = p.slide ? 8 : 0;
    ctx.save();ctx.translate(p.x,p.y + 8);ctx.scale(1,.4);circle(0,0,23,'#071c1760');ctx.restore();
    circle(p.x,p.y+6,25,null,p === you ? '#95f5b655' : '#e9c97733');
    // Shoes, shoulders, jersey, and head remain readable at every court position.
    line(p.x-7,y+5,p.x-9+stride-stance,y+20-crouch,'#1a2921',8);line(p.x+7,y+5,p.x+9-stride+stance,y+20-crouch,'#1a2921',8);
    line(p.x-12+stride-stance,y+21-crouch,p.x-5+stride-stance,y+21-crouch,'#f4edd7',5);line(p.x+6-stride+stance,y+21-crouch,p.x+13-stride+stance,y+21-crouch,'#f4edd7',5);
    const armUp = p.jump > 0 ? 31 : 0, reaching = p.steal > 0 ? 14 : 0;
    if (dunking) {
      line(p.x-13,y-12,ball.x-4,ball.y-ball.z+3,'#bc8e69',7);
      line(p.x+13,y-12,ball.x+4,ball.y-ball.z+3,'#bc8e69',7);
    } else {
      const spread = p.slide ? 15 : 0;
      line(p.x-13,y-12,p.x-25-reaching-spread,y+1-armUp-crouch,'#bc8e69',7);line(p.x+13,y-12,p.x+25+reaching+spread,y+1-armUp-crouch,'#bc8e69',7);
    }
    ctx.fillStyle=p.color;ctx.beginPath();ctx.roundRect(p.x-14,y-21,28,32,7);ctx.fill();
    text(p === you ? '0' : '11',p.x,y+1,13,'#143225');
    circle(p.x,y-27,10,'#c99b72');ctx.beginPath();ctx.arc(p.x,y-30,10,Math.PI,Math.PI*2);ctx.fillStyle='#253126';ctx.fill();
    text(p.name,p.x,p.y+43,10,p.color);
    if (p.slide) text('SLIDE',p.x,p.y+57,9,'#83e7ad');
    if (p.step > 0) text('STEP-BACK',p.x,p.y+57,9,p.color);
    if (dunking) text('TO THE RIM',p.x,p.y+57,10,p.color);
    if (p.stun > .35) { text('✦',p.x-23,y-37,16,'#e9c977'); text('✦',p.x+20,y-42,12,'#e9c977'); }
    if (p === you && charge !== null) {
      const fill = clamp(charge / chargeTime(),0,1);
      ctx.fillStyle='#0a201c';ctx.fillRect(p.x+34,y-65,10,78);
      ctx.fillStyle='#75ef9e';ctx.fillRect(p.x+35,y+12-green.high*76,8,(green.high-green.low)*76);
      ctx.fillStyle='#e9c977';ctx.fillRect(p.x+36,y+12-fill*76,6,3);
    }
  }
  function drawBall() {
    if (!ball) return;
    if (phase === 'play' && owner) {
      const p = owner === 'you' ? you : cpu;
      if (p.dribble > 0) {
        ctx.save(); ctx.globalAlpha = .25;
        for (let i = 1; i < 4; i++) circle(ball.x - p.hand * i * 9, ball.y - ball.z + i, 8 - i, '#e9c977');
        ctx.restore();
      }
    }
    ctx.save();ctx.translate(ball.x,ball.y+5);ctx.scale(1,.4);circle(0,0,8,'#16201650');ctx.restore();
    const y=ball.y-ball.z;
    const ballTeam = shot ? shot.who : owner || ball.lastOwner;
    if (ballTeam && streaks[ballTeam] >= 3) {
      ctx.save(); ctx.shadowColor = '#ff8b28'; ctx.shadowBlur = 19;
      for (let i = 0; i < 5; i++) {
        const x = ball.x - 11 + i * 5.5, height = 22 + Math.sin(time * 23 + i * 2) * 9;
        ctx.fillStyle = i % 2 ? '#ffe17c' : '#ff852a';
        ctx.beginPath(); ctx.moveTo(x-5,y+3); ctx.quadraticCurveTo(x-10,y-8,x+Math.sin(time*17+i)*6,y-height);
        ctx.quadraticCurveTo(x+3,y-9,x+5,y+4);ctx.closePath();ctx.fill();
      }
      ctx.restore();
    }
    circle(ball.x,y,8,'#dc7f3f','#683c26');
    line(ball.x-7,y,ball.x+7,y,'#783f25',1);line(ball.x,y-7,ball.x,y+7,'#783f25',1);
    ctx.beginPath();ctx.ellipse(ball.x,y,3.7,7,0,0,Math.PI*2);ctx.strokeStyle='#783f25';ctx.lineWidth=1;ctx.stroke();
  }
  function render() {
    if (is3d() && scene3d) scene3d.render({you,cpu,ball,owner,shot,phase,cleared,charge,time,streaks,cheer,green});
    else {
    drawCourt();
    [you,cpu].sort((a,b)=>a.y-b.y).forEach(drawPlayer);drawHoop();drawBall();
    for(const p of particles){ctx.globalAlpha=p.life;ctx.fillStyle=p.color;ctx.fillRect(p.x,p.y,4,4);}ctx.globalAlpha=1;
    }
    el('possession').textContent = state === 'over' ? 'FINAL' : phase === 'loose' ? 'LOOSE BALL' : `${owner === 'you' ? 'YOUR' : 'CPU'} BALL${!cleared ? ' · CLEAR IT' : ''}`;
    el('you-heat').textContent = streaks.you >= 3 ? 'ON FIRE' : '';
    el('cpu-heat').textContent = streaks.cpu >= 3 ? 'ON FIRE' : '';
    el('possession').style.color = owner === 'cpu' ? '#e9c977' : '#83e7ad';
    el('clock').textContent = Math.max(0,Math.ceil(clock));el('clock').style.color=clock<6?'#ff9b7d':'#e9c977';
    const fill = charge !== null ? clamp(charge/chargeTime(),0,1)*100 : 0;
    el('meter-fill').style.width=`${fill}%`;el('meter-marker').style.left=`${Math.min(99,fill)}%`;
    el('green-zone').style.left=`${green.low*100}%`;el('green-zone').style.width=`${(green.high-green.low)*100}%`;
    el('shot-feedback').textContent=shotFeedback;el('shot-feedback').style.color=shotFeedback==='GREEN RELEASE'?'#83e7ad':'#d2ddce';
    const pressure = contest(you,cpu);
    el('shot-label').textContent=owner==='you'&&phase==='play'?`${distance(you,hoop)>ARC?'3':'2'} PT · ${pressure>.7?'SMOTHERED':pressure>.25?'CONTESTED':'OPEN'}`:'SHOT TIMING';
  }
  function frame(stamp) { const dt = Math.min((stamp-last)/1000 || 0,.035);last=stamp;update(dt);render();requestAnimationFrame(frame); }
  reset();requestAnimationFrame(frame);
})();
