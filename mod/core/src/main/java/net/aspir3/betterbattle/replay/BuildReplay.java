package net.aspir3.betterbattle.replay;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

/**
 * The blocks of one finished build, as a small file the website can draw in 3D.
 *
 * Only ever the player's OWN plot, read after the building time is over, so it can't help anyone build.
 *
 * Format "BBR1" (the same in {@code api/src/lib/replayFormat.ts} and {@code web/replay.js}):
 * <pre>
 *   "BBR1"                                       4 bytes, not compressed
 *   gzip(
 *     varint version (1)
 *     varint sizeX, sizeY, sizeZ                 cells are ordered x fastest, then z, then y (bottom layer first)
 *     varint paletteCount                        entry 0 is always "minecraft:air"
 *     paletteCount x (varint byteLength, UTF-8)  modern block states: "minecraft:oak_stairs[facing=east,half=bottom]"
 *     runs until sizeX*sizeY*sizeZ cells: varint paletteIndex, varint runLength
 *   )
 * </pre>
 */
public final class BuildReplay {
    private BuildReplay() {}

    public static final String AIR = "minecraft:air";
    public static final int VERSION = 1;
    private static final byte[] MAGIC = {'B', 'B', 'R', '1'};
    /** Bigger than any Hypixel plot (41 x 51 x 41 in Teams), so nothing real is ever turned away. */
    public static final int MAX_SIDE = 64;
    public static final int MAX_PALETTE = 4096;

    /** Where blocks come from: the game's world on each loader, or a test. Null means "not loaded". */
    public interface BlockSource {
        String blockAt(int x, int y, int z);
    }

    /** A captured build: cells in replay order (x fastest, then z, then y). */
    public static final class Capture {
        public final int sizeX, sizeY, sizeZ;
        public final String[] cells;
        public final int nonAir;

        Capture(int sizeX, int sizeY, int sizeZ, String[] cells, int nonAir) {
            this.sizeX = sizeX;
            this.sizeY = sizeY;
            this.sizeZ = sizeZ;
            this.cells = cells;
            this.nonAir = nonAir;
        }

        public byte[] encode() {
            return BuildReplay.encode(sizeX, sizeY, sizeZ, cells);
        }
    }

    /**
     * Reads every block in the box (inclusive bounds), bottom layer first, and cuts off the empty layers on top.
     * Returns null when much of the plot isn't loaded (the player was already moved away) or nothing was built.
     */
    public static Capture capture(BlockSource src, int minX, int minY, int minZ, int maxX, int maxY, int maxZ) {
        int sx = maxX - minX + 1, sy = maxY - minY + 1, sz = maxZ - minZ + 1;
        if (sx < 1 || sy < 1 || sz < 1 || sx > MAX_SIDE || sy > MAX_SIDE || sz > MAX_SIDE) return null;
        String[] cells = new String[sx * sy * sz];
        int unloaded = 0, nonAir = 0, topUsed = -1;
        for (int y = 0; y < sy; y++) {
            for (int z = 0; z < sz; z++) {
                for (int x = 0; x < sx; x++) {
                    String b = src.blockAt(minX + x, minY + y, minZ + z);
                    if (b == null) {
                        unloaded++;
                        b = AIR;
                    }
                    if (isAir(b)) b = AIR;
                    else {
                        nonAir++;
                        topUsed = y;
                    }
                    cells[(y * sz + z) * sx + x] = b;
                }
            }
        }
        if (unloaded * 4 > cells.length || topUsed < 0) return null;
        int keepY = topUsed + 1;
        if (keepY < sy) {
            String[] trimmed = new String[sx * keepY * sz];
            System.arraycopy(cells, 0, trimmed, 0, trimmed.length);
            cells = trimmed;
        }
        return new Capture(sx, keepY, sz, cells, nonAir);
    }

    static boolean isAir(String b) {
        return b.equals(AIR) || b.equals("minecraft:cave_air") || b.equals("minecraft:void_air") || b.startsWith("minecraft:air[");
    }

