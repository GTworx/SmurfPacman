'use strict';

(() => {
  // =========================================================================
  // 1. CONSTANTS & MAZE DEFINITION (21 x 21)
  // =========================================================================
  const COLS = 21;
  const ROWS = 21;
  const BASE_SIZE = 630; // 21 * 30 logical pixels
  const TILE = BASE_SIZE / COLS; // 30px

  // Legend:
  // # = glowing neon forest wall
  // H = forest wall featuring a tiny red-and-white Smurf mushroom house
  // C = Gargamel's Castle stone-and-brick wall
  // G = Gargamel's Castle magical gate (villains can cross, player cannot)
  // . = Smurfbär (10 pts)
  // M = Små Svamp (50 pts)
  // P = Gammelsmurfs Trolldryck (100 pts)
  // ' ' = empty walkable corridor / castle interior / spawn
  const MAZE_TEMPLATE = [
    '#####################',
    '#P....M...#...M....P#',
    '#.###.###.#.###.###.#',
    '#.#H#.....M.....#H#.#',
    '#.###.#.#####.#.###.#',
    '#.....#...#...#.....#',
    '#####.### # ###.#####',
    '#H###.#       #.###H#',
    '#####.# CCGCC #.#####',
    '     .  C   C  .     ',
    '#####.# C   C #.#####',
    '#H###.# CCCCC #.###H#',
    '#####.#       #.#####',
    '#####.#.#####.#.#####',
    '#....M....#....M....#',
    '#.###.###.#.###.###.#',
    '#P........ ........P#',
    '#.###.#.#####.#.###.#',
    '#.#H#.#...#...#.#H#.#',
    '#...M.....M.....M...#',
    '#####################',
  ];

  const DIRS = {
    none: { x: 0, y: 0, name: 'none' },
    left: { x: -1, y: 0, name: 'left' },
    right: { x: 1, y: 0, name: 'right' },
    up: { x: 0, y: -1, name: 'up' },
    down: { x: 0, y: 1, name: 'down' },
  };
  const DIR_LIST = [DIRS.up, DIRS.left, DIRS.down, DIRS.right];

  const SCORE_VALUES = {
    berry: 10,
    mushroom: 50,
    potion: 100,
    freezer: 150,
    bonus: 300,
    villainBase: 200,
  };

  const MAGIC_DURATION = 8.5; // seconds (scales down slightly on higher levels)
  const FREEZE_DURATION = 7.0; // seconds ghosts stay slowed after eating Frysgodis
  const FREEZER_ITEM_DURATION = 9.5; // seconds Frysgodis stays on the maze
  const FREEZE_SPEED_MULTIPLIER = 0.42; // slows ghosts to 42% speed when frozen
  const BONUS_DURATION = 10.0; // seconds
  const POINTS_PER_LEVEL = 1000; // level up & speed up villains every 1000 points
  const MAX_LEVEL = 10;
  const STORAGE_HIGHSCORE = 'smurf_pacman_highscore_v1';
  const STORAGE_MUTED = 'smurf_pacman_muted_v1';
  const STORAGE_HAT = 'smurf_pacman_hat_v1';

  // 10-level Easy -> Hard progression: ghosts start slower and speed up every 1000 pts
  const DIFFICULTY_TIERS = [
    { label: 'Lätt', cssClass: 'tier-easy', baseSpeedTiles: 2.45 },
    { label: 'Lätt+', cssClass: 'tier-easy', baseSpeedTiles: 2.75 },
    { label: 'Medel', cssClass: 'tier-medium', baseSpeedTiles: 3.05 },
    { label: 'Medel+', cssClass: 'tier-medium', baseSpeedTiles: 3.35 },
    { label: 'Utmaning', cssClass: 'tier-medium', baseSpeedTiles: 3.65 },
    { label: 'Utmaning+', cssClass: 'tier-hard', baseSpeedTiles: 3.95 },
    { label: 'Svår', cssClass: 'tier-hard', baseSpeedTiles: 4.25 },
    { label: 'Svår+', cssClass: 'tier-hard', baseSpeedTiles: 4.55 },
    { label: 'Expert', cssClass: 'tier-master', baseSpeedTiles: 4.85 },
    { label: 'Mästare', cssClass: 'tier-master', baseSpeedTiles: 5.15 },
  ];

  function getLevelConfig(level) {
    const safeLevel = Math.min(MAX_LEVEL, Math.max(1, level));
    const tier = DIFFICULTY_TIERS[safeLevel - 1];
    return {
      level: safeLevel,
      label: tier.label,
      cssClass: tier.cssClass,
      baseSpeed: tier.baseSpeedTiles * TILE,
    };
  }

  // =========================================================================
  // 2. RETRO WEB AUDIO SYNTHESIZER (ZERO EXTERNAL ASSETS)
  // =========================================================================
  class SmurfAudio {
    constructor() {
      this.ctx = null;
      this.muted = localStorage.getItem(STORAGE_MUTED) === '1';
      this.munchToggle = false;
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggleMute() {
      this.muted = !this.muted;
      localStorage.setItem(STORAGE_MUTED, this.muted ? '1' : '0');
      if (!this.muted) {
        this.ensureContext();
        this.playTone(660, 0.07, 'triangle', 0.12);
      }
      return this.muted;
    }

    playTone(freq, duration, type = 'square', volume = 0.12, delay = 0, slideTo = null) {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playBerryPop() {
      this.munchToggle = !this.munchToggle;
      const startFreq = this.munchToggle ? 380 : 450;
      const endFreq = this.munchToggle ? 620 : 720;
      this.playTone(startFreq, 0.065, 'triangle', 0.11, 0, endFreq);
    }

    playMushroomPop() {
      this.playTone(440, 0.07, 'triangle', 0.14, 0, 680);
      this.playTone(680, 0.09, 'sine', 0.14, 0.055, 980);
    }

    playPotionChime() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
      notes.forEach((n, idx) => {
        this.playTone(n, 0.14, 'triangle', 0.13, idx * 0.045);
        this.playTone(n * 1.5, 0.1, 'sine', 0.05, idx * 0.045 + 0.02);
      });
    }

    playBonusSpawn() {
      const notes = [783.99, 987.77, 1174.66, 1567.98];
      notes.forEach((n, idx) => {
        this.playTone(n, 0.12, 'sine', 0.09, idx * 0.06);
      });
    }

    playBonusEat() {
      const notes = [659.25, 783.99, 1046.5, 1318.5, 1567.98];
      notes.forEach((n, idx) => {
        this.playTone(n, 0.11, 'square', 0.09, idx * 0.04);
      });
    }

    playVillainEat(combo) {
      const base = 320 + combo * 90;
      this.playTone(base, 0.16, 'sawtooth', 0.12, 0, base * 2.4);
      this.playTone(base * 1.5, 0.14, 'triangle', 0.11, 0.09, base * 3);
    }

    playLifeLost() {
      const steps = [520, 460, 400, 340, 270, 200, 140];
      steps.forEach((f, idx) => {
        this.playTone(f, 0.11, 'sawtooth', 0.12, idx * 0.085, f * 0.85);
      });
    }

    playLevelUpChime() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this.playTone(n, 0.13, 'triangle', 0.12, idx * 0.055);
        this.playTone(n * 0.5, 0.11, 'sine', 0.06, idx * 0.055);
      });
    }

    playFreezeSpawn() {
      const notes = [1174.66, 1396.91, 1760.0];
      notes.forEach((n, idx) => {
        this.playTone(n, 0.11, 'sine', 0.075, idx * 0.055);
      });
    }

    playFreezeChime() {
      const notes = [1567.98, 1318.51, 1046.5, 1396.91, 1760.0];
      notes.forEach((n, idx) => {
        this.playTone(n, 0.14, 'sine', 0.12, idx * 0.045);
        this.playTone(n * 1.5, 0.09, 'triangle', 0.05, idx * 0.045 + 0.015);
      });
    }

    // Upbeat 8-bit melody inspired by the playful "La-la-la-la-la-la" Smurf motif
    playSmurfTheme(isLevelClear = false) {
      // C major cheerful bouncy motif
      const melody = isLevelClear
        ? [
            [523.25, 0.12, 0.00], // C5
            [659.25, 0.10, 0.13], // E5
            [783.99, 0.12, 0.24], // G5
            [659.25, 0.10, 0.37], // E5
            [880.00, 0.14, 0.48], // A5
            [783.99, 0.18, 0.63], // G5
            [698.46, 0.11, 0.83], // F5
            [659.25, 0.11, 0.95], // E5
            [587.33, 0.12, 1.07], // D5
            [783.99, 0.12, 1.20], // G5
            [1046.5, 0.28, 1.33], // C6
          ]
        : [
            [523.25, 0.13, 0.00], // C5  La-
            [659.25, 0.10, 0.15], // E5  la
            [783.99, 0.12, 0.26], // G5  la-la
            [659.25, 0.10, 0.39], // E5  la
            [587.33, 0.14, 0.50], // D5  la
            [523.25, 0.10, 0.66], // C5  la
            [587.33, 0.10, 0.77], // D5  la
            [659.25, 0.12, 0.88], // E5  la
            [783.99, 0.22, 1.01], // G5  la!
          ];

      melody.forEach(([freq, dur, delay]) => {
        this.playTone(freq, dur, 'square', 0.085, delay);
        this.playTone(freq * 0.5, dur, 'triangle', 0.06, delay);
      });
    }
  }

  // =========================================================================
  // 3. DOM REFERENCES
  // =========================================================================
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const scoreEl = document.getElementById('scoreValue');
  const highScoreEl = document.getElementById('highScoreValue');
  const levelPill = document.getElementById('levelPill');
  const levelEl = document.getElementById('levelValue');
  const levelDifficultyEl = document.getElementById('levelDifficulty');
  const levelProgressBar = document.getElementById('levelProgressBar');
  const livesEl = document.getElementById('livesContainer');

  const hatToggleBtn = document.getElementById('hatToggleBtn');
  const hatDot = document.getElementById('hatDot');
  const hatLabel = document.getElementById('hatLabel');
  const muteBtn = document.getElementById('muteBtn');
  const muteIcon = document.getElementById('muteIcon');
  const pauseBtn = document.getElementById('pauseBtn');

  const startOverlay = document.getElementById('startOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const gameOverOverlay = document.getElementById('gameOverOverlay');
  const magicBanner = document.getElementById('magicBanner');
  const magicTimerEl = document.getElementById('magicTimer');
  const freezeBanner = document.getElementById('freezeBanner');
  const freezeTimerEl = document.getElementById('freezeTimer');
  const levelToast = document.getElementById('levelToast');
  const levelToastText = document.getElementById('levelToastText');
  const levelBanner = document.getElementById('levelBanner');
  const levelBannerTag = document.getElementById('levelBannerTag');
  const levelBannerTitle = document.getElementById('levelBannerTitle');
  const levelBannerSub = document.getElementById('levelBannerSub');

  const finalScoreEl = document.getElementById('finalScore');
  const finalHighScoreEl = document.getElementById('finalHighScore');
  const finalLevelEl = document.getElementById('finalLevel');
  const newRecordMsg = document.getElementById('newRecordMsg');

  const startBtn = document.getElementById('startBtn');
  const resumeBtn = document.getElementById('resumeBtn');
  const restartFromPauseBtn = document.getElementById('restartFromPauseBtn');
  const restartBtn = document.getElementById('restartBtn');

  const audio = new SmurfAudio();

  // =========================================================================
  // 4. GAME STATE
  // =========================================================================
  const state = {
    mode: 'start', // 'start' | 'playing' | 'paused' | 'dying' | 'levelup' | 'gameover'
    score: 0,
    highScore: Number(localStorage.getItem(STORAGE_HIGHSCORE)) || 0,
    level: 1,
    lives: 3,
    newRecord: false,
    papaHat: localStorage.getItem(STORAGE_HAT) === 'red',

    grid: [],
    pelletsRemaining: 0,
    magicTimer: 0,
    freezeTimer: 0,
    levelToastTimer: 0,
    villainCombo: 0,
    modeTimer: 0,
    elapsed: 0,

    bonus: {
      active: false,
      x: 10,
      y: 12,
      timer: 0,
      cooldown: 11,
      kind: 'goldenBerry', // alternates 'goldenBerry' | 'cake'
    },

    freezer: {
      active: false,
      x: 10,
      y: 12,
      timer: 0,
      cooldown: 12,
    },

    player: null,
    villains: [],
    popups: [],
    particles: [],
    fireflies: [],
    vines: [],
  };

  // =========================================================================
  // 5. HELPER UTILITIES
  // =========================================================================
  function tileCenter(col, row) {
    return {
      x: (col + 0.5) * TILE,
      y: (row + 0.5) * TILE,
    };
  }

  function isWallTile(col, row, allowGate = false) {
    if (row < 0 || row >= ROWS) return true;
    // Horizontal tunnel wrap
    if (col < 0 || col >= COLS) return row !== 9;
    const ch = state.grid[row][col];
    if (ch === '#' || ch === 'H' || ch === 'C') return true;
    if (ch === 'G' && !allowGate) return true;
    return false;
  }

  function isOpposite(d1, d2) {
    return d1.x === -d2.x && d1.y === -d2.y && (d1.x !== 0 || d1.y !== 0);
  }

  function buildFireflies() {
    const colors = ['#FFD700', '#00FF88', '#5CE1FF', '#B84DFF'];
    state.fireflies = Array.from({ length: 28 }, () => ({
      x: Math.random() * BASE_SIZE,
      y: Math.random() * BASE_SIZE,
      vx: (Math.random() - 0.5) * 18,
      vy: (Math.random() - 0.5) * 18,
      r: 1.3 + Math.random() * 2.0,
      phase: Math.random() * Math.PI * 2,
      speed: 1.5 + Math.random() * 2.4,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));
  }

  function buildVines() {
    // Deterministic decorative vines clinging to select forest walls
    state.vines = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (MAZE_TEMPLATE[r][c] === '#' && ((r * 7 + c * 13) % 5 === 0)) {
          state.vines.push({
            c,
            r,
            seed: (r * 31 + c * 17) % 100,
          });
        }
      }
    }
  }

  function initGrid() {
    state.grid = MAZE_TEMPLATE.map((row) => row.split(''));
    let count = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = state.grid[r][c];
        if (ch === '.' || ch === 'M' || ch === 'P') count++;
      }
    }
    state.pelletsRemaining = count;
  }

  function createPlayer() {
    const start = tileCenter(10, 16);
    return {
      x: start.x,
      y: start.y,
      dir: DIRS.left,
      nextDir: DIRS.left,
      facing: DIRS.left,
      speed: 4.55 * TILE, // px/sec
      mouthPhase: 0,
      hatBob: 0,
      deathProgress: 0,
    };
  }

  function createVillains() {
    const levelCfg = getLevelConfig(state.level);
    const baseSpeed = levelCfg.baseSpeed;
    const defs = [
      {
        id: 'gargamel',
        name: 'Gargamel',
        ai: 'chaser',
        col: 10,
        row: 7,
        dir: DIRS.left,
        scatter: { x: 19, y: 1 },
        releaseDelay: 0,
        speedFactor: 1.02,
      },
      {
        id: 'azrael',
        name: 'Azrael',
        ai: 'ambusher',
        col: 10,
        row: 9,
        dir: DIRS.up,
        scatter: { x: 1, y: 1 },
        releaseDelay: 3.0,
        speedFactor: 0.99,
      },
      {
        id: 'gnap1',
        name: 'Gnap-smurf',
        ai: 'patroller',
        col: 9,
        row: 10,
        dir: DIRS.right,
        scatter: { x: 19, y: 19 },
        releaseDelay: 5.5,
        speedFactor: 0.96,
      },
      {
        id: 'gnap2',
        name: 'Skugg-gnap',
        ai: 'random',
        col: 11,
        row: 10,
        dir: DIRS.left,
        scatter: { x: 1, y: 19 },
        releaseDelay: 8.0,
        speedFactor: 0.94,
      },
    ];

    return defs.map((d) => {
      const pos = tileCenter(d.col, d.row);
      return {
        ...d,
        x: pos.x,
        y: pos.y,
        homeCol: d.col,
        homeRow: d.row,
        speed: baseSpeed * d.speedFactor,
        status: d.releaseDelay === 0 ? 'active' : 'inCastle', // 'inCastle' | 'exiting' | 'active' | 'eaten'
        releaseTimer: Math.max(0, d.releaseDelay - (state.level - 1) * 0.55),
        frightened: false,
        animPhase: Math.random() * Math.PI * 2,
        lastDecisionTile: '',
      };
    });
  }

  function syncVillainSpeeds() {
    const { baseSpeed } = getLevelConfig(state.level);
    for (const v of state.villains) {
      v.speed = baseSpeed * v.speedFactor;
    }
  }

  function resetPositions() {
    state.player = createPlayer();
    state.villains = createVillains();
    state.magicTimer = 0;
    state.freezeTimer = 0;
    state.villainCombo = 0;
    magicBanner.classList.add('hidden');
    freezeBanner.classList.add('hidden');
  }

  function spawnPopup(x, y, text, color = '#FFD700', size = 15) {
    state.popups.push({
      x,
      y,
      text,
      color,
      size,
      life: 0.95,
      maxLife: 0.95,
    });
  }

  function spawnParticles(x, y, color, count = 10, speed = 85) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const v = speed * (0.45 + Math.random() * 0.75);
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v,
        r: 1.8 + Math.random() * 2.4,
        color,
        life: 0.42 + Math.random() * 0.28,
        maxLife: 0.7,
      });
    }
  }

  function showScoreLevelUp(levelCfg) {
    levelToastText.textContent = `⚡ NIVÅ ${levelCfg.level} (${levelCfg.label}) — Skurkarna blir snabbare!`;
    levelToast.classList.remove('hidden');
    state.levelToastTimer = 2.6;

    levelPill.classList.remove('level-pulse');
    void levelPill.offsetWidth; // trigger reflow for repeat animation
    levelPill.classList.add('level-pulse');
    setTimeout(() => levelPill.classList.remove('level-pulse'), 450);

    audio.playLevelUpChime();
  }

  function addScore(points, x, y, color = '#5CE1FF') {
    state.score += points;
    if (state.score > state.highScore) {
      state.highScore = state.score;
      state.newRecord = true;
      localStorage.setItem(STORAGE_HIGHSCORE, String(state.highScore));
    }
    if (x !== undefined && y !== undefined) {
      spawnPopup(x, y, `+${points}`, color, points >= 200 ? 17 : 14);
    }

    // Level up every 1000 points (up to 10 levels) and immediately speed up villains
    const computedLevel = Math.min(MAX_LEVEL, Math.floor(state.score / POINTS_PER_LEVEL) + 1);
    if (computedLevel > state.level) {
      state.level = computedLevel;
      syncVillainSpeeds();
      showScoreLevelUp(getLevelConfig(state.level));
    }

    updateHUD();
  }

  // =========================================================================
  // 6. HUD & UI SYNC
  // =========================================================================
  function renderLives() {
    livesEl.innerHTML = '';
    const hatFill = state.papaHat ? '#FF3B5C' : '#F6FBFF';
    const hatStroke = state.papaHat ? '#FFD700' : '#0099FF';
    for (let i = 0; i < Math.max(0, state.lives); i++) {
      const span = document.createElement('span');
      span.innerHTML = `<svg class="life-hat-svg" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M5 24 C5 12, 12 4, 21 5 C26 5.5, 28 9, 25 12 C22 14.5, 20 13, 18 14 C19 17, 24 19, 26 24 Z"
          fill="${hatFill}" stroke="${hatStroke}" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>`;
      livesEl.appendChild(span);
    }
  }

  function updateHatUI() {
    hatDot.classList.toggle('hat-red', state.papaHat);
    hatDot.classList.toggle('hat-white', !state.papaHat);
    hatLabel.textContent = state.papaHat ? 'Gammelsmurf' : 'Vit Hatt';
    renderLives();
  }

  function updateMuteUI() {
    muteIcon.textContent = audio.muted ? '🔇' : '🔊';
    muteBtn.setAttribute('aria-pressed', String(audio.muted));
  }

  function updateHUD() {
    const levelCfg = getLevelConfig(state.level);
    scoreEl.textContent = String(state.score);
    highScoreEl.textContent = String(state.highScore);
    levelEl.textContent = `${levelCfg.level}/${MAX_LEVEL}`;
    levelDifficultyEl.textContent = levelCfg.label;

    levelPill.classList.remove('tier-easy', 'tier-medium', 'tier-hard', 'tier-master');
    levelPill.classList.add(levelCfg.cssClass);

    const progressPct =
      levelCfg.level >= MAX_LEVEL
        ? 100
        : ((state.score % POINTS_PER_LEVEL) / POINTS_PER_LEVEL) * 100;
    levelProgressBar.style.width = `${progressPct}%`;
    renderLives();
  }

  // =========================================================================
  // 7. GAME FLOW CONTROLS
  // =========================================================================
  function startNewGame() {
    audio.ensureContext();
    state.score = 0;
    state.level = 1;
    state.lives = 3;
    state.newRecord = false;
    state.popups = [];
    state.particles = [];
    state.bonus.active = false;
    state.bonus.cooldown = 10;
    state.bonus.kind = 'goldenBerry';
    state.freezer.active = false;
    state.freezer.cooldown = 8 + Math.random() * 6;

    initGrid();
    resetPositions();

    startOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
    levelBanner.classList.add('hidden');
    levelToast.classList.add('hidden');
    freezeBanner.classList.add('hidden');
    state.levelToastTimer = 0;

    state.mode = 'playing';
    updateHUD();
    audio.playSmurfTheme(false);
  }

  function togglePause() {
    if (state.mode === 'playing') {
      state.mode = 'paused';
      pauseOverlay.classList.remove('hidden');
    } else if (state.mode === 'paused') {
      state.mode = 'playing';
      pauseOverlay.classList.add('hidden');
    }
  }

  function triggerLevelUp() {
    state.mode = 'levelup';
    state.modeTimer = 2.4;
    const levelCfg = getLevelConfig(state.level);

    levelBannerTag.textContent = 'BANA AVKLARAD!';
    levelBannerTitle.textContent = `NIVÅ ${levelCfg.level}/${MAX_LEVEL} · ${levelCfg.label}`;
    levelBannerSub.textContent = 'Alla bär samlade! Ny skogsbana laddas...';
    levelBanner.classList.remove('hidden');
    magicBanner.classList.add('hidden');
    freezeBanner.classList.add('hidden');
    levelToast.classList.add('hidden');
    state.levelToastTimer = 0;
    state.freezeTimer = 0;
    updateHUD();
    audio.playSmurfTheme(true);
  }

  function triggerLifeLost() {
    state.mode = 'dying';
    state.modeTimer = 1.25;
    state.player.deathProgress = 0;
    state.magicTimer = 0;
    state.freezeTimer = 0;
    magicBanner.classList.add('hidden');
    freezeBanner.classList.add('hidden');
    spawnParticles(state.player.x, state.player.y, '#FFD700', 18, 110);
    audio.playLifeLost();
  }

  function triggerGameOver() {
    const levelCfg = getLevelConfig(state.level);
    state.mode = 'gameover';
    finalScoreEl.textContent = String(state.score);
    finalHighScoreEl.textContent = String(state.highScore);
    finalLevelEl.textContent = `${levelCfg.level}/${MAX_LEVEL} (${levelCfg.label})`;
    newRecordMsg.classList.toggle('hidden', !state.newRecord);
    levelToast.classList.add('hidden');
    freezeBanner.classList.add('hidden');
    state.levelToastTimer = 0;
    state.freezeTimer = 0;
    gameOverOverlay.classList.remove('hidden');
  }

  // =========================================================================
  // 8. PLAYER & VILLAIN MOVEMENT + AI
  // =========================================================================
  function queueDirection(dir) {
    if (!state.player) return;
    state.player.nextDir = dir;
  }

  function updatePlayer(dt) {
    const p = state.player;
    const col = Math.floor(p.x / TILE);
    const row = Math.floor(p.y / TILE);
    const center = tileCenter(col, row);
    const distToCenter = Math.hypot(p.x - center.x, p.y - center.y);

    // Allow immediate 180-degree reversal
    if (isOpposite(p.nextDir, p.dir)) {
      p.dir = p.nextDir;
      p.facing = p.dir;
    }

    // Try buffered turn near tile center (forgiving window so queued swipes turn at the first available opening)
    const turnSnap = Math.max(8, p.speed * dt * 1.35);
    if (p.nextDir !== DIRS.none && p.nextDir !== p.dir && distToCenter <= turnSnap) {
      const targetCol = col + p.nextDir.x;
      const targetRow = row + p.nextDir.y;
      if (!isWallTile(targetCol, targetRow, false)) {
        p.x = center.x;
        p.y = center.y;
        p.dir = p.nextDir;
        p.facing = p.dir;
      }
    }

    // Move in current direction
    const step = p.speed * dt;
    if (p.dir !== DIRS.none) {
      const nextX = p.x + p.dir.x * step;
      const nextY = p.y + p.dir.y * step;
      const aheadCol = Math.floor((nextX + p.dir.x * (TILE * 0.44)) / TILE);
      const aheadRow = Math.floor((nextY + p.dir.y * (TILE * 0.44)) / TILE);

      if (!isWallTile(aheadCol, aheadRow, false)) {
        p.x = nextX;
        p.y = nextY;
        // Gently align perpendicular axis to lane center
        if (p.dir.x !== 0) p.y += (center.y - p.y) * Math.min(1, dt * 18);
        if (p.dir.y !== 0) p.x += (center.x - p.x) * Math.min(1, dt * 18);

        p.mouthPhase += dt * 15;
        p.hatBob += dt * 10;
      } else {
        p.x = center.x;
        p.y = center.y;
      }
    }

    // Horizontal tunnel wrap-around
    if (p.x < -TILE * 0.35) p.x = BASE_SIZE + TILE * 0.35;
    if (p.x > BASE_SIZE + TILE * 0.35) p.x = -TILE * 0.35;

    // Collectibles on current tile
    const curCol = Math.floor(p.x / TILE);
    const curRow = Math.floor(p.y / TILE);
    if (curRow >= 0 && curRow < ROWS && curCol >= 0 && curCol < COLS) {
      const cell = state.grid[curRow][curCol];
      if (cell === '.' || cell === 'M' || cell === 'P') {
        const cPos = tileCenter(curCol, curRow);
        if (Math.hypot(p.x - cPos.x, p.y - cPos.y) < TILE * 0.48) {
          state.grid[curRow][curCol] = ' ';
          state.pelletsRemaining -= 1;

          if (cell === '.') {
            addScore(SCORE_VALUES.berry, cPos.x, cPos.y, '#5CE1FF');
            spawnParticles(cPos.x, cPos.y, '#0099FF', 6, 55);
            audio.playBerryPop();
          } else if (cell === 'M') {
            addScore(SCORE_VALUES.mushroom, cPos.x, cPos.y, '#FF7597');
            spawnParticles(cPos.x, cPos.y, '#FF3B5C', 10, 75);
            audio.playMushroomPop();
          } else if (cell === 'P') {
            addScore(SCORE_VALUES.potion, cPos.x, cPos.y, '#D580FF');
            spawnParticles(cPos.x, cPos.y, '#B84DFF', 18, 110);
            activateMagicMode();
            audio.playPotionChime();
          }

          if (state.pelletsRemaining <= 0) {
            triggerLevelUp();
            return;
          }
        }
      }
    }

    // Bonus item pickup
    if (state.bonus.active) {
      const bPos = tileCenter(state.bonus.x, state.bonus.y);
      if (Math.hypot(p.x - bPos.x, p.y - bPos.y) < TILE * 0.65) {
        state.bonus.active = false;
        state.bonus.cooldown = 16 + Math.random() * 8;
        state.bonus.kind = state.bonus.kind === 'goldenBerry' ? 'cake' : 'goldenBerry';
        addScore(SCORE_VALUES.bonus, bPos.x, bPos.y, '#FFD700');
        spawnParticles(bPos.x, bPos.y, '#FFD700', 22, 120);
        audio.playBonusEat();
      }
    }

    // Freezer godis (Frysgodis) pickup — slows down all ghosts!
    if (state.freezer.active) {
      const fPos = tileCenter(state.freezer.x, state.freezer.y);
      if (Math.hypot(p.x - fPos.x, p.y - fPos.y) < TILE * 0.65) {
        state.freezer.active = false;
        state.freezer.cooldown = 14 + Math.random() * 9;
        state.freezeTimer = FREEZE_DURATION;
        freezeBanner.classList.remove('hidden');
        freezeTimerEl.textContent = `${state.freezeTimer.toFixed(1)}s`;
        addScore(SCORE_VALUES.freezer, fPos.x, fPos.y, '#7DF9FF');
        spawnPopup(fPos.x, fPos.y - 14, '❄️ FRYS!', '#7DF9FF', 13);
        spawnParticles(fPos.x, fPos.y, '#7DF9FF', 22, 115);
        audio.playFreezeChime();
      }
    }
  }

  function activateMagicMode() {
    state.magicTimer = Math.max(4.5, MAGIC_DURATION - (state.level - 1) * 0.35);
    state.villainCombo = 0;
    magicBanner.classList.remove('hidden');

    for (const v of state.villains) {
      if (v.status === 'active' || v.status === 'exiting') {
        v.frightened = true;
        // Classic arcade reverse on power-up
        if (v.status === 'active') {
          const rev = { x: -v.dir.x, y: -v.dir.y };
          const col = Math.floor(v.x / TILE);
          const row = Math.floor(v.y / TILE);
          if (!isWallTile(col + rev.x, row + rev.y, false)) {
            v.dir = DIR_LIST.find((d) => d.x === rev.x && d.y === rev.y) || v.dir;
            v.lastDecisionTile = '';
          }
        }
      }
    }
  }

  function chooseVillainDirection(v, col, row) {
    const allowGate = v.status === 'eaten' || v.status === 'exiting';
    const valid = [];

    for (const d of DIR_LIST) {
      if (isOpposite(d, v.dir)) continue;
      if (!isWallTile(col + d.x, row + d.y, allowGate)) {
        valid.push(d);
      }
    }

    if (valid.length === 0) {
      // Allow reverse only if completely boxed in
      for (const d of DIR_LIST) {
        if (!isWallTile(col + d.x, row + d.y, allowGate)) {
          valid.push(d);
        }
      }
    }
    if (valid.length === 0) return v.dir;
    if (valid.length === 1) return valid[0];

    // Eaten villains race straight back to Gargamel's Castle gate (10, 9)
    if (v.status === 'eaten') {
      return pickBestDir(valid, col, row, 10, 9, false);
    }

    // Frightened villains flee away from player with jitter
    const pCol = Math.floor(state.player.x / TILE);
    const pRow = Math.floor(state.player.y / TILE);
    if (v.frightened) {
      if (Math.random() < 0.35) {
        return valid[Math.floor(Math.random() * valid.length)];
      }
      return pickBestDir(valid, col, row, pCol, pRow, true);
    }

    // Periodically alternate scatter / chase waves (gentler on easy levels, more aggressive on hard)
    const waveCycle = state.elapsed % 24;
    const scatterWindow = Math.max(2.5, 7.2 - (state.level - 1) * 0.75);
    const isScatter = waveCycle < scatterWindow;

    let targetX = pCol;
    let targetY = pRow;

    if (v.ai === 'chaser') {
      // Gargamel: relentless direct chaser
      if (isScatter) {
        targetX = v.scatter.x;
        targetY = v.scatter.y;
      }
    } else if (v.ai === 'ambusher') {
      // Azrael: aims 4 tiles ahead of Smurf-Pac-Man
      if (isScatter) {
        targetX = v.scatter.x;
        targetY = v.scatter.y;
      } else {
        targetX = pCol + state.player.facing.x * 4;
        targetY = pRow + state.player.facing.y * 4;
      }
    } else if (v.ai === 'patroller') {
      // Gnap-Smurf 1: patrols scatter corner, chases aggressively when nearby
      const dist = Math.hypot(pCol - col, pRow - row);
      if (dist > 7) {
        targetX = v.scatter.x;
        targetY = v.scatter.y;
      }
    } else {
      // Shadow Imp: starts more random on easy levels, grows smarter on harder levels
      const randomChance = Math.max(0.35, 0.78 - (state.level - 1) * 0.06);
      if (Math.random() < randomChance) {
        return valid[Math.floor(Math.random() * valid.length)];
      }
    }

    return pickBestDir(valid, col, row, targetX, targetY, false);
  }

  function pickBestDir(candidates, col, row, targetX, targetY, maximize) {
    let best = candidates[0];
    let bestScore = maximize ? -Infinity : Infinity;
    for (const d of candidates) {
      const nx = col + d.x;
      const ny = row + d.y;
      const distSq = (nx - targetX) ** 2 + (ny - targetY) ** 2;
      if (maximize ? distSq > bestScore : distSq < bestScore) {
        bestScore = distSq;
        best = d;
      }
    }
    return best;
  }

  function updateVillains(dt) {
    const castleExit = tileCenter(10, 7);
    const castleCenter = tileCenter(10, 9);

    for (const v of state.villains) {
      v.animPhase += dt * 8;

      if (v.status === 'inCastle') {
        v.releaseTimer -= dt;
        // Gentle idle bob inside Gargamel's Castle
        const homePos = tileCenter(v.homeCol, v.homeRow);
        v.y = homePos.y + Math.sin(v.animPhase * 0.7) * 3;
        if (v.releaseTimer <= 0) {
          v.status = 'exiting';
        }
        continue;
      }

      if (v.status === 'exiting') {
        const exitSpeed = v.speed * 0.8 * (state.freezeTimer > 0 ? FREEZE_SPEED_MULTIPLIER : 1);
        // Align horizontally with gate col 10, then move up through gate to row 7
        if (Math.abs(v.x - castleExit.x) > 2) {
          v.x += Math.sign(castleExit.x - v.x) * Math.min(Math.abs(castleExit.x - v.x), exitSpeed * dt);
        } else {
          v.x = castleExit.x;
          v.y -= exitSpeed * dt;
          if (v.y <= castleExit.y) {
            v.y = castleExit.y;
            v.status = 'active';
            v.dir = Math.random() < 0.5 ? DIRS.left : DIRS.right;
            v.lastDecisionTile = '';
          }
        }
        continue;
      }

      // Determine movement speed
      let spd = v.speed;
      if (v.status === 'eaten') {
        spd = v.speed * 1.9;
      } else {
        if (v.frightened) {
          spd = v.speed * 0.6;
        }
        if (state.freezeTimer > 0) {
          spd = Math.min(spd, v.speed * FREEZE_SPEED_MULTIPLIER);
        }
      }

      const col = Math.floor(v.x / TILE);
      const row = Math.floor(v.y / TILE);
      const center = tileCenter(col, row);
      const distToCenter = Math.hypot(v.x - center.x, v.y - center.y);
      const tileKey = `${col},${row}`;

      // Check respawn arrival at Gargamel's Castle
      if (v.status === 'eaten' && Math.hypot(v.x - castleCenter.x, v.y - castleCenter.y) < TILE * 0.55) {
        v.x = castleCenter.x;
        v.y = castleCenter.y;
        v.frightened = false;
        v.status = 'exiting';
        v.lastDecisionTile = '';
        spawnParticles(castleCenter.x, castleCenter.y, '#B84DFF', 10, 70);
        continue;
      }

      // Make turning decision at tile center
      const snapDist = Math.max(3.5, spd * dt * 1.2);
      if (distToCenter <= snapDist && v.lastDecisionTile !== tileKey) {
        v.x = center.x;
        v.y = center.y;
        v.dir = chooseVillainDirection(v, col, row);
        v.lastDecisionTile = tileKey;
      }

      // Advance villain
      const step = spd * dt;
      const nextX = v.x + v.dir.x * step;
      const nextY = v.y + v.dir.y * step;
      const allowGate = v.status === 'eaten';
      const aheadCol = Math.floor((nextX + v.dir.x * (TILE * 0.42)) / TILE);
      const aheadRow = Math.floor((nextY + v.dir.y * (TILE * 0.42)) / TILE);

      if (!isWallTile(aheadCol, aheadRow, allowGate)) {
        v.x = nextX;
        v.y = nextY;
      } else {
        v.x = center.x;
        v.y = center.y;
        v.dir = chooseVillainDirection(v, col, row);
        v.lastDecisionTile = tileKey;
      }

      // Horizontal tunnel wrap
      if (v.x < -TILE * 0.35) v.x = BASE_SIZE + TILE * 0.35;
      if (v.x > BASE_SIZE + TILE * 0.35) v.x = -TILE * 0.35;

      // Player collision check
      const distToPlayer = Math.hypot(v.x - state.player.x, v.y - state.player.y);
      if (distToPlayer < TILE * 0.68) {
        if (v.frightened && v.status === 'active') {
          // Catch panicked villain! 200 -> 400 -> 800 -> 1600
          v.status = 'eaten';
          v.frightened = false;
          const pts = SCORE_VALUES.villainBase * Math.pow(2, Math.min(state.villainCombo, 3));
          state.villainCombo += 1;
          addScore(pts, v.x, v.y, '#00FF88');
          spawnParticles(v.x, v.y, '#5CE1FF', 16, 115);
          audio.playVillainEat(state.villainCombo);
        } else if (v.status === 'active' && !v.frightened) {
          triggerLifeLost();
          return;
        }
      }
    }
  }

  function pickRandomOpenTile() {
    const candidates = [];
    const pCol = state.player ? Math.floor(state.player.x / TILE) : -1;
    const pRow = state.player ? Math.floor(state.player.y / TILE) : -1;

    for (let r = 1; r < ROWS - 1; r++) {
      for (let c = 1; c < COLS - 1; c++) {
        // Exclude Gargamel's Castle interior & gate area (cols 8..12, rows 8..11)
        if (c >= 8 && c <= 12 && r >= 8 && r <= 11) continue;
        // Exclude outer tunnel wings
        if (r === 9 && (c <= 2 || c >= COLS - 3)) continue;
        if (isWallTile(c, r, false)) continue;
        // Avoid spawning right on top of the player or active bonus
        if (Math.hypot(c - pCol, r - pRow) < 3) continue;
        if (state.bonus.active && c === state.bonus.x && r === state.bonus.y) continue;
        candidates.push({ x: c, y: r });
      }
    }

    if (candidates.length === 0) return { x: 10, y: 12 };
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  function updateFreezer(dt) {
    if (state.freezer.active) {
      state.freezer.timer -= dt;
      if (state.freezer.timer <= 0) {
        state.freezer.active = false;
        state.freezer.cooldown = 13 + Math.random() * 9;
      }
    } else {
      state.freezer.cooldown -= dt;
      if (state.freezer.cooldown <= 0) {
        const spot = pickRandomOpenTile();
        state.freezer.x = spot.x;
        state.freezer.y = spot.y;
        state.freezer.active = true;
        state.freezer.timer = FREEZER_ITEM_DURATION;
        const pos = tileCenter(spot.x, spot.y);
        spawnParticles(pos.x, pos.y, '#7DF9FF', 14, 75);
        audio.playFreezeSpawn();
      }
    }
  }

  function updateBonus(dt) {
    if (state.bonus.active) {
      state.bonus.timer -= dt;
      if (state.bonus.timer <= 0) {
        state.bonus.active = false;
        state.bonus.cooldown = 15 + Math.random() * 7;
        state.bonus.kind = state.bonus.kind === 'goldenBerry' ? 'cake' : 'goldenBerry';
      }
    } else {
      state.bonus.cooldown -= dt;
      if (state.bonus.cooldown <= 0) {
        state.bonus.active = true;
        state.bonus.timer = BONUS_DURATION;
        const pos = tileCenter(state.bonus.x, state.bonus.y);
        spawnParticles(pos.x, pos.y, '#FFD700', 14, 80);
        audio.playBonusSpawn();
      }
    }
  }

  function updateAmbient(dt) {
    // Fireflies
    for (const f of state.fireflies) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.phase += f.speed * dt;
      if (f.x < 0) f.x = BASE_SIZE;
      if (f.x > BASE_SIZE) f.x = 0;
      if (f.y < 0) f.y = BASE_SIZE;
      if (f.y > BASE_SIZE) f.y = 0;
    }

    // Floating score popups
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const p = state.popups[i];
      p.life -= dt;
      p.y -= 28 * dt;
      if (p.life <= 0) state.popups.splice(i, 1);
    }

    // Particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
  }

  function update(dt) {
    state.elapsed += dt;
    updateAmbient(dt);

    if (state.mode === 'playing') {
      if (state.levelToastTimer > 0) {
        state.levelToastTimer -= dt;
        if (state.levelToastTimer <= 0) {
          state.levelToastTimer = 0;
          levelToast.classList.add('hidden');
        }
      }

      if (state.magicTimer > 0) {
        state.magicTimer -= dt;
        magicTimerEl.textContent = `${Math.max(0, state.magicTimer).toFixed(1)}s`;
        if (state.magicTimer <= 0) {
          state.magicTimer = 0;
          magicBanner.classList.add('hidden');
          for (const v of state.villains) {
            v.frightened = false;
          }
        }
      }

      if (state.freezeTimer > 0) {
        state.freezeTimer -= dt;
        freezeTimerEl.textContent = `${Math.max(0, state.freezeTimer).toFixed(1)}s`;
        if (state.freezeTimer <= 0) {
          state.freezeTimer = 0;
          freezeBanner.classList.add('hidden');
        }
      }

      updateBonus(dt);
      updateFreezer(dt);
      updatePlayer(dt);
      if (state.mode === 'playing') {
        updateVillains(dt);
      }
    } else if (state.mode === 'dying') {
      state.modeTimer -= dt;
      state.player.deathProgress = Math.min(1, 1 - state.modeTimer / 1.25);
      if (state.modeTimer <= 0) {
        state.lives -= 1;
        updateHUD();
        if (state.lives <= 0) {
          triggerGameOver();
        } else {
          resetPositions();
          state.mode = 'playing';
        }
      }
    } else if (state.mode === 'levelup') {
      state.modeTimer -= dt;
      if (state.modeTimer <= 0) {
        levelBanner.classList.add('hidden');
        initGrid();
        resetPositions();
        state.bonus.active = false;
        state.bonus.cooldown = 10;
        state.freezer.active = false;
        state.freezer.cooldown = 9 + Math.random() * 6;
        state.mode = 'playing';
      }
    }
  }

  // =========================================================================
  // 9. CANVAS RENDERING (TWILIGHT FOREST, SPRITES & GLOW)
  // =========================================================================
  function drawBackground() {
    ctx.fillStyle = '#06141B';
    ctx.fillRect(0, 0, BASE_SIZE, BASE_SIZE);

    // Subtle twilight forest floor glow patches
    const grad = ctx.createRadialGradient(
      BASE_SIZE * 0.5,
      BASE_SIZE * 0.48,
      40,
      BASE_SIZE * 0.5,
      BASE_SIZE * 0.5,
      BASE_SIZE * 0.65
    );
    grad.addColorStop(0, 'rgba(0, 153, 255, 0.07)');
    grad.addColorStop(0.55, 'rgba(0, 255, 136, 0.035)');
    grad.addColorStop(1, 'rgba(6, 20, 27, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, BASE_SIZE, BASE_SIZE);

    // Drifting forest fireflies
    for (const f of state.fireflies) {
      const alpha = 0.22 + 0.55 * (0.5 + 0.5 * Math.sin(f.phase));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = f.color;
      ctx.shadowColor = f.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawMushroomHouse(x, y) {
    const cx = x + TILE * 0.5;
    const cy = y + TILE * 0.54;

    ctx.save();
    // Cozy emerald mossy base
    ctx.fillStyle = '#092B24';
    drawRoundedRect(x + 2, y + 2, TILE - 4, TILE - 4, 6);
    ctx.fill();
    ctx.strokeStyle = '#00FF88';
    ctx.lineWidth = 1.2;
    ctx.shadowColor = '#00FF88';
    ctx.shadowBlur = 7;
    ctx.stroke();

    // Cream mushroom stem
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#F5EAD6';
    drawRoundedRect(cx - 6.5, cy - 1, 13, 11, 3);
    ctx.fill();

    // Glowing lantern-gold round window/door
    ctx.fillStyle = '#FFD700';
    ctx.shadowColor = '#FFD700';
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(cx, cy + 4.5, 2.7, 0, Math.PI * 2);
    ctx.fill();

    // Red-and-white spotted roof cap
    ctx.shadowColor = '#FF3B5C';
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#E62E4D';
    ctx.beginPath();
    ctx.arc(cx, cy - 1, 11.2, Math.PI, 0, false);
    ctx.quadraticCurveTo(cx + 11.2, cy + 1.5, cx, cy + 1.5);
    ctx.quadraticCurveTo(cx - 11.2, cy + 1.5, cx - 11.2, cy - 1);
    ctx.fill();

    // White spots
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx - 5.2, cy - 5, 2.1, 0, Math.PI * 2);
    ctx.arc(cx + 4.5, cy - 6.2, 1.9, 0, Math.PI * 2);
    ctx.arc(cx + 0.5, cy - 8.5, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawCastleWall(x, y, c, r) {
    ctx.save();
    // Dark stone-and-brick block for Gargamel's Castle
    ctx.fillStyle = '#1D2230';
    ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);

    // Brick mortar lines
    ctx.strokeStyle = '#3B4563';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x + 1.5, y + 1.5, TILE - 3, TILE - 3);
    ctx.beginPath();
    ctx.moveTo(x + 2, y + TILE * 0.5);
    ctx.lineTo(x + TILE - 2, y + TILE * 0.5);
    ctx.moveTo(x + TILE * 0.5, y + 2);
    ctx.lineTo(x + TILE * 0.5, y + TILE * 0.5);
    ctx.moveTo(x + TILE * 0.25, y + TILE * 0.5);
    ctx.lineTo(x + TILE * 0.25, y + TILE - 2);
    ctx.moveTo(x + TILE * 0.75, y + TILE * 0.5);
    ctx.lineTo(x + TILE * 0.75, y + TILE - 2);
    ctx.stroke();

    // Subtle purple arcane edge glow on outer faces
    ctx.strokeStyle = 'rgba(184, 77, 255, 0.72)';
    ctx.shadowColor = '#B84DFF';
    ctx.shadowBlur = 6;
    ctx.lineWidth = 1.6;
    if (r === 8) {
      ctx.beginPath();
      ctx.moveTo(x + 1, y + 1);
      ctx.lineTo(x + TILE - 1, y + 1);
      ctx.stroke();
    }
    if (r === 11) {
      ctx.beginPath();
      ctx.moveTo(x + 1, y + TILE - 1);
      ctx.lineTo(x + TILE - 1, y + TILE - 1);
      ctx.stroke();
    }
    if (c === 8) {
      ctx.beginPath();
      ctx.moveTo(x + 1, y + 1);
      ctx.lineTo(x + 1, y + TILE - 1);
      ctx.stroke();
    }
    if (c === 12) {
      ctx.beginPath();
      ctx.moveTo(x + TILE - 1, y + 1);
      ctx.lineTo(x + TILE - 1, y + TILE - 1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMaze() {
    // 1. Forest Neon Walls
    ctx.save();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = state.grid[r][c];
        const x = c * TILE;
        const y = r * TILE;

        if (ch === '#') {
          ctx.fillStyle = '#0A263A';
          drawRoundedRect(x + 2, y + 2, TILE - 4, TILE - 4, 6);
          ctx.fill();

          ctx.strokeStyle = '#0099FF';
          ctx.lineWidth = 1.8;
          ctx.shadowColor = '#0099FF';
          ctx.shadowBlur = 9;
          ctx.stroke();
          ctx.shadowBlur = 0;
        } else if (ch === 'H') {
          drawMushroomHouse(x, y);
        } else if (ch === 'C') {
          drawCastleWall(x, y, c, r);
        } else if (ch === 'G') {
          // Gargamel's Castle magical gate
          ctx.save();
          ctx.strokeStyle = '#FFD700';
          ctx.shadowColor = '#FFD700';
          ctx.shadowBlur = 10;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(x + 2, y + TILE * 0.5);
          ctx.lineTo(x + TILE - 2, y + TILE * 0.5);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    ctx.restore();

    // 2. Twisting Emerald Vines on select walls
    ctx.save();
    ctx.strokeStyle = '#00FF88';
    ctx.shadowColor = '#00FF88';
    ctx.shadowBlur = 6;
    ctx.lineWidth = 1.4;
    for (const v of state.vines) {
      const x = v.c * TILE;
      const y = v.r * TILE;
      ctx.beginPath();
      ctx.moveTo(x + 5, y + TILE - 5);
      ctx.bezierCurveTo(
        x + 9,
        y + TILE * 0.5,
        x + TILE - 9,
        y + TILE * 0.45,
        x + TILE - 5,
        y + 5
      );
      ctx.stroke();

      // Tiny glowing moss leaf
      ctx.fillStyle = '#00FF88';
      ctx.beginPath();
      ctx.ellipse(x + TILE * 0.52, y + TILE * 0.48, 3, 1.5, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Castle interior label
    ctx.save();
    ctx.fillStyle = 'rgba(184, 77, 255, 0.25)';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GARGAMEL', 10.5 * TILE, 10.75 * TILE);
    ctx.restore();
  }

  function drawCollectibles() {
    const pulse = 0.5 + 0.5 * Math.sin(state.elapsed * 5.2);

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = state.grid[r][c];
        if (ch !== '.' && ch !== 'M' && ch !== 'P') continue;
        const pos = tileCenter(c, r);

        if (ch === '.') {
          // Smurfbär (Blue Smurfberry) — 10 pts
          ctx.save();
          ctx.fillStyle = '#1DB4FF';
          ctx.shadowColor = '#0099FF';
          ctx.shadowBlur = 7;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y + 0.8, 3.8, 0, Math.PI * 2);
          ctx.fill();

          // Specular shine
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#D9F4FF';
          ctx.beginPath();
          ctx.arc(pos.x - 1.2, pos.y - 0.4, 1.1, 0, Math.PI * 2);
          ctx.fill();

          // Tiny emerald leaf
          ctx.fillStyle = '#00FF88';
          ctx.beginPath();
          ctx.ellipse(pos.x + 1.2, pos.y - 3.2, 2.2, 1.1, -0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (ch === 'M') {
          // Små Svamp (Mini Red-Spotted Mushroom) — 50 pts
          ctx.save();
          // Stem
          ctx.fillStyle = '#F7ECDA';
          drawRoundedRect(pos.x - 3, pos.y + 0.5, 6, 6.2, 2);
          ctx.fill();

          // Red cap
          ctx.fillStyle = '#FF3559';
          ctx.shadowColor = '#FF3559';
          ctx.shadowBlur = 8 + pulse * 4;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y + 1, 7.2, Math.PI, 0, false);
          ctx.closePath();
          ctx.fill();

          // White spots
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(pos.x - 3, pos.y - 2.2, 1.3, 0, Math.PI * 2);
          ctx.arc(pos.x + 2.8, pos.y - 2.6, 1.2, 0, Math.PI * 2);
          ctx.arc(pos.x, pos.y - 4.6, 1.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (ch === 'P') {
          // Gammelsmurfs Trolldryck (Glowing Magic Potion Flask) — 100 pts
          const bob = Math.sin(state.elapsed * 4.5 + c + r) * 1.6;
          ctx.save();
          ctx.translate(pos.x, pos.y + bob);

          // Glowing aura ring
          ctx.strokeStyle = `rgba(184, 77, 255, ${0.35 + pulse * 0.45})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 1, 10 + pulse * 2.5, 0, Math.PI * 2);
          ctx.stroke();

          // Flask bulb
          const flaskGrad = ctx.createRadialGradient(-2, 1, 1, 0, 2, 8);
          flaskGrad.addColorStop(0, '#A8F5FF');
          flaskGrad.addColorStop(0.55, '#B84DFF');
          flaskGrad.addColorStop(1, '#5A189A');
          ctx.fillStyle = flaskGrad;
          ctx.shadowColor = '#B84DFF';
          ctx.shadowBlur = 13;
          ctx.beginPath();
          ctx.arc(0, 3, 6.8, 0, Math.PI * 2);
          ctx.fill();

          // Flask neck
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#CFEFFF';
          ctx.fillRect(-2.4, -6.5, 4.8, 4.5);

          // Cork stopper
          ctx.fillStyle = '#D99B52';
          ctx.fillRect(-2.8, -8.5, 5.6, 2.5);

          // Sparkling highlight
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(-2.3, 1.3, 1.7, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Bonus Item: Golden Smurfberry or Smurfette's Cake (300 pts)
    if (state.bonus.active) {
      const bPos = tileCenter(state.bonus.x, state.bonus.y);
      const bob = Math.sin(state.elapsed * 6) * 2.2;
      const blink = state.bonus.timer < 2.2 && Math.floor(state.elapsed * 10) % 2 === 0;
      if (!blink) {
        ctx.save();
        ctx.translate(bPos.x, bPos.y + bob);

        // Shimmering halo
        ctx.strokeStyle = 'rgba(255, 215, 0, 0.7)';
        ctx.shadowColor = '#FFD700';
        ctx.shadowBlur = 14;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 11.5 + pulse * 2, 0, Math.PI * 2);
        ctx.stroke();

        if (state.bonus.kind === 'goldenBerry') {
          // Golden Smurfberry
          const g = ctx.createRadialGradient(-2, -2, 1, 0, 0, 8.5);
          g.addColorStop(0, '#FFFAD1');
          g.addColorStop(0.5, '#FFD700');
          g.addColorStop(1, '#CC8800');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 1.5, 7.8, 0, Math.PI * 2);
          ctx.fill();

          ctx.shadowBlur = 0;
          ctx.fillStyle = '#00FF88';
          ctx.beginPath();
          ctx.ellipse(-3, -6.5, 3.6, 1.8, -0.45, 0, Math.PI * 2);
          ctx.ellipse(3, -6.5, 3.6, 1.8, 0.45, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Smurfette's Frosted Cake
          ctx.shadowBlur = 10;
          ctx.fillStyle = '#FFB7D5';
          drawRoundedRect(-8.5, -2, 17, 10, 3);
          ctx.fill();

          // White frosting wave
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#FFFFFF';
          drawRoundedRect(-9, -4.5, 18, 4.5, 2.2);
          ctx.fill();

          // Golden berry topper
          ctx.fillStyle = '#FFD700';
          ctx.beginPath();
          ctx.arc(0, -6.8, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Freezer Godis (Frysgodis): icy wrapped candy that slows down ghosts
    if (state.freezer.active) {
      const fPos = tileCenter(state.freezer.x, state.freezer.y);
      const bob = Math.sin(state.elapsed * 5.5) * 2.0;
      const blink = state.freezer.timer < 2.2 && Math.floor(state.elapsed * 10) % 2 === 0;
      if (!blink) {
        ctx.save();
        ctx.translate(fPos.x, fPos.y + bob);

        // Shimmering frost halo
        ctx.strokeStyle = 'rgba(125, 249, 255, 0.78)';
        ctx.shadowColor = '#7DF9FF';
        ctx.shadowBlur = 14;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 11 + pulse * 2.2, 0, Math.PI * 2);
        ctx.stroke();

        // Rotate candy slightly for playful arcade look
        ctx.rotate(-0.28);

        // Candy wrapper twists (left & right)
        ctx.fillStyle = '#CFFBFF';
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(-11.5, -4.5);
        ctx.lineTo(-10.2, 0);
        ctx.lineTo(-11.5, 4.5);
        ctx.closePath();
        ctx.moveTo(6, 0);
        ctx.lineTo(11.5, -4.5);
        ctx.lineTo(10.2, 0);
        ctx.lineTo(11.5, 4.5);
        ctx.closePath();
        ctx.fill();

        // Icy candy center
        const candyGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 7.5);
        candyGrad.addColorStop(0, '#FFFFFF');
        candyGrad.addColorStop(0.45, '#7DF9FF');
        candyGrad.addColorStop(1, '#0099FF');
        ctx.fillStyle = candyGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, 7.2, 5.2, 0, 0, Math.PI * 2);
        ctx.fill();

        // Frost swirl / snowflake sparkle inside candy
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-3.2, 0);
        ctx.lineTo(3.2, 0);
        ctx.moveTo(0, -3.2);
        ctx.lineTo(0, 3.2);
        ctx.moveTo(-2.2, -2.2);
        ctx.lineTo(2.2, 2.2);
        ctx.moveTo(-2.2, 2.2);
        ctx.lineTo(2.2, -2.2);
        ctx.stroke();

        ctx.restore();
      }
    }
  }

  function drawPlayer() {
    const p = state.player;
    if (!p) return;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Dying shrink animation
    if (state.mode === 'dying') {
      const s = Math.max(0.05, 1 - p.deathProgress);
      ctx.scale(s, s);
      ctx.rotate(p.deathProgress * Math.PI * 3);
    }

    // Smurf Magic Mode sparkling aura
    if (state.magicTimer > 0 && state.mode !== 'dying') {
      const auraR = 16 + Math.sin(state.elapsed * 12) * 2.2;
      ctx.save();
      ctx.strokeStyle = '#5CE1FF';
      ctx.shadowColor = '#0099FF';
      ctx.shadowBlur = 16;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.stroke();

      // Orbiting sparkles
      for (let i = 0; i < 4; i++) {
        const ang = state.elapsed * 5 + (i * Math.PI) / 2;
        ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#FFD700';
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * auraR, Math.sin(ang) * auraR, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Body orientation
    let bodyAngle = 0;
    if (p.facing === DIRS.left) bodyAngle = Math.PI;
    else if (p.facing === DIRS.up) bodyAngle = -Math.PI / 2;
    else if (p.facing === DIRS.down) bodyAngle = Math.PI / 2;

    const mouthOpen =
      state.mode === 'dying'
        ? 0.25 + p.deathProgress * 1.2
        : 0.14 + Math.abs(Math.sin(p.mouthPhase)) * 0.42;

    // Classic Pac-Man golden yellow chomping body
    ctx.save();
    ctx.rotate(bodyAngle);
    ctx.fillStyle = '#FFD92E';
    ctx.shadowColor = state.magicTimer > 0 ? '#0099FF' : '#FFD700';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 11.2, mouthOpen, Math.PI * 2 - mouthOpen);
    ctx.closePath();
    ctx.fill();

    // Expressive eye
    ctx.shadowBlur = 0;
    const eyeY = p.facing === DIRS.left ? 4.2 : -4.2;
    ctx.fillStyle = '#091C27';
    ctx.beginPath();
    ctx.arc(2.5, eyeY, 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Iconic Smurf Phrygian Cap (bends & bounces dynamically with direction!)
    ctx.save();
    const bobY = Math.sin(p.hatBob) * 1.4;
    const leanX = -p.facing.x * 3.5; // bends opposite to movement
    const leanY = -p.facing.y * 1.5;
    const flip = p.facing === DIRS.left ? -1 : 1;

    ctx.translate(0, -8.8 + bobY);
    ctx.scale(flip, 1);

    const hatColor = state.papaHat ? '#FF3355' : '#F6FBFF';
    const hatStroke = state.papaHat ? '#FFD700' : '#0099FF';

    ctx.fillStyle = hatColor;
    ctx.strokeStyle = hatStroke;
    ctx.lineWidth = 1.4;
    ctx.shadowColor = hatStroke;
    ctx.shadowBlur = 8;

    ctx.beginPath();
    ctx.moveTo(-8.5, 3.2);
    ctx.quadraticCurveTo(-8.8, -5.5, -1.5 + leanX * 0.25 * flip, -9.2 + leanY);
    ctx.quadraticCurveTo(6.5 + leanX * 0.4 * flip, -11.5 + leanY, 8.2, -5.0 + leanY);
    ctx.quadraticCurveTo(9.2, -2.5, 5.2, -1.5);
    ctx.quadraticCurveTo(7.2, 0.8, 8.5, 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Brim crease highlight
    ctx.shadowBlur = 0;
    ctx.strokeStyle = state.papaHat ? 'rgba(255,255,255,0.45)' : 'rgba(0,153,255,0.35)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-7, 2.2);
    ctx.quadraticCurveTo(0, 0.2, 7, 2.2);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function drawVillains() {
    for (const v of state.villains) {
      ctx.save();
      ctx.translate(v.x, v.y);
      const bob = Math.sin(v.animPhase) * 1.2;

      if (v.status === 'eaten') {
        // Scurrying glowing eyes racing back to Gargamel's Castle
        drawVillainEyes(v.dir, '#FFFFFF', '#0099FF');
        ctx.restore();
        continue;
      }

      if (v.frightened) {
        // Panicked pale villain during Smurf Magic Mode
        const flashing = state.magicTimer < 2.2 && Math.floor(state.elapsed * 10) % 2 === 0;
        const bodyColor = flashing ? '#FFFFFF' : '#7FD8FF';
        const strokeColor = flashing ? '#0099FF' : '#EAF7FF';

        ctx.translate(0, bob);
        ctx.fillStyle = bodyColor;
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.5;
        ctx.shadowColor = '#5CE1FF';
        ctx.shadowBlur = 12;

        ctx.beginPath();
        ctx.arc(0, -2, 10.5, Math.PI, 0, false);
        ctx.lineTo(10.5, 9.5);
        ctx.lineTo(5.5, 6.5);
        ctx.lineTo(0, 9.5);
        ctx.lineTo(-5.5, 6.5);
        ctx.lineTo(-10.5, 9.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Wide panicked eyes & zig-zag mouth
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#082032';
        ctx.beginPath();
        ctx.arc(-3.6, -2.5, 2.1, 0, Math.PI * 2);
        ctx.arc(3.6, -2.5, 2.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#082032';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-6, 3.8);
        ctx.lineTo(-3, 2.0);
        ctx.lineTo(0, 4.0);
        ctx.lineTo(3, 2.0);
        ctx.lineTo(6, 3.8);
        ctx.stroke();

        ctx.restore();
        continue;
      }

      ctx.translate(0, bob);

      if (v.id === 'gargamel') {
        drawGargamel(v.dir);
      } else if (v.id === 'azrael') {
        drawAzrael(v.dir);
      } else if (v.id === 'gnap1') {
        drawGnapSmurf(v.dir, '#9D4EDD', '#6A1B9A');
      } else {
        drawGnapSmurf(v.dir, '#4C1D95', '#FF3B9A');
      }

      // Icy frost aura when slowed by Frysgodis
      if (state.freezeTimer > 0) {
        const frostFlash = state.freezeTimer < 1.8 && Math.floor(state.elapsed * 10) % 2 === 0;
        if (!frostFlash) {
          ctx.save();
          ctx.strokeStyle = 'rgba(125, 249, 255, 0.85)';
          ctx.fillStyle = 'rgba(125, 249, 255, 0.16)';
          ctx.shadowColor = '#7DF9FF';
          ctx.shadowBlur = 10;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, 12.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.restore();
    }
  }

  function drawVillainEyes(dir, sclera, pupil) {
    const ox = dir.x * 1.4;
    const oy = dir.y * 1.4;
    ctx.fillStyle = sclera;
    ctx.beginPath();
    ctx.arc(-3.6, -2.5, 2.7, 0, Math.PI * 2);
    ctx.arc(3.6, -2.5, 2.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pupil;
    ctx.beginPath();
    ctx.arc(-3.6 + ox, -2.5 + oy, 1.4, 0, Math.PI * 2);
    ctx.arc(3.6 + ox, -2.5 + oy, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawGargamel(dir) {
    // Dark wizard robe
    ctx.fillStyle = '#1E2433';
    ctx.strokeStyle = '#7084B0';
    ctx.lineWidth = 1.3;
    ctx.shadowColor = '#4E5D82';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(-10, 10.5);
    ctx.lineTo(-8, -1);
    ctx.lineTo(8, -1);
    ctx.lineTo(10, 10.5);
    ctx.lineTo(5, 8.2);
    ctx.lineTo(0, 10.8);
    ctx.lineTo(-5, 8.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Pale balding head
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#E8C5A8';
    ctx.beginPath();
    ctx.arc(0, -4.2, 7.6, 0, Math.PI * 2);
    ctx.fill();

    // Scruffy black hair tufts on both sides
    ctx.fillStyle = '#0D111A';
    ctx.beginPath();
    ctx.arc(-7.8, -4.5, 3.2, 0, Math.PI * 2);
    ctx.arc(7.8, -4.5, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    drawVillainEyes(dir, '#FFFFFF', '#111111');

    // Angry furrowed eyebrows
    ctx.strokeStyle = '#0D111A';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-6.5, -6.2);
    ctx.lineTo(-1.2, -4.2);
    ctx.moveTo(6.5, -6.2);
    ctx.lineTo(1.2, -4.2);
    ctx.stroke();

    // Hooked nose
    ctx.fillStyle = '#D9A989';
    ctx.strokeStyle = '#7A543E';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -2.5);
    ctx.quadraticCurveTo(3.5, 0.5, 0.5, 2.8);
    ctx.quadraticCurveTo(-2.0, 1.5, 0, -2.5);
    ctx.fill();
    ctx.stroke();
  }

  function drawAzrael(dir) {
    // Orange tabby cat body & head
    ctx.fillStyle = '#FF8C24';
    ctx.strokeStyle = '#FFD180';
    ctx.lineWidth = 1.2;
    ctx.shadowColor = '#FF7A00';
    ctx.shadowBlur = 10;

    // Ears (right ear has Azrael's signature notch!)
    ctx.beginPath();
    // Left ear
    ctx.moveTo(-8.5, -4);
    ctx.lineTo(-10.2, -12.5);
    ctx.lineTo(-3, -8.5);
    // Right ear with notch
    ctx.moveTo(3, -8.5);
    ctx.lineTo(9.5, -12.2);
    ctx.lineTo(8.0, -8.6);
    ctx.lineTo(10.0, -7.8);
    ctx.lineTo(8.5, -4);
    ctx.fill();

    // Round tabby face/body
    ctx.beginPath();
    ctx.arc(0, 0.5, 9.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tabby forehead stripes
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#A84200';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-2.5, -8.5);
    ctx.lineTo(-1.8, -5.5);
    ctx.moveTo(0, -9);
    ctx.lineTo(0, -5.2);
    ctx.moveTo(2.5, -8.5);
    ctx.lineTo(1.8, -5.5);
    ctx.stroke();

    // Yellow-green cat eyes
    drawVillainEyes(dir, '#D8FF4D', '#101810');

    // Pink nose & whiskers
    ctx.fillStyle = '#FF5D8F';
    ctx.beginPath();
    ctx.moveTo(-2, 1.2);
    ctx.lineTo(2, 1.2);
    ctx.lineTo(0, 3.2);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#FFF0D6';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-4, 2.5);
    ctx.lineTo(-10, 1.5);
    ctx.moveTo(-4, 4.0);
    ctx.lineTo(-9.5, 4.8);
    ctx.moveTo(4, 2.5);
    ctx.lineTo(10, 1.5);
    ctx.moveTo(4, 4.0);
    ctx.lineTo(9.5, 4.8);
    ctx.stroke();
  }

  function drawGnapSmurf(dir, bodyHex, accentHex) {
    // Evil Purple Smurf (Gnap-smurf) / Shadow Imp
    ctx.fillStyle = bodyHex;
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 1.4;
    ctx.shadowColor = bodyHex;
    ctx.shadowBlur = 11;

    ctx.beginPath();
    ctx.arc(0, 0.5, 9.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crooked purple/shadow Smurf hat
    ctx.shadowBlur = 0;
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.moveTo(-8.2, -5.5);
    ctx.quadraticCurveTo(-5, -13.5, 3, -12);
    ctx.quadraticCurveTo(9, -10.5, 7.5, -5.5);
    ctx.closePath();
    ctx.fill();

    // Wild glowing eyes
    drawVillainEyes(dir, '#FFF0FF', '#240046');

    // Tiny biting fangs ("GNAP!")
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(-4.5, 4.0);
    ctx.lineTo(-2.5, 7.2);
    ctx.lineTo(-0.8, 4.0);
    ctx.moveTo(0.8, 4.0);
    ctx.lineTo(2.5, 7.2);
    ctx.lineTo(4.5, 4.0);
    ctx.fill();
  }

  function drawEffects() {
    // Particles
    for (const pt of state.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.shadowColor = pt.color;
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating score popups
    for (const p of state.popups) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${p.size}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = p.color;
      ctx.shadowColor = '#000000';
      ctx.shadowBlur = 6;
      ctx.fillText(p.text, p.x, p.y);
      ctx.restore();
    }
  }

  function render() {
    drawBackground();
    drawMaze();
    drawCollectibles();
    drawPlayer();
    drawVillains();
    drawEffects();
  }

  // =========================================================================
  // 10. RESPONSIVE HIGH-DPI CANVAS SCALING
  // =========================================================================
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const scaleX = canvas.width / BASE_SIZE;
    const scaleY = canvas.height / BASE_SIZE;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  }

  // =========================================================================
  // 11. INPUT HANDLING (KEYBOARD, TOUCH SWIPE, D-PAD, BUTTONS)
  // =========================================================================
  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
      e.preventDefault();
    }

    if (key === 'm') {
      audio.toggleMute();
      updateMuteUI();
      return;
    }

    if (key === 'p' || key === ' ') {
      if (state.mode === 'playing' || state.mode === 'paused') {
        togglePause();
      } else if (state.mode === 'start' || state.mode === 'gameover') {
        startNewGame();
      }
      return;
    }

    if (key === 'enter' && (state.mode === 'start' || state.mode === 'gameover')) {
      startNewGame();
      return;
    }

    if (key === 'arrowup' || key === 'w') queueDirection(DIRS.up);
    else if (key === 'arrowdown' || key === 's') queueDirection(DIRS.down);
    else if (key === 'arrowleft' || key === 'a') queueDirection(DIRS.left);
    else if (key === 'arrowright' || key === 'd') queueDirection(DIRS.right);
  });

  // Touch swipe on game stage (instant queuing on slide + continuous steering)
  const stageWrapper = document.getElementById('stageWrapper');
  const swipeTarget = stageWrapper || canvas;
  let touchStartX = 0;
  let touchStartY = 0;
  let touchActive = false;
  let swipeTriggered = false;

  function applySwipeDirection(dx, dy) {
    if (Math.abs(dx) > Math.abs(dy)) {
      queueDirection(dx > 0 ? DIRS.right : DIRS.left);
    } else {
      queueDirection(dy > 0 ? DIRS.down : DIRS.up);
    }
  }

  swipeTarget.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 0) return;
      if (e.target && e.target.closest('button, .modal-overlay')) return;
      audio.ensureContext();
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchActive = true;
      swipeTriggered = false;
    },
    { passive: true }
  );

  swipeTarget.addEventListener(
    'touchmove',
    (e) => {
      if (!touchActive || e.touches.length === 0) return;
      if (state.mode === 'playing') {
        e.preventDefault();
      }
      const curX = e.touches[0].clientX;
      const curY = e.touches[0].clientY;
      const dx = curX - touchStartX;
      const dy = curY - touchStartY;

      if (Math.hypot(dx, dy) >= 16) {
        applySwipeDirection(dx, dy);
        // Anchor to current point so continuous slides queue new turns without lifting finger
        touchStartX = curX;
        touchStartY = curY;
        swipeTriggered = true;
      }
    },
    { passive: false }
  );

  swipeTarget.addEventListener(
    'touchend',
    (e) => {
      if (!touchActive) return;
      if (!swipeTriggered && e.changedTouches.length > 0) {
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.hypot(dx, dy) >= 12) {
          applySwipeDirection(dx, dy);
        }
      }
      touchActive = false;
      swipeTriggered = false;
    },
    { passive: true }
  );

  swipeTarget.addEventListener(
    'touchcancel',
    () => {
      touchActive = false;
      swipeTriggered = false;
    },
    { passive: true }
  );

  // Mobile D-Pad buttons
  document.querySelectorAll('.dpad-btn').forEach((btn) => {
    const dirName = btn.getAttribute('data-dir');
    const handler = (e) => {
      e.preventDefault();
      audio.ensureContext();
      if (DIRS[dirName]) queueDirection(DIRS[dirName]);
    };
    btn.addEventListener('touchstart', handler, { passive: false });
    btn.addEventListener('mousedown', handler);
  });

  // HUD & Modal Buttons
  startBtn.addEventListener('click', startNewGame);
  restartBtn.addEventListener('click', startNewGame);
  resumeBtn.addEventListener('click', togglePause);
  restartFromPauseBtn.addEventListener('click', startNewGame);
  pauseBtn.addEventListener('click', () => {
    if (state.mode === 'playing' || state.mode === 'paused') togglePause();
  });

  muteBtn.addEventListener('click', () => {
    audio.toggleMute();
    updateMuteUI();
  });

  hatToggleBtn.addEventListener('click', () => {
    state.papaHat = !state.papaHat;
    localStorage.setItem(STORAGE_HAT, state.papaHat ? 'red' : 'white');
    updateHatUI();
  });

  window.addEventListener('resize', resizeCanvas);

  // =========================================================================
  // 12. MAIN LOOP & BOOTSTRAP
  // =========================================================================
  buildFireflies();
  buildVines();
  initGrid();
  resetPositions();
  updateHatUI();
  updateMuteUI();
  updateHUD();
  resizeCanvas();

  let lastTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    resizeCanvas();
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();
