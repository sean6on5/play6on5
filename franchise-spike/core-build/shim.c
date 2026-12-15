/* Minimal libretro frontend for Genesis Plus GX compiled to wasm32-wasi.
 * The browser drives everything through the gx_* exports below. */
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <stdbool.h>
#include <stdarg.h>
#include "libretro.h"

#define EXPORT(name) __attribute__((export_name(#name)))

extern unsigned char work_ram[];

/* ---------------- in-memory file stream (only the ROM is ever read) ------ */
#include <sys/types.h>
#include <streams/file_stream.h>
struct RFILE { const uint8_t *data; ssize_t size; ssize_t pos; };
static uint8_t *rom_data; static ssize_t rom_size;
static RFILE rom_file;

RFILE *filestream_open(const char *path, unsigned mode, ssize_t hints) {
  (void)hints;
  if (mode != RFILE_MODE_READ || !rom_data || strcmp(path, "/game/rom.bin") != 0) return NULL;
  rom_file.data = rom_data; rom_file.size = rom_size; rom_file.pos = 0;
  return &rom_file;
}
int filestream_close(RFILE *f) { (void)f; return 0; }
ssize_t filestream_seek(RFILE *f, ssize_t off, int whence) {
  if (whence == SEEK_SET) f->pos = off; else if (whence == SEEK_CUR) f->pos += off; else f->pos = f->size + off;
  return 0;
}
ssize_t filestream_tell(RFILE *f) { return f->pos; }
ssize_t filestream_read(RFILE *f, void *buf, size_t len) {
  ssize_t n = (ssize_t)len;
  if (f->pos + n > f->size) n = f->size - f->pos;
  if (n <= 0) return 0;
  memcpy(buf, f->data + f->pos, (size_t)n); f->pos += n; return n;
}
ssize_t filestream_write(RFILE *f, const void *b, size_t l) { (void)f; (void)b; (void)l; return -1; }

/* ---------------- frontend callbacks ------------------------------------ */
static const uint16_t *video_ptr; static unsigned video_w, video_h; static size_t video_pitch;
static int16_t audio_buf[8192 * 2]; static size_t audio_frames;
static uint16_t pads[8];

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
    return (pads[port] >> id) & 1;
  }
  return 0;
}

/* ---------------- exports ----------------------------------------------- */
EXPORT(gx_alloc) void *gx_alloc(size_t n) { return malloc(n); }
EXPORT(gx_free) void gx_free(void *p) { free(p); }

static bool inited;
/* Takes ownership of rom (allocated with gx_alloc). */
EXPORT(gx_load) int gx_load(uint8_t *rom, int size) {
  if (inited) { retro_unload_game(); retro_deinit(); free(rom_data); }
  rom_data = rom; rom_size = size;
  retro_set_environment(env_cb);
  retro_set_video_refresh(video_cb);
  retro_set_audio_sample(audio_sample_cb);
  retro_set_audio_sample_batch(audio_batch_cb);
  retro_set_input_poll(input_poll_cb);
  retro_set_input_state(input_state_cb);
  retro_init();
  inited = true;
  struct retro_game_info info = { "/game/rom.bin", rom, (size_t)size, NULL };
  if (!retro_load_game(&info)) return 0;
  retro_set_controller_port_device(0, RETRO_DEVICE_JOYPAD);
  retro_set_controller_port_device(1, RETRO_DEVICE_JOYPAD);
  return 1;
}
EXPORT(gx_reset) void gx_reset(void) { retro_reset(); }
/* 1 = emulate frames without drawing them (headless runs); the game plays the same. */
int gx_skip_video = 0;
EXPORT(gx_set_skip_video) void gx_set_skip_video(int on) { gx_skip_video = on ? 1 : 0; }
EXPORT(gx_frame) void gx_frame(void) { audio_frames = 0; retro_run(); }
EXPORT(gx_set_pad) void gx_set_pad(int port, int mask) { if (port >= 0 && port < 8) pads[port] = (uint16_t)mask; }
EXPORT(gx_video_ptr) const void *gx_video_ptr(void) { return video_ptr; }
EXPORT(gx_video_w) unsigned gx_video_w(void) { return video_w; }
EXPORT(gx_video_h) unsigned gx_video_h(void) { return video_h; }
EXPORT(gx_video_pitch) unsigned gx_video_pitch(void) { return (unsigned)video_pitch; }
EXPORT(gx_audio_ptr) const int16_t *gx_audio_ptr(void) { return audio_buf; }
EXPORT(gx_audio_frames) unsigned gx_audio_frames(void) { return (unsigned)audio_frames; }
EXPORT(gx_sample_rate) double gx_sample_rate(void) { struct retro_system_av_info a; retro_get_system_av_info(&a); return a.timing.sample_rate; }
EXPORT(gx_fps) double gx_fps(void) { struct retro_system_av_info a; retro_get_system_av_info(&a); return a.timing.fps; }
/* 68000 work RAM, $FF0000-$FFFFFF. Genesis Plus GX keeps it byte-swapped in
 * 16-bit words on little-endian hosts, so address a is at work_ram[a ^ 1]. */
EXPORT(gx_ram_ptr) uint8_t *gx_ram_ptr(void) { return work_ram; }
EXPORT(gx_state_size) unsigned gx_state_size(void) { return (unsigned)retro_serialize_size(); }
EXPORT(gx_save_state) int gx_save_state(void *buf, unsigned size) { return retro_serialize(buf, size); }
EXPORT(gx_load_state) int gx_load_state(const void *buf, unsigned size) { return retro_unserialize(buf, size); }

/* CD image streams (file_stream_transforms) are never used for a cartridge game. */
RFILE *rfopen(const char *p, char *m) { (void)p; (void)m; return NULL; }
int rfclose(RFILE *f) { (void)f; return 0; }
char *rfgets(char *b, int n, RFILE *f) { (void)b; (void)n; (void)f; return NULL; }
size_t rfread(void *b, size_t s, size_t n, RFILE *f) { (void)b; (void)s; (void)n; (void)f; return 0; }
int rfseek(RFILE *f, long o, int w) { (void)f; (void)o; (void)w; return -1; }
long rftell(RFILE *f) { (void)f; return -1; }
