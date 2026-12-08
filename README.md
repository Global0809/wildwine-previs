# AICANFEEL · WILDWINE SEQ_01 — Previs Studio

Live, in-browser previs of the 8-second, 21:9 body-horror sequence (SH01 The Grip 65mm · SH02 The Back Opens 50mm · SH03 The Weight 35mm, all f/1.2, hard cuts).
The animated mesh, the three camera moves and the camera solver (optics, depth of field, motion graphs, equations) all run in real time with WebGL. Nothing is pre-rendered.

**Open it:** https://global0809.github.io/wildwine-previs/

Use a recent Chrome, Edge or Firefox on a desktop or laptop (WebGL2). No install, no login.

## What's in it

- **Continuous playback.** The sequence starts playing on load and loops forever without a stop. Motion is interpolated between frames, so it stays smooth on any refresh rate, and each wrap back to SH01 is shown as a deliberate cut (`LOOP nn » SH01 · SEAMLESS`).
- **Living scene.** Drifting spores and fireflies, about 6,500 wind-blown grass blades, hanging vines with glowing pods, bioluminescent fungi on the tree, volumetric light shafts, falling leaves, mist cards and a distant forest ring. All of it is kept out of the shot cameras' line of sight.
- **Solver read-outs.** Matchmove feature tracks on the creature, IK skeleton, axis gizmo, telemetry gauges, a live camera matrix (M_world, quaternion, Euler, K), equations, a scrolling solver log, six motion graphs, and a luma waveform and vectorscope measured from the actual rendered frame.
- **Mission-control look.** Monochrome black-and-white interface, mission-style timeline with event nodes and a T+ clock, AICANFEEL branding.

## Controls

| Key | Action |
| --- | --- |
| `Space` | Play / pause |
| `←` `→` | Step one frame |
| `Home` | Back to frame 1 |
| `1` `2` `3` | Jump to SH01 / SH02 / SH03 |
| `C` | Camera view (through the shot lens) |
| `V` | Witness 3D view: orbit with drag, pan with right-drag, zoom with the wheel |
| `P` | Present mode: full-screen 21:9 with the full HUD (Esc to exit) |
| `H` `W` `D` `M` | Toggle HUD / wireframe / depth of field / mist |
| `L` | Loop on / off |
| `?` | Help |

You can also drag the timeline or any graph to scrub (playback resumes when you let go), change the playback speed, drag the **Aperture** slider to see the f-stop change the DoF live, and click objects in the outliner to highlight or hide them.

© AICANFEEL
