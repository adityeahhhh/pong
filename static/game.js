const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const WIDTH = canvas.width;
const HEIGHT = canvas.height;

// Paddle config
const PADDLE_WIDTH = 10;
const PADDLE_HEIGHT = 100;

// Paddle physics
const PADDLE_ACCEL = 0.9; // per-frame acceleration
const PADDLE_FRICTION = 0.85; // velocity damping when no input
const PADDLE_MAX_SPEED = 10;

// Ball config
let ball = {
  x: WIDTH / 2,
  y: HEIGHT / 2,
  vx: 5 * (Math.random() < 0.5 ? 1 : -1),
  vy: 2 * (Math.random() < 0.5 ? 1 : -1),
  r: 8,
  spin: 0
};

// Spin / Magnus physics tuning
const SPIN_IMPART = 0.15; // how much paddle tangent speed adds to spin
const SPIN_DECAY = 0.995; // per-frame multiplicative decay
const MAGNUS_COEFF = 0.003; // how strong spin curves the ball
const MAX_SPIN = 50;

let left = { x: 10, y: (HEIGHT - PADDLE_HEIGHT) / 2, vy: 0, score: 0 };
let right = { x: WIDTH - PADDLE_WIDTH - 10, y: (HEIGHT - PADDLE_HEIGHT) / 2, vy: 0, score: 0 };

let keys = { w: false, s: false, up: false, down: false };
let paused = false;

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

  // Paddles (left red, right blue)
  ctx.fillStyle = 'red';
  ctx.fillRect(left.x, left.y, PADDLE_WIDTH, PADDLE_HEIGHT);
  ctx.fillStyle = 'blue';
  ctx.fillRect(right.x, right.y, PADDLE_WIDTH, PADDLE_HEIGHT);

  // Ball
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
  ctx.fill();

  // Debug overlay: show spin (small, optional)
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '12px Arial';
  ctx.textAlign = 'left';
  ctx.fillText(`spin: ${ball.spin.toFixed(2)}`, 10, HEIGHT - 10);
}

function step() {
  if (!paused) {
    // Update paddles with acceleration and friction
    if (keys.w) left.vy -= PADDLE_ACCEL;
    else if (keys.s) left.vy += PADDLE_ACCEL;
    else {
      left.vy *= PADDLE_FRICTION;
      if (Math.abs(left.vy) < 0.05) left.vy = 0;
    }
    left.vy = Math.max(-PADDLE_MAX_SPEED, Math.min(PADDLE_MAX_SPEED, left.vy));
    left.y += left.vy;

    if (keys.up) right.vy -= PADDLE_ACCEL;
    else if (keys.down) right.vy += PADDLE_ACCEL;
    else {
      right.vy *= PADDLE_FRICTION;
      if (Math.abs(right.vy) < 0.05) right.vy = 0;
    }
    right.vy = Math.max(-PADDLE_MAX_SPEED, Math.min(PADDLE_MAX_SPEED, right.vy));
    right.y += right.vy;

    // Clamp paddles
    left.y = Math.max(0, Math.min(HEIGHT - PADDLE_HEIGHT, left.y));
    right.y = Math.max(0, Math.min(HEIGHT - PADDLE_HEIGHT, right.y));

    // Move ball
    ball.x += ball.vx;
    ball.y += ball.vy;

    // Apply Magnus effect (curve) based on spin: acceleration perpendicular to velocity
    if (Math.abs(ball.spin) > 1e-4) {
      const ax = -MAGNUS_COEFF * ball.spin * ball.vy;
      const ay = MAGNUS_COEFF * ball.spin * ball.vx;
      ball.vx += ax;
      ball.vy += ay;
    }

    // Spin decay (friction-like)
    ball.spin *= SPIN_DECAY;
    if (Math.abs(ball.spin) > MAX_SPIN) ball.spin = Math.sign(ball.spin) * MAX_SPIN;

    // Top/bottom collision
    if (ball.y - ball.r <= 0) {
      ball.y = ball.r;
      ball.vy = -ball.vy;
    } else if (ball.y + ball.r >= HEIGHT) {
      ball.y = HEIGHT - ball.r;
      ball.vy = -ball.vy;
    }

    // Left paddle collision (includes paddle edges)
    if (ball.x - ball.r <= left.x + PADDLE_WIDTH) {
      const withinY = (ball.y + ball.r >= left.y) && (ball.y - ball.r <= left.y + PADDLE_HEIGHT);
      if (withinY && ball.vx < 0) {
        ball.vx = Math.abs(ball.vx) + 0.5;
        // vertical deflection based on hit position
        let diff = (ball.y - (left.y + PADDLE_HEIGHT / 2)) / (PADDLE_HEIGHT / 2);
        ball.vy = diff * 5;
        // impart spin from the paddle's tangent (vertical) velocity
        ball.spin += left.vy * SPIN_IMPART;
        ball.x = left.x + PADDLE_WIDTH + ball.r; // prevent sticking
      }
    }

    // Right paddle collision (includes paddle edges)
    if (ball.x + ball.r >= right.x) {
      const withinY = (ball.y + ball.r >= right.y) && (ball.y - ball.r <= right.y + PADDLE_HEIGHT);
      if (withinY && ball.vx > 0) {
        ball.vx = -Math.abs(ball.vx) - 0.5;
        let diff = (ball.y - (right.y + PADDLE_HEIGHT / 2)) / (PADDLE_HEIGHT / 2);
        ball.vy = diff * 5;
        // impart spin from paddle tangent
        ball.spin += right.vy * SPIN_IMPART;
        ball.x = right.x - ball.r;
      }
    }

    // Scoring
    if (ball.x < 0) {
      right.score += 1;
      resetBall(true);
    } else if (ball.x > WIDTH) {
      left.score += 1;
      resetBall(false);
    }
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
