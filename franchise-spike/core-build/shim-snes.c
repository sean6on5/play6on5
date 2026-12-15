/* Minimal libretro frontend for snes9x2010 (King of 94's SNES core, with SA-1) compiled to
 * wasm32-wasi. The browser drives everything through the sx_* exports below. */
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <stdbool.h>
#include <stdarg.h>
#include "libretro.h"

#define EXPORT(name) __attribute__((export_name(#name)))

/* ---------------- frontend callbacks ------------------------------------ */
static const uint16_t *video_ptr; static unsigned video_w, video_h; static size_t video_pitch;
static int16_t audio_buf[8192 * 2]; static size_t audio_frames;
static uint16_t pads[8];
static int skip_video;

__attribute__((import_module("env"), import_name("js_log"))) void js_log(int level, const char *msg);
static void log_printf(enum retro_log_level l, const char *fmt, ...) {
  char buf[512]; va_list ap; va_start(ap, fmt); vsnprintf(buf, sizeof buf, fmt, ap); va_end(ap);
  js_log((int)l, buf);
}

static bool env_cb(unsigned cmd, void *data) {
  switch (cmd) {
    case RETRO_ENVIRONMENT_SET_PIXEL_FORMAT: return *(enum retro_pixel_format *)data == RETRO_PIXEL_FORMAT_RGB565;
    case RETRO_ENVIRONMENT_GET_LOG_INTERFACE: ((struct retro_log_callback *)data)->log = log_printf; return true;
    case RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY:
    case RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY: *(const char **)data = "/game"; return true;
    case RETRO_ENVIRONMENT_GET_VARIABLE_UPDATE: *(bool *)data = false; return true;
    case RETRO_ENVIRONMENT_GET_CAN_DUPE: *(bool *)data = true; return true;
    /* Bit 0: draw this frame. Audio is always made (the game runs the same either way). */
    case RETRO_ENVIRONMENT_GET_AUDIO_VIDEO_ENABLE: *(int *)data = (skip_video ? 0 : 1) | 2; return true;
    default: return false;
  }
}
static void video_cb(const void *d, unsigned w, unsigned h, size_t pitch) {
  if (d) { video_ptr = d; video_w = w; video_h = h; video_pitch = pitch; }
}
static void audio_sample_cb(int16_t l, int16_t r) {
  if (audio_frames < 8192) { audio_buf[audio_frames * 2] = l; audio_buf[audio_frames * 2 + 1] = r; audio_frames++; }
}
static size_t audio_batch_cb(const int16_t *d, size_t frames) {
  size_t room = 8192 - audio_frames; if (frames > room) frames = room;
  memcpy(audio_buf + audio_frames * 2, d, frames * 4); audio_frames += frames; return frames;
}
static void input_poll_cb(void) {}
static int16_t input_state_cb(unsigned port, unsigned dev, unsigned idx, unsigned id) {
  (void)idx;
  if (port >= 8) return 0;
  if (dev == RETRO_DEVICE_JOYPAD) {
    if (id == RETRO_DEVICE_ID_JOYPAD_MASK) return (int16_t)pads[port];
    return (pads[port] >> id) & 1;
  }
  return 0;
}

/* ---------------- exports ----------------------------------------------- */
EXPORT(sx_alloc) void *sx_alloc(size_t n) { return malloc(n); }
EXPORT(sx_free) void sx_free(void *p) { free(p); }

static bool inited;
/* Widescreen (6on5): columns drawn past each edge (64 = 16:9 at 384x224 with the widescreen ROM patch). */
extern void S9xSetWidescreen(int cols);
static int ws_cols;
EXPORT(sx_set_widescreen) void sx_set_widescreen(int cols) { ws_cols = cols; if (inited) S9xSetWidescreen(cols); }
/* The HUD pulled to the edges: from line y down, the HUD layer (BG1) left of x goes to the left edge,
   the rest to the right edge, on lines where something is widened. 0 = off. */
