"""Downloads the AI models the browser runs and prepares them for the web.

The background removal model is ISNet general use (DIS, Apache-2.0), from the rembg release that mirrors it.
Its convolution weights are quantized to 8 bits, which cuts the download from 178 MB to 45 MB with mattes that
are indistinguishable from the original. The browser fetches the result from this site once and caches it.

Run with: uv run --with onnxruntime==1.32.0 --with onnx==1.23.2 --with sympy python scripts/fetch_models.py [out_dir]
The default out_dir is frontend/public/models, which the dev server and the build both serve.
"""

from __future__ import annotations

import hashlib
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

MODELS = [
    {
        "url": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx",
        "sha256": "60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a",
        # keep in step with MATTING_MODEL in frontend/src/engine/workers/models.ts
        "out": "isnet-general-use-q8-v1.onnx",
        # the quantized file is reproducible, so a different hash means the tooling changed and the mattes need a new look
        "out_sha256": "392b15848a934545b4ff473519d7d115aada4004fc89108b216e0f13c32d9347",
    },
]


def download(url: str, sha256: str, dest: Path) -> None:
    digest = hashlib.sha256()
    with urllib.request.urlopen(url, timeout=120) as res, dest.open("wb") as fh:
        while chunk := res.read(1 << 20):
            digest.update(chunk)
            fh.write(chunk)
    if digest.hexdigest() != sha256:
        raise SystemExit(f"checksum mismatch for {url}: {digest.hexdigest()}")


def quantize(src: Path, dest: Path) -> None:
    from onnxruntime.quantization import QuantType, quantize_dynamic
    from onnxruntime.quantization.shape_inference import quant_pre_process

    pre = src.with_suffix(".pre.onnx")
    quant_pre_process(str(src), str(pre), skip_symbolic_shape=True)
    # only convolutions: they hold the weight, and quantizing the resize and sigmoid layers costs edge quality
    quantize_dynamic(str(pre), str(dest), weight_type=QuantType.QUInt8, op_types_to_quantize=["Conv"])


def main() -> None:
    out_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "frontend" / "public" / "models"
    out_dir.mkdir(parents=True, exist_ok=True)
    for model in MODELS:
        dest = out_dir / model["out"]
        if dest.exists():
            print(f"{dest.name} is already there")
            continue
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp) / "model.onnx"
            print(f"downloading {model['url']}")
            download(model["url"], model["sha256"], raw)
            print(f"quantizing into {dest}")
            done = Path(tmp) / "model.q8.onnx"
            quantize(raw, done)
            got = hashlib.sha256(done.read_bytes()).hexdigest()
            if got != model["out_sha256"]:
                raise SystemExit(f"the quantized model differs from the reviewed one ({got}); check the onnxruntime version")
            done.replace(dest)
        print(f"{dest.name}: {dest.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
