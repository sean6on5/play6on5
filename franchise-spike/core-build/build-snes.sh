#!/bin/bash
# Builds public/snes9x.wasm from "King of 94 SNES Source" (snes9x2010 with SA-1).
# Needs Zig as the C compiler:  pip install ziglang   (no Emscripten needed).
# Run from franchise-spike/:     bash core-build/build-snes.sh [path to the source]
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC_ORIG="${1:-$HERE/../../King of 94 SNES Source}"
WORK="${TMPDIR:-/tmp}/snes9x-wasm"
rm -rf "$WORK"; mkdir -p "$WORK/obj"
cp -r "$SRC_ORIG/src" "$SRC_ORIG/libretro" "$SRC_ORIG/filter" "$WORK/"
# Widescreen (6on5, 2026-12-14): the frame drawn 64 columns past each edge when the shim asks for it.
patch -p1 -d "$WORK" < "$HERE/snes9x-widescreen.patch"
G="$WORK"; L="$G/libretro/libretro-common"
SRC="$(ls $G/src/*.c) $G/filter/snes_ntsc.c $G/libretro/libretro.c $HERE/shim-snes.c
  $L/streams/memory_stream.c $L/formats/png/rpng.c $L/formats/png/rpng_encode.c $L/formats/png/rpng_apng.c $L/file/rpng_file.c
  $L/features/features_cpu.c $L/formats/image_transfer.c $L/formats/webp/rwebp.c $L/formats/vp8/rvp8.c $L/formats/dds/rdds.c
  $L/streams/trans_stream.c $L/streams/trans_stream_pipe.c $L/streams/trans_stream_deflate.c $L/encodings/encoding_deflate.c
  $L/encodings/encoding_crc32.c $L/streams/interface_stream.c $L/streams/rzip_stream.c $L/compat/compat_posix_string.c
  $L/compat/compat_strcasestr.c $L/compat/compat_snprintf.c $L/compat/compat_strl.c $L/compat/fopen_utf8.c
  $L/encodings/encoding_utf.c $L/file/file_path.c $L/file/file_path_io.c $L/memmap/memalign.c $L/streams/file_stream.c
  $L/streams/file_stream_transforms.c $L/string/stdstring.c $L/string/rstrtod.c $L/time/rtime.c $L/vfs/vfs_implementation.c"
INC="-I$G/libretro -I$G/src -I$L/include"
DEF="-DSTATIC_LINKING -D__LIBRETRO__ -DHAVE_RPNG -DHAVE_RWEBP -DHAVE_RDDS -DINLINE=inline -DFRONTEND_SUPPORTS_RGB565 -DRIGHTSHIFT_IS_SAR -DNDEBUG -D_WASI_EMULATED_SIGNAL -D_WASI_EMULATED_MMAN -D_WASI_EMULATED_PROCESS_CLOCKS"
CC="python3 -m ziglang cc"
pids=(); fail=0
for f in $SRC; do
  o="$WORK/obj/$(echo "$f" | md5sum | cut -c1-10).o"
  ( $CC -target wasm32-wasi -O2 -w $INC $DEF -c "$f" -o "$o" 2>"$o.log" || echo "FAILED $f" ) &
  pids+=($!)
  if (( ${#pids[@]} >= 8 )); then wait ${pids[0]}; pids=("${pids[@]:1}"); fi
done
wait
for l in "$WORK"/obj/*.log; do [ -s "$l" ] && { echo "== $l"; head -20 "$l"; }; done
$CC -target wasm32-wasi -O2 -mexec-model=reactor "$WORK"/obj/*.o -o "$HERE/../public/snes9x.wasm" \
  -Wl,--initial-memory=67108864 -Wl,--max-memory=268435456 -Wl,--strip-debug -lwasi-emulated-signal -lwasi-emulated-mman -lwasi-emulated-process-clocks
ls -la "$HERE/../public/snes9x.wasm"
