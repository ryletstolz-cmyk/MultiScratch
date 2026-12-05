# How to Make the Best MultiScratch Project

## 1. Nail the Core Loop First
- Make the first 10 seconds fun and responsive (jumping, dodging, collecting, tagging, or solving) before building extra menus or cutscenes.
- Use **Solo Test** while coding so you can iterate without interrupting teammates, and **Group Test** to test multiplayer balance together.

## 2. Keep Your Project Fast & Lag-Free
- **One Main Game Loop:** Instead of 20 separate `forever` loops, use one main loop + `broadcast` ticks so sprites move in sync.
- **Clean Up Clones:** Always run `delete this clone` when bullets, coins, or particles leave the screen.
- **Crisp Vector Costumes:** Use SVG vector costumes so characters stay sharp when scaled.
- **TurboWarp 60 FPS Mode:** Click the red **TurboWarp** button in the editor topbar for 60 FPS gameplay, Turbo Mode, and unlimited clones.

## 3. Polish Before Publishing to Explore
- Add clear **Instructions** (controls & goal) and a clean **Stage Thumbnail**.
- Add 2–4 accurate tags (e.g., `platformer, multiplayer, arcade`) so players find your project in **Explore** and **Game Jams**.
