Build a complete, playable, browser-based arcade game called **"Smurf-Pac-Man"** using HTML5 Canvas, CSS, and vanilla JavaScript—structured for immediate, zero-error deployment on both **Netlify** (static hosting) and **Railway** (container/web service).

### 1. Project Structure & Deployment Compliance (Netlify + Railway)
Output all necessary files cleanly separated so the repository works out-of-the-box on both platforms without build-step errors:
- **`public/index.html`**, **`public/style.css`**, and **`public/game.js`**: Pure static frontend assets (no external image/audio files required; render all sprites and Web Audio API sound effects programmatically).
- **`netlify.toml`**: Configure `publish = "public"` with clean security/cache headers and a catch-all redirect (`/* -> /index.html`, status `200`).
- **`package.json` & `server.js` (for Railway)**: Lightweight zero-dependency Node.js built-in `http` static server (or Express) that serves `public/`, listens strictly on `process.env.PORT || 3000` bound to `0.0.0.0`, and exposes a `/health` endpoint returning `200 OK` for Railway health checks. Include `"start": "node server.js"` and `"engines": { "node": ">=20" }`.
- **`.gitignore`**: Ignore `node_modules/`, `.env`, and `.DS_Store`.

### 2. Visual Theme & Smurf Village Atmosphere
- **Aesthetic:** Enchanted twilight-forest background (`#06141B`) with glowing **bioluminescent forest neon walls** (vibrant Smurf blue `#0099FF`, magical emerald moss `#00FF88`, glowing berry purple `#B84DFF`, and warm lantern gold `#FFD700` using Canvas `shadowBlur` glow effects).
- **Maze Decorations:** Integrate Smurf Village details into the maze corners and central spawn house—tiny red-and-white spotted **mushroom houses (svamphus)**, glowing forest fireflies drifting in the background, twisting vines, and a stone-and-brick border around **Gargamel's Castle** spawn box.
- **Player Character (Smurf-Pac-Man):** Classic yellow chomping Pac-Man (or Smurf-blue hero) wearing an iconic white **Smurf hat (Phrygian cap)** that bends and bounces dynamically with movement direction (with an optional toggle or level bonus for **Gammelsmurf's** red hat).

### 3. Smurf Collectibles & Scoring System
Draw each collectible as a distinct, recognizable Canvas sprite with floating score popups (`+10`, `+50`, etc.) upon collection:
- **Smurfbär (Blue Smurfberries):** Standard pellets filling the forest paths — **10 points** each.
- **Små Svampar (Mini Red-Spotted Mushrooms):** Medium treats placed at key intersections — **50 points** each.
- **Gammelsmurfs Trolldryck (Papa Smurf's Glowing Magic Potion Flasks):** Power pellets in the 4 maze corners — **100 points** each. Drinking one triggers **"Smurf Magic Mode"** (a sparkling blue aura around Pac-Man), turning enemies pale and panicked for 8 seconds.
- **Gyllene Smurfbär / Bakelse (Golden Smurfberry or Smurfette's Cake):** Bonus items spawning periodically in the center of the maze for 10 seconds with a magical chime — **300 points** each.

### 4. Enemies (Gargamel & Azrael), AI & Game Loop
- **4 Villains:** Distinct Canvas-drawn antagonists replacing classic ghosts—**Gargamel** (dark robe, hooked nose, scruffy hair), **Azrael** (orange tabby cat with notched ear), and two **Gargamel Shadow Imps / Evil Purple Smurfs (Gnap-smurfar)**—each with unique AI behaviors (Chaser, Ambusher, Patroller, Random).
- **Chasing Villains:** During *Smurf Magic Mode*, catching Gargamel, Azrael, or the Purple Smurfs awards escalating points (**200 → 400 → 800 → 1600 points**) and sends them scurrying back to Gargamel's Castle box to respawn.
- **Progression:** Start with 3 lives (rendered as mini white Smurf-hat icons). Clearing all Smurfberries, mushrooms, and potions advances to the next level with faster enemy speeds and a level-up banner.

### 5. Retro Audio (Web Audio API)
Synthesize all audio natively in the browser (no `.mp3`/`.wav` assets needed, with a Mute/Unmute toggle button):
- Playful *pop/munch* sound when eating Smurfberries and mushrooms.
- Sparkling magical arpeggio chime when collecting Papa Smurf's Potion or a Golden Smurfberry.
- Classic descending retro tone on losing a life, and an upbeat 8-bit melody inspired by the classic **"La-la-la-la-la-la" Smurf theme** on game start and level clear.

### 6. Responsive UI & Controls
- **Responsive Canvas:** Scale cleanly on desktop and mobile screens while maintaining crisp vector proportions (`devicePixelRatio` aware).
- **Controls:** Grid-aligned movement with input buffering for smooth cornering, supporting **Arrow Keys / WASD** on desktop and **touch/swipe gestures** on mobile.
- **HUD & Screens:** Top bar displaying Score, High Score (`localStorage`), Level, Lives, and a compact treat-points legend. Include a Start screen (*"Starta Spelet"* / *"Smurfa Igång!"*), Pause (`P` / `Space`), and Game Over modal with instant restart.