    public static byte[] encode(int sx, int sy, int sz, String[] cells) {
        if (cells.length != sx * sy * sz) throw new IllegalArgumentException("cells don't match the size");
        Map<String, Integer> index = new HashMap<String, Integer>();
        List<String> palette = new ArrayList<String>();
        palette.add(AIR);
        index.put(AIR, 0);
        int[] ids = new int[cells.length];
        for (int i = 0; i < cells.length; i++) {
            String b = cells[i] == null ? AIR : cells[i];
            Integer id = index.get(b);
            if (id == null) {
                if (palette.size() >= MAX_PALETTE) {
                    id = 0;   // absurd palette: drop the extra kinds rather than fail
                } else {
                    id = palette.size();
                    palette.add(b);
                    index.put(b, id);
                }
            }
            ids[i] = id;
        }
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            out.write(MAGIC);
            GZIPOutputStream gz = new GZIPOutputStream(out);
            writeVarint(gz, VERSION);
            writeVarint(gz, sx);
            writeVarint(gz, sy);
            writeVarint(gz, sz);
            writeVarint(gz, palette.size());
            for (String p : palette) {
                byte[] bytes = p.getBytes(StandardCharsets.UTF_8);
                writeVarint(gz, bytes.length);
                gz.write(bytes);
            }
            int i = 0;
            while (i < ids.length) {
                int run = 1;
                while (i + run < ids.length && ids[i + run] == ids[i]) run++;
                writeVarint(gz, ids[i]);
                writeVarint(gz, run);
                i += run;
            }
            gz.finish();
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);   // a ByteArrayOutputStream never throws
        }
    }

    /** A replay read back: the palette and one palette index per cell. */
    public static final class Decoded {
        public int sizeX, sizeY, sizeZ;
        public final List<String> palette = new ArrayList<String>();
        public int[] cells;

        public String at(int x, int y, int z) {
            return palette.get(cells[(y * sizeZ + z) * sizeX + x]);
        }
    }

    public static Decoded decode(byte[] data) throws IOException {
        if (data.length < 4 || data[0] != 'B' || data[1] != 'B' || data[2] != 'R' || data[3] != '1') {
            throw new IOException("not a Better Battle replay");
        }
        InputStream in = new GZIPInputStream(new ByteArrayInputStream(data, 4, data.length - 4));
        Decoded d = new Decoded();
        int version = readVarint(in);
        if (version != VERSION) throw new IOException("replay version " + version);
        d.sizeX = readVarint(in);
        d.sizeY = readVarint(in);
        d.sizeZ = readVarint(in);
        if (d.sizeX < 1 || d.sizeY < 1 || d.sizeZ < 1 || d.sizeX > MAX_SIDE || d.sizeY > MAX_SIDE || d.sizeZ > MAX_SIDE) {
            throw new IOException("bad size");
        }
        int n = readVarint(in);
        if (n < 1 || n > MAX_PALETTE) throw new IOException("bad palette");
        for (int i = 0; i < n; i++) {
            int len = readVarint(in);
            if (len > 256) throw new IOException("bad palette entry");
            byte[] b = new byte[len];
            int off = 0;
            while (off < len) {
                int r = in.read(b, off, len - off);
                if (r < 0) throw new IOException("truncated");
                off += r;
            }
            d.palette.add(new String(b, StandardCharsets.UTF_8));
        }
        d.cells = new int[d.sizeX * d.sizeY * d.sizeZ];
        int i = 0;
        while (i < d.cells.length) {
            int id = readVarint(in), run = readVarint(in);
            if (id >= n || run < 1 || i + run > d.cells.length) throw new IOException("bad run");
            for (int k = 0; k < run; k++) d.cells[i++] = id;
        }
        return d;
    }

    static void writeVarint(OutputStream out, int v) throws IOException {
        while ((v & ~0x7F) != 0) {
            out.write((v & 0x7F) | 0x80);
            v >>>= 7;
        }
        out.write(v);
    }

    static int readVarint(InputStream in) throws IOException {
        int value = 0, shift = 0;
        while (true) {
            int b = in.read();
            if (b < 0) throw new IOException("truncated");
            value |= (b & 0x7F) << shift;
            if ((b & 0x80) == 0) return value;
            shift += 7;
            if (shift > 28) throw new IOException("varint too long");
        }
    }
}
