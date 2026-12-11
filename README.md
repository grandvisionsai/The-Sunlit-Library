# The Sunlit Library (Cathedral Library) in Pure Code

A **64 s** point-of-view glide through a flooded marble-and-gold cathedral library, **1920 frames** at **1920×1080 / 30 fps**, built entirely in JavaScript with `three.js`. No models, textures, fonts or audio files are loaded: geometry and shaders are written in code, the one noise texture is computed at start-up, and the score is synthesized sample by sample.

[![The Sunlit Library preview](preview.gif)](sunlit_library.mp4)

**[Watch / Download the full 1080p video (`sunlit_library.mp4`, 65 MB)](sunlit_library.mp4)**

---

## Overview

Every frame is rendered programmatically in headless Chrome and piped into `ffmpeg`:

- **Architecture (`src/architecture.js`, `props.js`):** shelf walls, arcade, portal, rotunda, dome, spiral staircases and astrolabes.
- **Atmosphere (`src/water.js`, `particles.js`, `materials.js`):** mirror water, drifting pages, dust and stardust, marble, gold and stained glass.
- **Camera (`src/choreography.js`):** one continuous path with cues shared by picture and sound.
- **Finish (`src/pipeline.js`):** sub-frame accumulation, shadows, sunbeams, bloom and grade.
- **Sound (`audio/score.mjs`):** orchestra, choir, sound design and cathedral reverb.

| Time | Moment |
|---|---|
| 0–8 s | Dim vestibule, drifting pages, the bright portal ahead |
| 8 s | Through the portal into the nave |
| 31 s | Beneath the first astrolabe |
| 40 s | The rotunda and great astrolabe |
| 48–62 s | Ascent to the stained-glass dome and open sky |

## How It Was Made

Written by **Claude Sonnet 5.5** in Claude Code in a single session, from a description of the scene, in about **30 minutes** of work plus the final render. The loop was: render test frames and a low-resolution preview, look at them, tune, repeat.

## Build Cost

| Item | Tokens | Cost (USD) |
|---|---:|---:|
| Cache reads | 22.73 M | $2.27 |
| Output | 0.24 M | $2.45 |
| Cache writes | 0.46 M | $1.84 |
| Uncached input | under 1 K | under $0.01 |
| **Total (Claude Sonnet 5.5)** | **23.4 M** | **$6.57** |

Token counts from the session log at API list prices: $2 input and $10 output per million tokens, $4 for 1-hour cache writes, $0.10 for cache reads. It is the pay-as-you-go equivalent. Rendering was done locally.

---

## Building from Source

### Prerequisites

- **Node.js**
- **FFmpeg** on `PATH`
- **Chrome or Edge** with a decent GPU (the scripts look in the standard Windows install locations)

`three.js` is already in `vendor/`. Nothing to install.

### Render the Film

```bash
node audio/score.mjs                                   # -> out/soundtrack.wav
node render.mjs video --w 1920 --h 1080 --samples 32   # -> out/picture.mp4
ffmpeg -y -i out/picture.mp4 -i out/soundtrack.wav -c:v copy -c:a aac -b:a 320k -shortest -movflags +faststart sunlit-library.mp4
```

### Single Frames and Checks

```bash
node render.mjs stills --times 10,36,58 --w 960 --h 540
node sheet.mjs out/stills out/sheet.png
node check-path.mjs
```

---

## Project Structure

| Path | Description |
|---|---|
| `sunlit_library.mp4` | Final film, compressed 1080p copy |
| `preview.gif` | Highlights |
| `src/` | Scene, materials, camera path and rendering pipeline |
| `audio/` | Score and sound design |
| `render.mjs`, `sheet.mjs`, `check-path.mjs` | Renderer and review tools |
| `vendor/` | `three.js` (MIT, licence included) |

Made by [Grand Visions](https://x.com/GrandVisionsAI).