extern void S9xSetWidescreenHud(int y, int split);
EXPORT(sx_set_widescreen_hud) void sx_set_widescreen_hud(int y, int split) { S9xSetWidescreenHud(y, split); }
static uint8_t *rom_data;
/* Takes ownership of rom (allocated with sx_alloc). */
EXPORT(sx_load) int sx_load(uint8_t *rom, int size) {
  if (inited) { retro_unload_game(); retro_deinit(); free(rom_data); }
  rom_data = rom;
  retro_set_environment(env_cb);
  retro_set_video_refresh(video_cb);
  retro_set_audio_sample(audio_sample_cb);
  retro_set_audio_sample_batch(audio_batch_cb);
  retro_set_input_poll(input_poll_cb);
  retro_set_input_state(input_state_cb);
  retro_init();
  inited = true;
  S9xSetWidescreen(ws_cols);
  struct retro_game_info info = { "/game/rom.sfc", rom, (size_t)size, NULL };
  if (!retro_load_game(&info)) return 0;
  retro_set_controller_port_device(0, RETRO_DEVICE_JOYPAD);
  retro_set_controller_port_device(1, RETRO_DEVICE_JOYPAD);
  return 1;
}
EXPORT(sx_reset) void sx_reset(void) { retro_reset(); }
/* 1 = emulate frames without drawing them (headless runs); the game plays the same. */
EXPORT(sx_set_skip_video) void sx_set_skip_video(int on) { skip_video = on ? 1 : 0; }
EXPORT(sx_frame) void sx_frame(void) { audio_frames = 0; retro_run(); }
/* The pad as libretro's joypad bits: B Y Select Start Up Down Left Right A X L R (bit 0 to 11). */
EXPORT(sx_set_pad) void sx_set_pad(int port, int mask) { if (port >= 0 && port < 8) pads[port] = (uint16_t)mask; }
EXPORT(sx_video_ptr) const void *sx_video_ptr(void) { return video_ptr; }
EXPORT(sx_video_w) unsigned sx_video_w(void) { return video_w; }
EXPORT(sx_video_h) unsigned sx_video_h(void) { return video_h; }
EXPORT(sx_video_pitch) unsigned sx_video_pitch(void) { return (unsigned)video_pitch; }
EXPORT(sx_audio_ptr) const int16_t *sx_audio_ptr(void) { return audio_buf; }
EXPORT(sx_audio_frames) unsigned sx_audio_frames(void) { return (unsigned)audio_frames; }
EXPORT(sx_sample_rate) double sx_sample_rate(void) { struct retro_system_av_info a; retro_get_system_av_info(&a); return a.timing.sample_rate; }
EXPORT(sx_fps) double sx_fps(void) { struct retro_system_av_info a; retro_get_system_av_info(&a); return a.timing.fps; }
/* Work RAM ($7E0000-$7FFFFF, 128 KB) and the cartridge RAM (the SA-1's BW-RAM, $400000-). */
EXPORT(sx_ram_ptr) uint8_t *sx_ram_ptr(void) { return retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM); }
EXPORT(sx_ram_size) unsigned sx_ram_size(void) { return (unsigned)retro_get_memory_size(RETRO_MEMORY_SYSTEM_RAM); }
EXPORT(sx_sram_ptr) uint8_t *sx_sram_ptr(void) { return retro_get_memory_data(RETRO_MEMORY_SAVE_RAM); }
EXPORT(sx_sram_size) unsigned sx_sram_size(void) { return (unsigned)retro_get_memory_size(RETRO_MEMORY_SAVE_RAM); }
EXPORT(sx_state_size) unsigned sx_state_size(void) { return (unsigned)retro_serialize_size(); }
EXPORT(sx_save_state) int sx_save_state(void *buf, unsigned size) { return retro_serialize(buf, size); }
EXPORT(sx_load_state) int sx_load_state(const void *buf, unsigned size) { return retro_unserialize(buf, size); }
