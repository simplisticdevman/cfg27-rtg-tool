/* cfb_deflate — game-faithful zlib compressor for the CFB RTG save editor.
 * Reads a raw file (decompressed chunk A) and writes a zlib stream (level 6),
 * matching the exact bytes EA's game produces. Built with the MSYS2 zlib that
 * byte-matches the game. Self-contained (static) so it runs on any Windows PC.
 *
 *   cfb_deflate <in_raw> <out_zlib>        -> compress
 *   cfb_deflate --selftest <in> <orig_zlib> -> exit 0 if compress(in)==orig_zlib, else 10
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <zlib.h>

static unsigned char *readfile(const char *path, long *n) {
    FILE *f = fopen(path, "rb");
    if (!f) { perror(path); exit(3); }
    fseek(f, 0, SEEK_END); *n = ftell(f); fseek(f, 0, SEEK_SET);
    unsigned char *b = (unsigned char *)malloc(*n);
    if (!b || fread(b, 1, *n, f) != (size_t)*n) { fprintf(stderr, "read fail\n"); exit(3); }
    fclose(f);
    return b;
}

int main(int argc, char **argv) {
    int selftest = 0, argi = 1;
    if (argc >= 2 && strcmp(argv[1], "--selftest") == 0) { selftest = 1; argi = 2; }
    if (argc - argi < 2) { fprintf(stderr, "usage: cfb_deflate [--selftest] <in> <out|orig>\n"); return 2; }

    long n = 0;
    unsigned char *src = readfile(argv[argi], &n);
    uLongf cap = compressBound((uLong)n);
    unsigned char *dst = (unsigned char *)malloc(cap);
    /* compress2 uses windowBits 15 + memLevel 8 (DEF_MEM_LEVEL) + default strategy — matches the game */
    int rc = compress2(dst, &cap, src, (uLong)n, 6);
    if (rc != Z_OK) { fprintf(stderr, "compress2 rc=%d\n", rc); return 4; }

    if (selftest) {
        long on = 0;
        unsigned char *orig = readfile(argv[argi + 1], &on);
        int match = (on == (long)cap) && (memcmp(orig, dst, cap) == 0);
        fprintf(stderr, "selftest: mine=%lu orig=%ld match=%d\n", cap, on, match);
        return match ? 0 : 10;
    }

    FILE *fo = fopen(argv[argi + 1], "wb");
    if (!fo) { perror(argv[argi + 1]); return 5; }
    fwrite(dst, 1, cap, fo);
    fclose(fo);
    printf("%lu\n", (unsigned long)cap);
    return 0;
}
