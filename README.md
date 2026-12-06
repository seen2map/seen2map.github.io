# Seen2Map — Project Website (V0.1)

Static academic project page for **Seen2Map** (generative future observation prediction for active 3D mapping).
Single page, plain HTML/CSS/vanilla JS, no build step. Layout inspired by the
[Nerfies project page](https://github.com/nerfies/nerfies.github.io) (CC BY-SA 4.0).

> V0.1 = layout and visual design only. Every figure, video, number and the author list are **placeholders**.

## Run locally

```bash
cd seen2map-website
python -m http.server 8000
```

Open <http://localhost:8000>. Open <http://localhost:8000/?dev=1> to also show the internal
*Limitations and Future Directions* section.

Use an HTTP server: the Interactive 3D Exploration viewer loads binary point clouds with `fetch`, which browsers block for `file://` pages. The rest of the page also works when `index.html` is opened from disk.

The 3D viewer uses three.js r170 (MIT), vendored in `static/js/vendor/`; no CDN is needed.

**Not seeing your changes?** Browsers cache CSS/JS. Press `Ctrl+F5` (hard reload), and make sure the
server was started inside `seen2map-website/`. After editing CSS/JS, bump the `?v=...` suffix on the
`<link>`/`<script>` tags in `index.html` so visitors also get the new files.

## Directory structure

```
seen2map-website/
├── index.html                 # all 14 sections, in page order
├── .nojekyll                  # GitHub Pages: serve files as-is
├── README.md                  # this file
├── WEBSITE_DESIGN.md          # design philosophy, layout, visual identity
├── ASSET_MANIFEST.md          # every asset the page needs + status
├── IMPLEMENTATION_REPORT.md   # what V0.1 contains and how it was verified
├── docs/screenshots/          # verification screenshots (not used by the page)
└── static/
    ├── css/index.css          # base styles + color tokens
    ├── css/responsive.css     # tablet / mobile rules
    ├── js/config.js           # ★ paper info, links, media paths, section visibility
    ├── js/illustrations.js    # SVG placeholder illustrations (schematic only)
    ├── js/index.js            # page logic and UI prototypes
    ├── images/{teaser,method,indoor,outdoor,prediction}/
    ├── videos/{teaser,indoor,outdoor,comparison}/
    ├── data/{metrics,trajectories,predictions}/
    └── models/                # future 3D viewer assets
```

## Updating content — edit `static/js/config.js`

Almost every change is a one-line edit in `config.js`; `index.html` rarely needs touching.

### Paper information
- `paper.fullTitle` — official title (empty shows "[Full paper title — to be confirmed]").
- `paper.authors`, `paper.affiliations` — set `authorsArePlaceholder: false` when real.
- `paper.venue` — e.g. `"CVPR 2027"`; hidden while empty.
- `links.paper / arxiv / code / video` — empty links render as grey "Coming Soon" buttons.
- `bibtex` — the citation shown in the BibTeX block.

### Replacing videos
1. Put the MP4 (H.264, no audio needed) in e.g. `static/videos/teaser/teaser.mp4`.
2. Set `media.teaser.video = "static/videos/teaser/teaser.mp4"` (optionally `poster`).

The placeholder is swapped for `<video autoplay muted loop playsinline>` automatically and the
"Placeholder" tag disappears. Slots: `teaser`, `indoor`, `outdoor`.

### Replacing images
Same mechanism with `image`: `media.methodPipeline.image`, `media.methodArchitecture.image`,
`media.nbvScene.image`, `media.indoor.image`, `media.outdoor.image`.

Prediction tiles (Section 08) are generated in `renderPrediction()` in `static/js/index.js`;
replace the placeholder cells with `<img>` tags pointing to `static/images/prediction/...`
once results exist (see ASSET_MANIFEST.md for naming).

### Enabling / disabling optional sections
`sections` in `config.js`: set any of `results, method, prediction, nbv,
comparison, quantitative, interactive` to `false` to remove it. `limitations` is `false` by
default (internal only) and is also shown with `?dev=1`.

### Other lists
`explorationSteps` (slider labels), `comparisonMethods` (baseline names; last one is treated as
"ours"), `scenes` (viewer scene dropdown).

## Deploying to GitHub Pages (later — not done in V0.1)

1. Create a GitHub repository and push this folder's contents to it (repo root = this folder).
2. Repository → Settings → Pages → *Deploy from a branch* → `main` / `/ (root)`.
3. The site will be at `https://<user>.github.io/<repo>/`. All paths are relative, so no changes
   are needed. Remove `docs/screenshots/` first if you do not want it published.

No analytics or tracking code is included.

## License / attribution

Website layout adapted from the Nerfies template, licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Keep the footer attribution.
