Test inputs for the end-to-end suite.

- `astronaut.jpg`: portrait of astronaut Eileen Collins, a NASA photograph in the public domain (the same image scikit-image ships as `data.astronaut`), scaled down.
- `speech.flac`: a sentence spoken by the espeak-ng synthesizer, without any noise. The suite mixes noise into it at run time, so it knows exactly where the voice is and where only noise should remain.
- `astronaut.dng`: the same astronaut photograph written as a DNG raw file (an uncompressed RGGB Bayer mosaic), for the RAW decoder.
- `fixture.otf`: a tiny CFF (OpenType) font with a handful of glyphs, drawn by a script for the font converter.
- `rar3-subdirs.rar`: a RAR 3 archive with nested folders, from the test suite of [rarfile](https://github.com/markokr/rarfile) (ISC licence).
- `sample.srt`: two subtitle lines, one of them on two rows.
