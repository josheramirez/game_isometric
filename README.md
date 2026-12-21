# Turtle Island: Clash of Worlds

An isometric real-time strategy game. The **First Nations Alliance** defends its homeland against a **Colonial Expedition** of foreign conquerors. You play one side and the computer plays the other, on a single map: **Great River Valley**.

It runs in any modern browser on desktop and mobile. It can also be packaged as a native Android or iOS app.

## Engine choice: Phaser 3 + Three.js + TypeScript + Vite, packaged with Capacitor

| Need | Why this stack fits |
|---|---|
| Web **and** mobile | One HTML5 codebase. WebGL is used, with Canvas as a fallback. It runs in every mobile browser, can be installed as a PWA, and Capacitor wraps the same build as a real Android/iOS app. |
| Low-poly 3D, isometric view | **Three.js** renders the battlefield: flat-shaded low-poly models under a fixed orthographic camera (45° azimuth, 30° elevation), which keeps the classic 2:1 isometric look. You get real lighting and shadows, and zoom stays crisp. Trees are GPU-instanced and every unit/building is a single merged mesh, so a whole battle needs fewer than 100 draw calls. |
| 2D HUD | **Phaser** draws the menus, HUD, minimap and touch input on a transparent canvas layered on top of the 3D view. |
| Small download | About 500 KB gzipped in total. All models, art and sound are generated in code, so there are no asset files. |
| Touch + mouse | Phaser has multi-touch built in (tap, drag, pinch) alongside mouse and keyboard. |
| Fast iteration | Vite hot reload during development; the production build is static files that any host can serve. |

Unity and Godot web exports are 10–40 MB and start slowly on phones. Phaser + Three.js is a much lighter choice for a low-poly isometric RTS.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173 (also exposed on your LAN, so you can open it on your phone)
npm run build      # production build in dist/
npm run preview    # serve the production build
```

Deploy `dist/` to any static host (GitHub Pages, Netlify, Vercel, itch.io…). On a phone, open the page and choose **Add to Home Screen** to play full-screen.

### Native Android / iOS (Capacitor)

```bash
npx cap add android      # once (requires Android Studio)
npx cap add ios          # once (requires macOS + Xcode)
npm run android          # build, sync and open Android Studio
npm run ios              # build, sync and open Xcode
```

## How to play

Win by destroying the enemy town center (the **Great Lodge** or the **Fort**). You lose if yours falls.

- **Economy:** gatherers collect food (berry bushes, bison, farms), wood (trees) and gold (mines). They carry it back to the town center or a Cache/Storehouse.
- **Population:** each Ruka/Cabin adds 5 to the population cap (maximum 100).
- **Army:** train soldiers at the War Lodge/Barracks and the Horse Corral/Stable. Lookouts and Watchtowers defend your town by themselves.
- **Counters:** spearmen and pikes beat cavalry, cavalry beats ranged units, and ranged units and fast warriors beat slow infantry.
- **The river** can only be crossed at its three fords, which are good places to defend.

| | First Nations Alliance | Colonial Expedition |
|---|---|---|
| Style | Fast, cheap units; buildings cost less; better hunters and foragers | Armored, gold-hungry troops; firearms; tougher buildings; better miners |
| Soldiers | Warrior, Bowman, Horse Rider | Pikeman, Musketeer, Lancer |

### Controls

| Action | Touch | Mouse / keyboard |
|---|---|---|
| Select | Tap | Click |
| Select many | ⬚ button, then drag | Drag a box (Shift adds to the selection) |
| Select all of one type | Double-tap a unit | Double-click a unit |
| Move / gather / build / attack | Tap the target with units selected | Left- or right-click the target |
| Set rally point | Select a building, tap the map | Right-click the map |
| Pan | Drag one finger | WASD / arrow keys / right-drag |
| Zoom | Pinch | Mouse wheel |
| Jump the camera | Tap the minimap | Click the minimap; **H** = home |
| Idle gatherer | Quick button | **.** (period) |

### Graphics quality

Switch between High (up to 60 fps) and Low (up to 30 fps, battlefield drawn at a lower resolution, fewer shadow updates) in the main menu or the pause menu. Low saves battery on phones and laptops.

## Project layout

```
src/
  main.ts            Phaser game config
  config.ts          Factions, units, buildings, costs, difficulty settings
  map.ts             The Great River Valley map (symmetric generator)
  path.ts            A* pathfinding and path smoothing
  models.ts          Low-poly 3D models (units, horses, bison, trees, all 14 buildings) built from primitives
  world3d.ts         Three.js renderer: terrain, water, shadows, fog-of-war shader, effects, picking, camera
  quality.ts         Graphics quality setting and frame rate cap
  hud.ts             Baked HUD art, and redrawing the HUD only when it changed
  textures.ts        2D procedural art for the menu/HUD (tiles, resource icons)
  sound.ts           Synthesized WebAudio sound effects
  entities.ts        Unit / Building / Resource classes
  ai.ts              Computer opponent (economy, building, attack waves)
  scenes/
    BootScene.ts     Generates textures and renders the 3D models to HUD icons
    MenuScene.ts     Faction and difficulty selection
    GameScene.ts     Simulation, input, fog of war, combat, camera
    UIScene.ts       HUD, selection panel, minimap, menus
```

Debug tip: in the browser console, `__game.scene.getScene('Game').revealAll = true` removes the fog of war.
# game_isometric
