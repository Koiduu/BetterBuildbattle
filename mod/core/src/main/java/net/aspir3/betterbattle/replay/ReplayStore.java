package net.aspir3.betterbattle.replay;

import com.google.gson.Gson;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.Reader;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Replays waiting to go up, one small JSON file each in config/betterbattle/replays/&lt;account&gt;/.
 * A file is written when building ends, filled in with the result when the game ends, and deleted once
 * the server has it (or after {@link #KEEP_DAYS} if it never gets there).
 */
public final class ReplayStore {
    public static final int KEEP_DAYS = 7;

    /** One saved build. Field names are what the server's POST /mod/replays takes. */
    public static final class Pending {
        public String matchNonce;
        public long capturedAt;
        public String mode, theme, mcVersion;
        public int sizeX, sizeY, sizeZ, blockCount;
        /** The BBR1 bytes, base64. */
        public String blocks;
        /** Set when the game has ended and its result is known. Only finished replays are uploaded. */
        public boolean finished;
        public Integer placement, players;
        public Double score;
        /** Upload attempts the server answered "game not found" to (the game itself may not have synced yet). */
        public int misses;
    }

    private final File dir;
    private final Gson gson = new Gson();

    public ReplayStore(File dir) {
        this.dir = dir;
    }

    public File dir() { return dir; }

    private File file(String nonce) {
        return new File(dir, nonce.replaceAll("[^A-Za-z0-9-]", "") + ".json");
    }

    public synchronized void save(Pending p) throws Exception {
        dir.mkdirs();
        File f = file(p.matchNonce), tmp = new File(dir, f.getName() + ".tmp");
        try (Writer w = new OutputStreamWriter(new FileOutputStream(tmp), StandardCharsets.UTF_8)) {
            gson.toJson(p, w);
        }
        if (f.exists() && !f.delete()) throw new java.io.IOException("couldn't replace " + f);
        if (!tmp.renameTo(f)) throw new java.io.IOException("couldn't save " + f);
    }

    public synchronized Pending load(String nonce) {
        return read(file(nonce));
    }

    private Pending read(File f) {
        if (!f.isFile()) return null;
        try (Reader r = new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8)) {
            return gson.fromJson(r, Pending.class);
        } catch (Exception e) {
            return null;
        }
    }

    /** The game ended: add its result so the replay can go up. */
    public synchronized boolean finish(String nonce, Integer placement, Integer players, Double score) throws Exception {
        Pending p = load(nonce);
        if (p == null) return false;
        p.finished = true;
        p.placement = placement;
        p.players = players;
        p.score = score;
        save(p);
        return true;
    }

    /** Finished replays, oldest first. */
    public synchronized List<Pending> ready() {
        List<Pending> out = new ArrayList<Pending>();
        File[] files = dir.listFiles();
        if (files == null) return out;
        for (File f : files) {
            if (!f.getName().endsWith(".json")) continue;
            Pending p = read(f);
            if (p != null && p.finished && p.matchNonce != null) out.add(p);
        }
        java.util.Collections.sort(out, new java.util.Comparator<Pending>() {
            public int compare(Pending a, Pending b) { return Long.compare(a.capturedAt, b.capturedAt); }
        });
        return out;
    }

    public synchronized void delete(String nonce) {
        file(nonce).delete();
    }

    /** Removes replays older than KEEP_DAYS (and broken files). Returns how many it removed. */
    public synchronized int prune(long now) {
        long cutoff = now - KEEP_DAYS * 24L * 3600L * 1000L;
        int removed = 0;
        File[] files = dir.listFiles();
        if (files == null) return 0;
        for (File f : files) {
            Pending p = f.getName().endsWith(".json") ? read(f) : null;
            long at = p == null ? f.lastModified() : p.capturedAt;
            if ((p == null || at < cutoff) && f.delete()) removed++;
        }
        return removed;
    }
}
