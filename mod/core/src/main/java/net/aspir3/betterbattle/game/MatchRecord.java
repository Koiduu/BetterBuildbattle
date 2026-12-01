package net.aspir3.betterbattle.game;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** One finished game. Built by GameStateMachine, stored by LocalDatabase, sent by SyncService. */
public final class MatchRecord {
    public String nonce = UUID.randomUUID().toString();
    public long playedAt;
    public String mode;            // solo | teams | pro | gtb | speed_builders
    public String theme;
    public Integer placement;
    public Integer players;
    public Double score;
    public String grade;
    public int durationSec;
    public int blocksPlaced;
    public int blocksBroken;
    public static final int LEGENDARY_VOTE = 18;   // highest vote one player can give
    public final Map<String, Integer> palette = new LinkedHashMap<String, Integer>();
    public String spbRoundsJson;   // set from SpbTracker when the game ends
    /** Speed Builders rounds (live games only; a game read back from the database has just the JSON). */
    public final transient List<SpbTracker.Round> spbRounds = new ArrayList<SpbTracker.Round>();
    /** One-off challenges this game met, even ones already unlocked. Weekly challenges count from these. */
    public final transient List<String> tags = new ArrayList<String>();
    public transient int gtbRounds;
    public transient int gtbCorrect;
    public transient Integer gtbFastestGuessMs;
    /** A Hypixel private game: Hypixel doesn't count it, so neither does Better Battle (not saved or synced). */
    public transient boolean privateGame;

    // Filled in by the loader adapter while the build is going on
    public String mcVersion;                 // "26.3" or "1.8.9"
    public boolean flew;                     // player flew at any point while building
    public boolean jumped;
    public boolean couldFly;                 // the server allowed flight at some point (so not flying was a choice)
    public boolean reachedHeightLimit;       // placed a block on the plot's top layer
    public String floor;                     // floor block at the end of the build
    public int floorChanges;
    public int backdropChanges;
    public static final List<String> VOTES = java.util.Arrays.asList(
        "super_poop", "poop", "meh", "ok", "good", "epic", "legendary");

    /** One vote this player cast while voting on other builds. */
    public static final class Vote {
        public int round;
        public String vote;       // super_poop, poop, meh, ok, good, epic, legendary
        public String builder;    // null if Hypixel didn't show who built it
        public long at;
    }

    /** The player's own votes, last vote per round. */
    public final List<Vote> votes = new ArrayList<Vote>();

    /** Creative tab of each placed block ("building", "colored", "natural", "functional", "redstone"). */
    public final Map<String, String> blockTabs = new LinkedHashMap<String, String>();

    public boolean won() { return placement != null && placement == 1; }

    public void countBlock(String blockId) {
        Integer c = palette.get(blockId);
        palette.put(blockId, c == null ? 1 : c + 1);
        blocksPlaced++;
    }

    /** Speed Builders precision: blocks the build needs / blocks actually touched. 1.0 = no wasted moves. */
    public static double precision(int blocksNeeded, int placed, int broken) {
        int touched = placed + broken;
        return touched == 0 ? 0 : Math.min(1.0, blocksNeeded / (double) touched);
    }

    /** Players who could vote on your build: everyone except you, and your teammate in Teams. */
    public int voters() {
        if (players == null) return 0;
        return Math.max(0, players - ("teams".equals(mode) ? 2 : 1));
    }

    /** Best possible score: every voter gives Legendary (18). */
    public Integer maxScore() {
        int v = voters();
        return v == 0 ? null : v * LEGENDARY_VOTE;
    }

    /** Crowd score 0.0 – 1.0. Only for voted modes (solo, teams, pro). */
    public Double crowdScore() {
        Integer max = maxScore();
        if (score == null || max == null || "gtb".equals(mode) || "speed_builders".equals(mode)) return null;
        return Math.min(1.0, score / max);
    }

    public String votesJson() {
        if (votes.isEmpty()) return null;
        return new com.google.gson.Gson().toJson(votes);
    }

    public String paletteJson() {
        StringBuilder sb = new StringBuilder("{");
        boolean first = true;
        for (Map.Entry<String, Integer> e : palette.entrySet()) {
            if (!first) sb.append(',');
            sb.append('"').append(e.getKey().replace("\"", "")).append("\":").append(e.getValue());
            first = false;
        }
        return sb.append('}').toString();
    }

    public static MatchRecord fromRow(ResultSet r) throws SQLException {
        MatchRecord m = new MatchRecord();
        m.nonce = r.getString("nonce");
        m.playedAt = r.getLong("played_at");
        m.mode = r.getString("mode");
        m.theme = r.getString("theme");
        int pl = r.getInt("placement"); m.placement = r.wasNull() ? null : pl;
        int pc = r.getInt("players"); m.players = r.wasNull() ? null : pc;
        double sc = r.getDouble("score"); m.score = r.wasNull() ? null : sc;
        m.grade = r.getString("grade");
        m.durationSec = r.getInt("duration_sec");
        m.blocksPlaced = r.getInt("blocks_placed");
        m.blocksBroken = r.getInt("blocks_broken");
        m.spbRoundsJson = r.getString("spb_rounds");
        m.spbRounds.addAll(SpbTracker.fromJson(m.spbRoundsJson));
        String tags = r.getString("tags");
        if (tags != null && !tags.isEmpty()) m.tags.addAll(java.util.Arrays.asList(tags.split(",")));
        m.gtbCorrect = r.getInt("gtb_correct");
        String votes = r.getString("votes");
        if (votes != null) {
            MatchRecord.Vote[] parsed = new com.google.gson.Gson().fromJson(votes, MatchRecord.Vote[].class);
            if (parsed != null) m.votes.addAll(java.util.Arrays.asList(parsed));
        }
        // palette stays as JSON text on the way out; SyncService sends it raw
        return m;
    }
}
