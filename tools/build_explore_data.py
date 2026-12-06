"""Validate _source/3d_exploration and copy the web files to static/data/explore/.

Run from the site root:  python tools/build_explore_data.py
The web scene.json keeps only the fields the viewer needs (no free-text notes).
"""
import json, shutil
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "_source" / "3d_exploration"
DST = ROOT / "static" / "data" / "explore"
KEEP = ["dataset", "scene_name", "steps", "units", "bbox_min", "bbox_max", "ceiling_cut_y", "default_view",
        "camera_fov_deg", "camera_aspect", "camera_range", "voxel_size", "predicted_cell_size",
        "gt_context_voxel_size", "coverage", "keyframes", "trajectory", "counts"]


def check(cond, msg):
    if not cond:
        raise SystemExit("FAIL: " + msg)


def main():
    index = json.loads((SRC / "index.json").read_text())
    if DST.exists():
        shutil.rmtree(DST)
    out_index = {}
    total = 0
    for domain in ("indoor", "outdoor"):
        out_index[domain] = []
        for entry in index[domain]:
            sd = SRC / domain / entry["id"]
            dd = DST / domain / entry["id"]
            dd.mkdir(parents=True)
            sj = json.loads((sd / "scene.json").read_text())
            T = sj["steps"]
            c = sj["counts"]
            tag = f"{domain}/{entry['id']}"
            obs = (sd / "observed.bin").read_bytes()
            check(len(obs) == c["observed"] * 11, tag + " observed size")
            rec = np.frombuffer(obs, dtype=np.dtype([("p", "<u2", 3), ("c", "u1", 3), ("s", "<u2")]))
            check(rec["s"].min() >= 0 and rec["s"].max() <= T, tag + " first_step range")
            check(len(sj["coverage"]) == len(sj["trajectory"]) == T + 1, tag + " coverage/trajectory length")
            files = ["observed.bin", "thumb.jpg"]
            for k in sj["keyframes"]:
                f = f"predicted_s{k:03d}.bin"
                check((sd / f).stat().st_size == c["predicted"][str(k)] * 7, tag + " " + f)
                files.append(f)
            if (sd / "gt_context.bin").exists():
                check((sd / "gt_context.bin").stat().st_size == c["gt_context"] * 6, tag + " gt size")
                files.append("gt_context.bin")
            for f in files:
                shutil.copy2(sd / f, dd / f)
                total += (dd / f).stat().st_size
            web = {k: sj[k] for k in KEEP if k in sj}
            (dd / "scene.json").write_text(json.dumps(web, separators=(",", ":")))
            total += (dd / "scene.json").stat().st_size
            out_index[domain].append({**entry, "final_coverage": round(sj["coverage"][-1], 4)})
            print(f"{tag}: {entry['scene_name']}, {c['observed']} observed pts, {len(sj['keyframes'])} keyframes, "
                  f"final coverage {sj['coverage'][-1]:.3f}")
    (DST / "index.json").write_text(json.dumps(out_index, indent=1))
    print(f"OK, {total / 1e6:.1f} MB written to {DST.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
