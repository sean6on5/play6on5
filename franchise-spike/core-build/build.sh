#!/bin/bash
# Builds public/gpgx.wasm from "King of 94 Genesis Source Code" (Genesis Plus GX).
# Needs Zig as the C compiler:  pip install ziglang   (no Emscripten needed).
# Run from franchise-spike/:     bash core-build/build.sh
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC_ORIG="$HERE/../../King of 94 Genesis Source Code"
WORK="${TMPDIR:-/tmp}/gpgx-wasm"
rm -rf "$WORK"; mkdir -p "$WORK/obj"
cp -r "$SRC_ORIG/core" "$SRC_ORIG/libretro" "$WORK/"
G="$WORK"

# Small changes for a cartridge-only WebAssembly build:
#  1. no 68000 address-error emulation (it needs setjmp/longjmp, which plain wasm lacks)
sed -i 's/#define M68K_EMULATE_ADDRESS_ERROR  OPT_ON/#define M68K_EMULATE_ADDRESS_ERROR  OPT_OFF/' "$G/core/m68k/m68kconf.h"
sed -i 's|^#include <setjmp.h>|typedef long jmp_buf[8]; /* wasm build: address errors not emulated */|' "$G/core/m68k/m68k.h"
#  2. never probe the ROM as a CD image
sed -i 's|  size = cdd_load(filename, (char \*)(cart.rom));|  size = 0; /* wasm build: cartridges only */|' "$G/core/loadrom.c"

#  3. let the page skip drawing frames (for fast headless runs): gx_skip_video in shim.c
sed -i 's|     system_frame_gen(0);|     { extern int gx_skip_video; system_frame_gen(gx_skip_video); }|' "$G/libretro/libretro.c"

SRC="$(ls $G/core/*.c $G/core/z80/*.c $G/core/m68k/*.c $G/core/ntsc/*.c $G/core/sound/*.c $G/core/input_hw/*.c $G/core/cd_hw/*.c $G/core/cart_hw/*.c $G/core/cart_hw/svp/*.c) $G/libretro/libretro.c $G/libretro/scrc32.c $HERE/shim.c"
INC="-I$G/core -I$G/core/z80 -I$G/core/m68k -I$G/core/ntsc -I$G/core/sound -I$G/core/input_hw -I$G/core/cd_hw -I$G/core/cart_hw -I$G/core/cart_hw/svp -I$G/libretro -I$G/libretro/libretro-common/include"
DEF="-DLSB_FIRST -DBYTE_ORDER=LITTLE_ENDIAN -D__LIBRETRO__ -DUSE_16BPP_RENDERING -DFRONTEND_SUPPORTS_RGB565 -DHAVE_SYS_PARAM_H -DNDEBUG"
CC="python3 -m ziglang cc"
pids=()
for f in $SRC; do
  o="$WORK/obj/$(echo "$f" | md5sum | cut -c1-10).o"
  $CC -target wasm32-wasi -O2 -w $INC $DEF "-DINLINE=static inline" -c "$f" -o "$o" &
  pids+=($!)
  if (( ${#pids[@]} >= 8 )); then wait ${pids[0]}; pids=("${pids[@]:1}"); fi
done
wait
$CC -target wasm32-wasi -O2 -mexec-model=reactor "$WORK"/obj/*.o -o "$HERE/../public/gpgx.wasm" \
  -Wl,--initial-memory=67108864 -Wl,--max-memory=268435456 -Wl,--strip-debug
ls -la "$HERE/../public/gpgx.wasm"
