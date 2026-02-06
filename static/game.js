const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const WIDTH = canvas.width;
const HEIGHT = canvas.height;

// Paddle config
const PADDLE_WIDTH = 10;
const PADDLE_HEIGHT = 100;

// Paddle physics
const PADDLE_ACCEL = 1.2; // per-frame acceleration
const PADDLE_FRICTION = 0.85; // velocity damping when no input
const PADDLE_MAX_SPEED = 10;

// Ball config
let ball = {
  x: WIDTH / 2,
  y: HEIGHT / 2,
  vx: 8 * (Math.random() < 0.5 ? 1 : -1),
  vy: 3 * (Math.random() < 0.5 ? 1 : -1),
  r: 8,
  spin: 0,
  isMain: true
};

// Support extra balls
let extraBalls = [];

// Spin / Magnus physics tuning
const SPIN_IMPART = 0.35; // how much paddle tangent speed adds to spin
const SPIN_DECAY = 0.995; // per-frame multiplicative decay
const MAGNUS_COEFF = 0.003; // how strong spin curves the ball
const MAX_SPIN = 50;

// Per-player paddle state (allows temporary modifications)
let left = { x: 10, y: (HEIGHT - PADDLE_HEIGHT) / 2, vy: 0, score: 0, height: PADDLE_HEIGHT, accel: 0.9, controlsInverted: false };
let right = { x: WIDTH - PADDLE_WIDTH - 10, y: (HEIGHT - PADDLE_HEIGHT) / 2, vy: 0, score: 0, height: PADDLE_HEIGHT, accel: 0.9, controlsInverted: false };

let keys = { w: false, s: false, up: false, down: false };
let paused = false;
let lastHit = null; // 'left' or 'right' — who last hit the ball

// Telemetry for bias checking
let powerupSpawnCounts = { left: 0, right: 0 };
let powerupAwardCounts = { left: 0, right: 0 };

// Powerups
let powerups = [];

const POWERUP_TYPES = {
  LENGTH: 1,
  EXTRA_BALL: 2,
  ACCEL: 3,
  SWAP: 4
};

// Spawn a powerup at a random location
function spawnPowerup() {
  const types = [POWERUP_TYPES.LENGTH, POWERUP_TYPES.EXTRA_BALL, POWERUP_TYPES.ACCEL, POWERUP_TYPES.SWAP];
  const type = types[Math.floor(Math.random() * types.length)];
  const margin = 40;
  const x = Math.random() * (WIDTH - margin * 2) + margin;
  const y = Math.random() * (HEIGHT - margin * 2) + margin;
  powerups.push({ x, y, r: 16, type, ttl: 15000, created: Date.now() });
  // record spawn side for bias checking
  if (x < WIDTH / 2) powerupSpawnCounts.left += 1;
  else powerupSpawnCounts.right += 1;
  updateCountsUI();
  // auto-remove after slightly longer than ttl (defensive cleanup)
  setTimeout(() => {
    powerups = powerups.filter(p => Date.now() - p.created < 16000);
  }, 16000);
}

// Periodically spawn powerups
setInterval(() => {
  // more frequent spawns and higher chance
  if (Math.random() < 0.85) spawnPowerup();
}, 4000 + Math.random() * 2000);

function resetBall(servingRight) {
  ball.x = WIDTH / 2;
  ball.y = HEIGHT / 2;
  const speed = 5;
  ball.vx = (servingRight ? 1 : -1) * speed;
  ball.vy = (Math.random() * 4 - 2);
  ball.spin = 0;
}

function drawNet() {
  ctx.fillStyle = '#333';
  const seg = 10;
  for (let y = 0; y < HEIGHT; y += seg * 2) {
    ctx.fillRect(WIDTH / 2 - 1, y, 2, seg);
  }
}

function draw() {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);

  // Scores
  ctx.fillStyle = '#fff';
  ctx.font = '28px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(`${left.score}`, WIDTH * 0.25, 40);
  ctx.fillText(`${right.score}`, WIDTH * 0.75, 40);

  drawNet();

  // Paddles (left red, right blue) — use per-player height
  ctx.fillStyle = 'red';
  ctx.fillRect(left.x, left.y, PADDLE_WIDTH, left.height);
  ctx.fillStyle = 'blue';
  ctx.fillRect(right.x, right.y, PADDLE_WIDTH, right.height);

  // Powerups (draw under balls so balls appear on top)
  powerups.forEach(p => {
    if (p.type === POWERUP_TYPES.LENGTH) ctx.fillStyle = 'green';
    else if (p.type === POWERUP_TYPES.EXTRA_BALL) ctx.fillStyle = 'orange';
    else if (p.type === POWERUP_TYPES.ACCEL) ctx.fillStyle = 'purple';
    else if (p.type === POWERUP_TYPES.SWAP) ctx.fillStyle = 'cyan';
    else ctx.fillStyle = 'white';
    ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
  });

  // Main ball
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
  ctx.fill();

  // Extra balls
  extraBalls.forEach(b => {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fillStyle = 'yellow';
    ctx.fill();
  });

  // Debug overlay: show spin (small, optional)
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '12px Arial';
  ctx.textAlign = 'left';
  ctx.fillText(`spin: ${ball.spin.toFixed(2)}`, 10, HEIGHT - 10);
}

