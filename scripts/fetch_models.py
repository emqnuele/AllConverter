"""Downloads the AI models the browser runs and prepares them for the web.

The background removal model is ISNet general use (DIS, Apache-2.0), from the rembg release that mirrors it.
Its convolution weights are quantized to 8 bits, which cuts the download from 178 MB to 44 MB with mattes that
are indistinguishable from the original. The browser fetches the result from this site once and caches it.

The result is written in a canonical form, so the same file comes out on every platform and its hash can be checked.
Brotli and gzip copies are written next to it, which the server sends instead: 29 MB on the wire rather than 44.

Run with: uv run --with onnxruntime==1.32.0 --with onnx==1.23.2 --with sympy --with brotli==1.2.1 python scripts/fetch_models.py [out_dir]
The default out_dir is frontend/public/models, which the dev server and the build both serve.
"""

from __future__ import annotations

import gzip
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
        # the canonical file is reproducible, so a different hash means the tooling changed and the mattes need a new look
        "out_sha256": "faaa676d2e2002c4e0b1b9b5fd5ded8c239172b58422f92c880a953da45ce3ff",
    },
]


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        while chunk := fh.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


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


def canonicalize(path: Path) -> None:
    """Rewrites the model with every unordered list sorted and the export traces dropped; the graph is unchanged."""
    import onnx

    model = onnx.load(str(path))
    # onnxruntime's graph optimizer walks c++ hash maps, whose order differs between libc++ (macos) and libstdc++ (linux)
    _sort(model.opset_import, lambda o: o.domain)

    def walk(graph: onnx.GraphProto) -> None:
        _sort(graph.initializer, lambda t: t.name)
        _sort(graph.value_info, lambda v: v.name)
        _sort(graph.sparse_initializer, lambda s: s.values.name)
        for node in graph.node:
            _sort(node.attribute, lambda a: a.name)
            # torch's export leaves a python stack trace on every node: a megabyte nobody's browser needs
            node.doc_string = ""
            for attr in node.attribute:
                if attr.HasField("g"):
                    walk(attr.g)
                for sub in attr.graphs:
                    walk(sub)

    walk(model.graph)
    onnx.save(model, str(path))


def _sort(field, key) -> None:
    items = sorted(field, key=key)
    del field[:]
    field.extend(items)


def _brotli(data: bytes) -> bytes:
    import brotli

    # the slowest setting takes a minute once per build and saves every visitor another megabyte
    return brotli.compress(data, quality=11, lgwin=24)


def _brotli_decompress(data: bytes) -> bytes:
    import brotli

    return brotli.decompress(data)


COMPRESSED = (
    (".br", _brotli, _brotli_decompress),
    # mtime 0 keeps the file the same from one build to the next
    (".gz", lambda data: gzip.compress(data, compresslevel=9, mtime=0), gzip.decompress),
)


def compress(path: Path) -> None:
    """Writes the brotli and gzip copies the server sends to browsers that accept them."""
    data = path.read_bytes()
    for suffix, pack, unpack in COMPRESSED:
        packed = pack(data)
        if unpack(packed) != data:
            raise SystemExit(f"the {suffix} copy of {path.name} does not decompress to the model")
        out = path.with_name(path.name + suffix)
        # the server prefers the copy whenever it exists, so a half written one must never appear under its name
        part = out.with_name(out.name + ".part")
        part.write_bytes(packed)
        part.replace(out)
        print(f"{out.name}: {len(packed) / 1e6:.1f} MB")


def main() -> None:
    out_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "frontend" / "public" / "models"
    out_dir.mkdir(parents=True, exist_ok=True)
    for model in MODELS:
        dest = out_dir / model["out"]
        if dest.exists() and sha256_of(dest) == model["out_sha256"]:
            print(f"{dest.name} is already there")
            if not all(dest.with_name(dest.name + suffix).is_file() for suffix, _, _ in COMPRESSED):
                compress(dest)
            continue
        if dest.exists():
            print(f"{dest.name} is not the reviewed file, making it again")
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp) / "model.onnx"
            print(f"downloading {model['url']}")
            download(model["url"], model["sha256"], raw)
            print(f"quantizing into {dest}")
            done = Path(tmp) / "model.q8.onnx"
            quantize(raw, done)
            canonicalize(done)
            got = sha256_of(done)
            if got != model["out_sha256"]:
                raise SystemExit(f"the quantized model differs from the reviewed one ({got}); check the onnxruntime and onnx versions")
            # copies of an older file would be served in place of the new one
            for suffix, _, _ in COMPRESSED:
                dest.with_name(dest.name + suffix).unlink(missing_ok=True)
            done.replace(dest)
        print(f"{dest.name}: {dest.stat().st_size / 1e6:.1f} MB")
        compress(dest)


if __name__ == "__main__":
    main()
