<div align="center">

<img src="docs/banner.png" alt="Sketchify — photo to pencil sketch, ink and halftone" width="100%">

# 🖍️ Sketchify

**Turn any photo into a pencil sketch, charcoal drawing, ink illustration, crosshatch etching or halftone print — entirely in your browser.**

<a href="https://clankclankclankclank.github.io/sketchify/"><img src="docs/badges/live-demo.svg" alt="Live demo"></a> <a href="https://clankclankclankclank.github.io/sketchify/"><img src="docs/badges/pages.svg" alt="GitHub Pages"></a> <a href="LICENSE"><img src="docs/badges/license.svg" alt="MIT license"></a>

<img src="docs/badges/html.svg" alt="HTML5"> <img src="docs/badges/css.svg" alt="CSS3"> <img src="docs/badges/js.svg" alt="JavaScript"> <img src="docs/badges/canvas.svg" alt="Canvas 2D"> <img src="docs/badges/noupload.svg" alt="No uploads"> <img src="docs/badges/nobuild.svg" alt="No build">

<img src="https://skillicons.dev/icons?i=html,css,js,github,githubactions&theme=dark" alt="Tech stack">

</div>

---

![Sketchify UI](docs/screenshot.png)

## ✨ Features

- **Eight drawing engines** written from scratch on the Canvas 2D pixel buffer — no WebGL, no libraries:
  - **Pencil** – colour-dodge graphite with tonal shading and pencil-tooth grain
  - **Charcoal** – heavy, smudged, high-contrast tone
  - **Ink** – XDoG (extended difference-of-Gaussians) line extraction with soft shading
  - **Crosshatch** – four-angle hatching driven by tone, with hand wobble and edge lines
  - **Stipple** – jittered dot placement whose density follows the tones
  - **Linocut** – solid blacks plus wavy carved lines in the mid-tones
  - **Comic** – posterised tone bands with bold ink outlines
  - **Halftone** – rotated-screen dots, optional colour from the photo
- **11 one-click looks** plus **🎲 Surprise me** (random style, paper and settings).
- Paper & ink presets (warm paper, kraft, blueprint, chalkboard, newsprint) or any custom colours.
- **Fast previews while you drag sliders** (renders small, then sharpens when you let go).
- **Drag on the image to compare** with the original, 100 % zoom, resolution up to 3200 px.
- **Drag & drop, paste (Ctrl/⌘+V) or open** an image; export **PNG / JPG** or copy to the clipboard. Settings are remembered.
- Keyboard: **S** surprise · **C** compare.
- Light/dark UI. 100 % local — your photos are never uploaded.

## 🖼️ Looks

![Looks](docs/looks.jpg)

## 🧠 How it works

| Step | Technique |
|---|---|
| Tone map | Luminance → brightness/contrast curve |
| Blur | Edge-clamped 3-pass box blur approximating a Gaussian (O(n) per pass) |
| Pencil | `min(1, gray / (1 − blur(1 − gray)))` colour dodge + tonal underlay |
| Ink | `S = (1+p)·G(σ) − p·G(1.6σ)` thresholded with a `tanh` soft step |
| Hatch | Four rotated line fields gated by darkness thresholds, wobbled by low-frequency noise |
| Stipple | One jittered dot per grid cell, kept with probability ∝ darkness^1.15 |
| Linocut | Smooth threshold for solid black + wobbling carve lines whose width follows tone |
| Comic | Blurred tone quantised into N bands, multiplied by XDoG outlines |
| Halftone | Rotated grid, dot radius ∝ √darkness sampled from a blurred copy |
| Paper | Seeded fine noise modulates ink density and paper tone |

## 🧰 Tech stack

HTML5 · CSS (custom properties, `color-mix`, dark mode) · vanilla JavaScript (ES2020) · Canvas 2D · GitHub Pages + Actions. No dependencies, no bundler.

## 🏁 Run locally

```bash
git clone https://github.com/clankclankclankclank/sketchify
cd sketchify
python3 -m http.server 8000   # open http://localhost:8000
```

## 📁 Structure

```
sketchify/
├── index.html   # shell + meta
├── style.css    # tokens, light/dark UI
├── app.js       # blur, 5 drawing engines, compositing, UI
├── assets/      # logo, social preview
├── docs/        # README images and badges
└── .github/workflows/pages.yml
```

## 🗺️ Roadmap

- [ ] Web Worker rendering for huge images
- [ ] Crop and rotate
- [ ] Batch mode (folder → sketches)
- [ ] Shareable settings link

## 📜 License

[MIT](LICENSE)
