#!/bin/sh
# Fetches what the Windows app speaks and listens with (about 240 MB) into models/, which is not kept in the repository.
set -e; cd "$(dirname "$0")"; from=https://github.com/k2-fsa/sherpa-onnx/releases/download
voice=sherpa-onnx-supertonic-tts-int8-2026-03-06; ears=sherpa-onnx-moonshine-base-en-quantized-2026-02-27
rm -rf models; mkdir -p models/tmp; cd models/tmp
curl -fsSLO $from/tts-models/$voice.tar.bz2; curl -fsSLO $from/asr-models/$ears.tar.bz2
tar xjf $voice.tar.bz2; tar xjf $ears.tar.bz2; mv $voice ../voice; mv $ears ../ears; cd ..; rm -rf tmp ears/test_wavs voice/README.md
curl -fsSL $from/asr-models/silero_vad.onnx -o ears/silero_vad.onnx
