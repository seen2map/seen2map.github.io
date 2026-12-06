/*
 * Seen2Map website configuration.
 *
 * This is the ONE file to edit when paper information, links, media paths or
 * section visibility change. index.html reads everything from here.
 *
 * Rules:
 *  - Leave a value as "" (empty string) when it is not confirmed yet.
 *    Empty links render as "Coming Soon"; empty media keeps its placeholder.
 *  - All paths are relative to index.html (works locally and on GitHub Pages).
 *  - Never put unconfirmed numbers here.
 */
window.SEEN2MAP_CONFIG = {
  paper: {
    // Project name. Keep "Seen2Map".
    projectName: "Seen2Map",
    // Official full paper title (from the paper PDF). "" = not confirmed yet.
    // If it starts with "<projectName>:", only the part after the colon is shown as the subtitle.
    fullTitle: "Seen2Map: Generative 3D Scene Priors for Active Mapping",
    // Conference / venue, e.g. "CVPR 2027". "" = hidden. Fill only once accepted.
    venue: "",
    // Authors: { name, url, affiliations: [index into `affiliations`, 1-based],
    //            equal: bool (equal contribution, "*"),
    //            corresponding: bool (envelope icon), email: "" (envelope becomes a mailto link) }
    // Authors and affiliations are hidden while the paper is under review.
    // To show them again, restore the commented entries below.
    authors: [
      // { name: "Jiahui Zhang", url: "", affiliations: [1] },
      // { name: "Feng Qiao", url: "", affiliations: [2] },
      // { name: "M. Usman Rafique", url: "", affiliations: [3] },
      // { name: "Yu Zhang", url: "", affiliations: [1], corresponding: true, email: "" },
    ],
    affiliations: [
      // "Boise State University", "Washington University in St. Louis", "Zoox, Inc.",
    ],
    // Set to true while the author list above is still a placeholder.
    authorsArePlaceholder: false,
  },

  links: {
    paper: "", // e.g. "static/paper/seen2map.pdf"
    arxiv: "", // e.g. "https://arxiv.org/abs/xxxx.xxxxx"
    code: "", // e.g. "https://github.com/<org>/<repo>"
    video: "", // e.g. "https://www.youtube.com/watch?v=..."
  },

  // Media slots. Fill a path and the placeholder is replaced automatically.
  // Videos are rendered with autoplay + muted + loop + playsinline.
  media: {
    teaser: { video: "static/videos/teaser/teaser.mp4", poster: "static/images/teaser/teaser_poster.jpg" },
    // Active 3D Mapping galleries: "All" plays the scenes in turn; picking one loops it.
    indoor: {
      scenes: [
        { name: "oLBMN L1", video: "static/videos/indoor/mp3d_oLBMN_L1.mp4", poster: "static/images/indoor/mp3d_oLBMN_L1.jpg" },
        { name: "oLBMN L2", video: "static/videos/indoor/mp3d_oLBMN_L2.mp4", poster: "static/images/indoor/mp3d_oLBMN_L2.jpg" },
        { name: "TbHJr L1", video: "static/videos/indoor/mp3d_TbHJr_L1.mp4", poster: "static/images/indoor/mp3d_TbHJr_L1.jpg" },
      ],
    },
    outdoor: {
      scenes: [
        { name: "Neuschwanstein Castle", video: "static/videos/outdoor/neuschwanstein.mp4", poster: "static/images/outdoor/neuschwanstein.jpg" },
        { name: "Eiffel Tower", video: "static/videos/outdoor/eiffel_tower.mp4", poster: "static/images/outdoor/eiffel_tower.jpg" },
        { name: "Manhattan Bridge", video: "static/videos/outdoor/bridge.mp4", poster: "static/images/outdoor/bridge.jpg" },
      ],
    },
  },

  // Section visibility. false = section is removed from the page.
  // `limitations` is also shown when the page is opened with ?dev=1.
  sections: {
    results: true,
    method: true,
    prediction: true,
    nbv: true,
    quantitative: true,
    interactive: true,
    limitations: false,
  },

  // Future Observation Prediction: real model outputs (paper model, sample k = 0 of 4).
  // Images in static/images/prediction/<domain>/case_00N/; source: _source/future_observation_prediction.
  prediction: {
    indoor: {
      dataset: "Matterport3D",
      depth: { max: 10, step: 2, unit: "m" },
      cases: [
        { scene: "oLBMN L1", step: 10, unknown: 100 },
        { scene: "TbHJr L1", step: 10, unknown: 80 },
        { scene: "Z6MFQ L0", step: 20, unknown: 58 },
        { scene: "QUCTc L1", step: 40, unknown: 38 },
      ],
    },
    outdoor: {
      dataset: "MACARONS++",
      depth: { max: 70, step: 10, unit: "scene units" },
      cases: [
        { scene: "Neuschwanstein Castle", step: 0, unknown: 100 },
        { scene: "Alhambra", step: 10, unknown: 100 },
        { scene: "Manhattan Bridge", step: 10, unknown: 100 },
        { scene: "Alhambra", step: 30, unknown: 45 },
      ],
    },
  },

  // Main results table (paper Table 1). Values copied verbatim from the paper; null = not reported.
  // Best / second-best per column are computed automatically (bold / underlined).
  resultsTable: {
    groups: [
      { label: "Outdoor", note: "MACARONS++ · 6 scenes · 100 steps", steps: 100 },
      { label: "Indoor", note: "MP3D · 12 floors · 150 steps", steps: 150 },
    ],
    // Per group: 3 AUC columns then 3 coverage columns (last one = final coverage).
    columns: [
      ["AUC@20", "AUC@50", "AUC@100", "Cov@20", "Cov@50", "Final@100"],
      ["AUC@20", "AUC@50", "AUC@150", "Cov@20", "Cov@50", "Final@150"],
    ],
    rows: [
      { method: "Random Walk", dagger: true,
        values: [[0.157, 0.279, 0.391, 0.252, 0.430, 0.562], [0.079, 0.119, 0.204, 0.118, 0.177, 0.294]] },
      { method: "SCONE",
        values: [[0.318, 0.458, 0.546, 0.479, 0.597, 0.647], [0.131, 0.201, 0.302, 0.197, 0.281, 0.410]] },
      { method: "MACARONS", dagger: true,
        values: [[0.331, 0.495, 0.604, 0.489, 0.669, 0.752], [null, null, null, null, null, null]] },
      { method: "FisherRF (Full)",
        values: [[0.158, 0.274, 0.402, 0.246, 0.446, 0.591], [0.074, 0.132, 0.237, 0.120, 0.211, 0.353]] },
      { method: "MAGICIAN",
        values: [[0.300, 0.516, 0.686, 0.518, 0.758, 0.901], [0.117, 0.194, 0.289, 0.184, 0.287, 0.363]] },
      { method: "Seen2Map", ours: true,
        values: [[0.432, 0.652, 0.783, 0.676, 0.872, 0.930], [0.137, 0.227, 0.396, 0.213, 0.342, 0.568]] },
    ],
  },
};