// Update physics for a single ball (main or extra)
function updateBall(b) {
  // Move ball
  b.x += b.vx;
  b.y += b.vy;

  // Apply Magnus effect (curve)
  if (Math.abs(b.spin) > 1e-4) {
    const ax = -MAGNUS_COEFF * b.spin * b.vy;
    const ay = MAGNUS_COEFF * b.spin * b.vx;
    b.vx += ax;
    b.vy += ay;
  }

  // Spin decay
  b.spin *= SPIN_DECAY;
  if (Math.abs(b.spin) > MAX_SPIN) b.spin = Math.sign(b.spin) * MAX_SPIN;

  // Top/bottom collision
  if (b.y - b.r <= 0) {
    b.y = b.r;
    b.vy = -b.vy;
  } else if (b.y + b.r >= HEIGHT) {
    b.y = HEIGHT - b.r;
    b.vy = -b.vy;
  }

  // Left paddle collision
  if (b.x - b.r <= left.x + PADDLE_WIDTH) {
    const withinY = (b.y + b.r >= left.y) && (b.y - b.r <= left.y + left.height);
    if (withinY && b.vx < 0) {
      b.vx = Math.abs(b.vx) + 0.5;
      let diff = (b.y - (left.y + left.height / 2)) / (left.height / 2);
      b.vy = diff * 5;
      b.spin += left.vy * SPIN_IMPART;
      b.x = left.x + PADDLE_WIDTH + b.r;
      lastHit = 'left';
    }
  }

  // Right paddle collision
  if (b.x + b.r >= right.x) {
    const withinY = (b.y + b.r >= right.y) && (b.y - b.r <= right.y + right.height);
    if (withinY && b.vx > 0) {
      b.vx = -Math.abs(b.vx) - 0.5;
      let diff = (b.y - (right.y + right.height / 2)) / (right.height / 2);
      b.vy = diff * 5;
      b.spin += right.vy * SPIN_IMPART;
      b.x = right.x - b.r;
      lastHit = 'right';
    }
  }

  // Scoring/cleanup: only main ball causes score and reset
  if (b.isMain) {
    if (b.x < 0) {
      right.score += 1;
      resetBall(true);
    } else if (b.x > WIDTH) {
      left.score += 1;
      resetBall(false);
    }
  } else {
    // Extra balls: count toward score and remove when out of bounds
    if (b.x < 0) {
      right.score += 1;
      b._remove = true;
    } else if (b.x > WIDTH) {
      left.score += 1;
      b._remove = true;
    } else if (b.x < -50 || b.x > WIDTH + 50) {
      b._remove = true;
    }
  }
}

// Handle powerup pickup: when a paddle overlaps a powerup, award it to the player who last hit the ball
function handlePowerupPickup() {
  const now = Date.now();
  powerups = powerups.filter(p => now - p.created < p.ttl);
  for (let i = powerups.length - 1; i >= 0; i--) {
    const p = powerups[i];
    // First: if any ball overlaps the powerup, award it to the last hitter
    let hitByBall = false;
    if (circleCircleCollide(ball.x, ball.y, ball.r, p.x, p.y, p.r)) hitByBall = true;
    if (!hitByBall) {
      for (let b of extraBalls) {
        if (circleCircleCollide(b.x, b.y, b.r, p.x, p.y, p.r)) { hitByBall = true; break; }
      }
    }
    if (hitByBall) {
      if (!lastHit) { powerups.splice(i, 1); continue; }
      const target = lastHit === 'left' ? left : right;
      // debug log: which paddle overlapped and who is awarded
      const leftOverlap = rectCircleCollide(left.x, left.y, PADDLE_WIDTH, left.height, p.x, p.y, p.r);
      const rightOverlap = rectCircleCollide(right.x, right.y, PADDLE_WIDTH, right.height, p.x, p.y, p.r);
      console.log(`Powerup hit by ball at (${p.x.toFixed(1)},${p.y.toFixed(1)}). Overlap left:${leftOverlap} right:${rightOverlap}. lastHit:${lastHit}. awarding to:${lastHit}`);
      powerupAwardCounts[lastHit] += 1;
      updateCountsUI();
      applyPowerupToPlayer(p.type, target);
      powerups.splice(i, 1);
      continue;
    }

    // Otherwise: check overlap with paddles (legacy behavior)
    if (rectCircleCollide(left.x, left.y, PADDLE_WIDTH, left.height, p.x, p.y, p.r) ||
        rectCircleCollide(right.x, right.y, PADDLE_WIDTH, right.height, p.x, p.y, p.r)) {
      // award to last hitter
      if (!lastHit) { powerups.splice(i, 1); continue; }
      const target = lastHit === 'left' ? left : right;
      powerupAwardCounts[lastHit] += 1;
      updateCountsUI();
      applyPowerupToPlayer(p.type, target);
      powerups.splice(i, 1);
    }
  }
}

