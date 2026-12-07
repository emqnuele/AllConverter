"""Downloads the AI models the browser runs and prepares them for the web.

The fast background removal model is ISNet general use (DIS, Apache-2.0), from the rembg release that mirrors it.
Its convolution weights are quantized to 8 bits, which cuts the download from 178 MB to 44 MB with mattes that
are indistinguishable from the original. It is written in a canonical form, so the same file comes out on every
platform and its hash can be checked.

The high quality model is BiRefNet lite (MIT), in the browser exports of clevr.tools (MIT): its deformable
convolutions are rewritten so onnxruntime-web can run them, and its weights are stored in half precision.
The 768 pixel file serves both WebGPU and the CPU, and is used as published: the 512 pixel one is faster on the
CPU but misses whole subjects on some photos.

The other tools use small published ONNX files as they are, pinned to a commit and checked by hash:

- Whisper tiny and base (Apache-2.0), in the onnx-community exports: an 8 bit encoder for the CPU, a half precision
  one for WebGPU, the 8 bit merged decoder with its key-value cache, and the tokenizer.
- MI-GAN (MIT, Picsart AI Research) as its full inpainting pipeline, which crops, resizes and blends by itself.
- Real-ESRGAN general x4v3 (BSD-3-Clause, Xintao Wang), the compact network for 4x upscaling.
- YuNet (MIT) for faces and LPD-YuNet (Apache-2.0) for licence plates, from the OpenCV model zoo.
- Tesseract's fast LSTM language files (Apache-2.0), for reading text in pictures and scanned PDFs.

The browser fetches a model from this site once and caches it. Brotli and gzip copies are written next to each
model, which the server sends instead.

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

# a pinned commit, so the files behind the urls cannot change under the hashes
BIREFNET = "https://huggingface.co/clevr-tools/birefnet-lite-web/resolve/f01535dcce4c28a8688ee631ca15719b779b3f86"

WHISPER_TINY = "https://huggingface.co/onnx-community/whisper-tiny/resolve/ff4177021cc41f7db950912b73ea4fdf7d01d8e7"
WHISPER_BASE = "https://huggingface.co/onnx-community/whisper-base/resolve/27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c"
YUNET = "https://huggingface.co/opencv/face_detection_yunet/resolve/3cc26e7f1014a5ee5d74a42acee58bafc9d0a310"
LPD_YUNET = "https://huggingface.co/opencv/license_plate_detection_yunet/resolve/962e8d8849878106cb84039dab61cf97bb683b31"
MIGAN = "https://huggingface.co/anyisalin/migan-onnx/resolve/a8be381d5206abb962386d8ef4bd6e08363bb520"
# tesseract's fast lstm models (Apache-2.0), the ones made for speed, which is what a browser needs
TESSDATA = "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/87416418657359cb625c412a48b6e1d6d41c29bd"
ESRGAN = "https://huggingface.co/CoderViking/realesr-general-x4v3-onnx/resolve/c6a971706797c7502945a2b4c4274fce4900d4ab"


def _as_is(url: str, sha256: str, out: str) -> dict:
    """A published file served unchanged."""
    return {"url": url, "sha256": sha256, "out": out, "quantize": False, "out_sha256": sha256}


# keep the out names in step with the models in frontend/src/engine/aiModels.ts
MODELS = [
    {
        "url": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx",
        "sha256": "60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a",
        "out": "isnet-general-use-q8-v1.onnx",
        "quantize": True,
        # the canonical file is reproducible, so a different hash means the tooling changed and the mattes need a new look
        "out_sha256": "faaa676d2e2002c4e0b1b9b5fd5ded8c239172b58422f92c880a953da45ce3ff",
    },
    {
        "url": f"{BIREFNET}/birefnet_lite_768_fp16w.onnx",
        "sha256": "120ac2a3a0830a7156b5a3074d07000e0220def3b9ca68d55626b6c90a5e9b61",
        "out": "birefnet-lite-768-v1.onnx",
        "quantize": False,
        "out_sha256": "120ac2a3a0830a7156b5a3074d07000e0220def3b9ca68d55626b6c90a5e9b61",
    },
    _as_is(f"{WHISPER_TINY}/onnx/encoder_model_quantized.onnx", "2af4a414ca47aa30f61246017e5fe82b0a8d229281d1255ba666a2a7f6b84d19", "whisper-tiny-encoder-q8-v1.onnx"),
    _as_is(f"{WHISPER_TINY}/onnx/encoder_model_fp16.onnx", "fc4bf9f3fadc450b128c3ef0711a4e61a55797447b6a700abe7fb97d9f549518", "whisper-tiny-encoder-fp16-v1.onnx"),
    _as_is(f"{WHISPER_TINY}/onnx/decoder_model_merged_quantized.onnx", "25e807a962b6349356d0ea5d0dfe530b7e5bf0e2a484aeca0359d03143faddd3", "whisper-tiny-decoder-q8-v1.onnx"),
    _as_is(f"{WHISPER_BASE}/onnx/encoder_model_quantized.onnx", "5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46", "whisper-base-encoder-q8-v1.onnx"),
    _as_is(f"{WHISPER_BASE}/onnx/encoder_model_fp16.onnx", "ffba51b20185377c1b89362b1128148d0132de936a32b200af973da2a11a5369", "whisper-base-encoder-fp16-v1.onnx"),
    _as_is(f"{WHISPER_BASE}/onnx/decoder_model_merged_quantized.onnx", "fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b", "whisper-base-decoder-q8-v1.onnx"),
    # every multilingual whisper shares this tokenizer
    _as_is(f"{WHISPER_TINY}/tokenizer.json", "27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566", "whisper-tokenizer-v1.json"),
    _as_is(f"{MIGAN}/onnx/migan_pipeline.onnx", "6f1f3530a1a2324b19752018ce756088b07973cda8d7d890034ace5c8a48c40b", "migan-pipeline-v1.onnx"),
    _as_is(f"{ESRGAN}/realesr-general-x4v3.onnx", "1940a93ee08283a0a7286183186357b1688fe9fa8ede74604b424586aaddf112", "realesr-general-x4v3-v1.onnx"),
    _as_is(f"{YUNET}/face_detection_yunet_2023mar.onnx", "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4", "yunet-face-2023mar-v1.onnx"),
    _as_is(f"{LPD_YUNET}/license_plate_detection_lpd_yunet_2023mar.onnx", "6d4978a7b6d25514d5e24811b82bfb511d166bdd8ca3b03aa63c1623d4d039c7", "yunet-plate-2023mar-v1.onnx"),
    # text recognition, one file per language, fetched by the browser only for the languages a document needs;
    # keep the list in step with OCR_LANGS in frontend/src/engine/ocr.ts
    _as_is(f"{TESSDATA}/ara.traineddata", "e3206d3dc87fd50c24a0fb9f01838615911d25168f4e64415244b67d2bb3e729", "tessdata/ara.traineddata"),
    _as_is(f"{TESSDATA}/ces.traineddata", "934bcaf97ef3348413263331131c9fa7f55f30db333c711929c124fb635f7e1b", "tessdata/ces.traineddata"),
    _as_is(f"{TESSDATA}/chi_sim.traineddata", "a5fcb6f0db1e1d6d8522f39db4e848f05984669172e584e8d76b6b3141e1f730", "tessdata/chi_sim.traineddata"),
    _as_is(f"{TESSDATA}/chi_tra.traineddata", "529c5b5797d64b126065cd55f2bb4c7fd7b15790798091b1ff259941a829330b", "tessdata/chi_tra.traineddata"),
    _as_is(f"{TESSDATA}/deu.traineddata", "19d219bbb6672c869d20a9636c6816a81eb9a71796cb93ebe0cb1530e2cdb22d", "tessdata/deu.traineddata"),
    _as_is(f"{TESSDATA}/ell.traineddata", "4fba8a0b461038d51f1c20d043d4f2ac38c4e778f1b90830847f7bd8fa3ba726", "tessdata/ell.traineddata"),
    _as_is(f"{TESSDATA}/eng.traineddata", "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2", "tessdata/eng.traineddata"),
    _as_is(f"{TESSDATA}/fra.traineddata", "ced037562e8c80c13122dece28dd477d399af80911a28791a66a63ac1e3445ca", "tessdata/fra.traineddata"),
    _as_is(f"{TESSDATA}/hin.traineddata", "4c73ffc59d497c186b19d1e90f5d721d678ea6b2e277b719bee4e2af12271825", "tessdata/hin.traineddata"),
    _as_is(f"{TESSDATA}/ita.traineddata", "b8f89e1e785118dac4d51ae042c029a64edb5c3ee42ef73027a6d412748d8827", "tessdata/ita.traineddata"),
    _as_is(f"{TESSDATA}/jpn.traineddata", "1f5de9236d2e85f5fdf4b3c500f2d4926f8d9449f28f5394472d9e8d83b91b4d", "tessdata/jpn.traineddata"),
    _as_is(f"{TESSDATA}/kor.traineddata", "6b85e11d9bbf07863b97b3523b1b112844c43e713df8b66418a081fd1060b3b2", "tessdata/kor.traineddata"),
    _as_is(f"{TESSDATA}/nld.traineddata", "ced0e5e046a84c908a6aa7accbef9a232c4a5d9a8276691b81c6ee64d02963f6", "tessdata/nld.traineddata"),
    _as_is(f"{TESSDATA}/pol.traineddata", "c4476cdbc0e33d898d32345122b7be1cbf85ace15f920f06c7714756e1ef79b2", "tessdata/pol.traineddata"),
    _as_is(f"{TESSDATA}/por.traineddata", "c4932b937207a9514b7514d518b931a99938c02a28a5a5a553f8599ed58b7deb", "tessdata/por.traineddata"),
    _as_is(f"{TESSDATA}/ron.traineddata", "9adfde6b51ba4b97efd10ea37c3070fd3fc2bad7815e81f5c3c198cd96216cc9", "tessdata/ron.traineddata"),
    _as_is(f"{TESSDATA}/rus.traineddata", "e16e5e036cce1d9ec2b00063cf8b54472625b9e14d893a169e2b0dedeb4df225", "tessdata/rus.traineddata"),
    _as_is(f"{TESSDATA}/spa.traineddata", "6f2e04d02774a18f01bed44b1111f2cd7f3ba7ac9dc4373cd3f898a40ea6b464", "tessdata/spa.traineddata"),
    _as_is(f"{TESSDATA}/swe.traineddata", "f7304988d41f833efebcc2d529df54b1903ecebbc3da1faabd19a0fddd4fe586", "tessdata/swe.traineddata"),
    _as_is(f"{TESSDATA}/tur.traineddata", "7393381111e1152420fc4092cb44eef4237580d21b92bf30d7d221aad192c6b7", "tessdata/tur.traineddata"),
    _as_is(f"{TESSDATA}/ukr.traineddata", "d59e53e2bded32f4445f124b4b00240fcac7e8044c003ab822ccb94f0b3db59b", "tessdata/ukr.traineddata"),
    _as_is(f"{TESSDATA}/vie.traineddata", "79df64caf7bcfb2a27df5042ecb6121e196eada34da774956995747636d5bfa1", "tessdata/vie.traineddata"),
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
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest.exists() and sha256_of(dest) == model["out_sha256"]:
            print(f"{dest.name} is already there")
            if not all(dest.with_name(dest.name + suffix).is_file() for suffix, _, _ in COMPRESSED):
                compress(dest)
            continue
        if dest.exists():
            print(f"{dest.name} is not the reviewed file, making it again")
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp) / f"model{dest.suffix}"
            print(f"downloading {model['url']}")
            download(model["url"], model["sha256"], raw)
            if model["quantize"]:
                print(f"quantizing into {dest}")
                done = Path(tmp) / "model.q8.onnx"
                quantize(raw, done)
                canonicalize(done)
            else:
                done = raw
            got = sha256_of(done)
            if got != model["out_sha256"]:
                raise SystemExit(f"{dest.name} differs from the reviewed file ({got}); check the onnxruntime and onnx versions")
            # copies of an older file would be served in place of the new one
            for suffix, _, _ in COMPRESSED:
                dest.with_name(dest.name + suffix).unlink(missing_ok=True)
            done.replace(dest)
        print(f"{dest.name}: {dest.stat().st_size / 1e6:.1f} MB")
        compress(dest)


if __name__ == "__main__":
    main()