function circleCircleCollide(x1, y1, r1, x2, y2, r2) {
  const dx = x1 - x2;
  const dy = y1 - y2;
  const dist2 = dx * dx + dy * dy;
  const rad = r1 + r2;
  return dist2 <= rad * rad;
}

// UI telemetry: update legend counters if present
function updateCountsUI() {
  try {
    const sLeft = document.getElementById('spawn-left');
    const sRight = document.getElementById('spawn-right');
    const aLeft = document.getElementById('award-left');
    const aRight = document.getElementById('award-right');
    if (sLeft) sLeft.textContent = powerupSpawnCounts.left;
    if (sRight) sRight.textContent = powerupSpawnCounts.right;
    if (aLeft) aLeft.textContent = powerupAwardCounts.left;
    if (aRight) aRight.textContent = powerupAwardCounts.right;
  } catch (e) {
    // ignore DOM errors
  }
}

// Periodically log telemetry to console
setInterval(() => {
  console.log('Powerup spawns:', powerupSpawnCounts, 'awards:', powerupAwardCounts);
}, 5000);

function rectCircleCollide(rx, ry, rw, rh, cx, cy, cr) {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return (dx * dx + dy * dy) <= cr * cr;
}

function applyPowerupToPlayer(type, player) {
  if (type === POWERUP_TYPES.LENGTH) {
    const original = player.height;
    player.height = Math.max(original, PADDLE_HEIGHT * 1.5);
    setTimeout(() => { player.height = original; }, 20000);
  } else if (type === POWERUP_TYPES.EXTRA_BALL) {
    // spawn an extra ball at main ball's current position
    const b = {
      x: ball.x,
      y: ball.y,
      vx: -ball.vx * 0.9 + (Math.random() * 2 - 1),
      vy: ball.vy * 0.9 + (Math.random() * 2 - 1),
      r: ball.r,
      spin: ball.spin * 0.5,
      isMain: false
    };
    extraBalls.push(b);
    // remove after 10s
    setTimeout(() => { b._remove = true; }, 60000);
  } else if (type === POWERUP_TYPES.ACCEL) {
    const original = player.accel;
    player.accel = original * 1.6;
    setTimeout(() => { player.accel = original; }, 10000);
  } else if (type === POWERUP_TYPES.SWAP) {
    // swap the other player's up/down controls
    const other = (player === left) ? right : left;
    other.controlsInverted = true;
    setTimeout(() => { other.controlsInverted = false; }, 10000);
  }
}

function step() {
  if (!paused) {
    // Update paddles with per-player acceleration and friction
    if (!left.controlsInverted) {
      if (keys.w) left.vy -= left.accel;
      else if (keys.s) left.vy += left.accel;
      else {
        left.vy *= PADDLE_FRICTION;
        if (Math.abs(left.vy) < 0.05) left.vy = 0;
      }
    } else {
      if (keys.w) left.vy += left.accel;
      else if (keys.s) left.vy -= left.accel;
      else {
        left.vy *= PADDLE_FRICTION;
        if (Math.abs(left.vy) < 0.05) left.vy = 0;
      }
    }
    left.vy = Math.max(-PADDLE_MAX_SPEED, Math.min(PADDLE_MAX_SPEED, left.vy));
    left.y += left.vy;

    if (!right.controlsInverted) {
      if (keys.up) right.vy -= right.accel;
      else if (keys.down) right.vy += right.accel;
      else {
        right.vy *= PADDLE_FRICTION;
        if (Math.abs(right.vy) < 0.05) right.vy = 0;
      }
    } else {
      if (keys.up) right.vy += right.accel;
      else if (keys.down) right.vy -= right.accel;
      else {
        right.vy *= PADDLE_FRICTION;
        if (Math.abs(right.vy) < 0.05) right.vy = 0;
      }
    }
    right.vy = Math.max(-PADDLE_MAX_SPEED, Math.min(PADDLE_MAX_SPEED, right.vy));
    right.y += right.vy;

    // Clamp paddles
    left.y = Math.max(0, Math.min(HEIGHT - left.height, left.y));
    right.y = Math.max(0, Math.min(HEIGHT - right.height, right.y));

    // Update main ball and extra balls
    updateBall(ball);
    extraBalls.forEach(b => updateBall(b));
    extraBalls = extraBalls.filter(b => !b._remove);

    // Handle powerup pickup by paddles (awarded to last hitter)
    handlePowerupPickup();
  }

  draw();
  requestAnimationFrame(step);
}

// Input handling
window.addEventListener('keydown', (e) => {
  if (e.key === 'w' || e.key === 'W') keys.w = true;
  if (e.key === 's' || e.key === 'S') keys.s = true;
  if (e.key === 'ArrowUp') keys.up = true;
  if (e.key === 'ArrowDown') keys.down = true;
  if (e.code === 'Space') {
    paused = !paused;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'w' || e.key === 'W') keys.w = false;
  if (e.key === 's' || e.key === 'S') keys.s = false;
  if (e.key === 'ArrowUp') keys.up = false;
  if (e.key === 'ArrowDown') keys.down = false;
});

// Start
resetBall(Math.random() < 0.5);
requestAnimationFrame(step);
