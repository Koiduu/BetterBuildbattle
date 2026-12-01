package net.aspir3.betterbattle.game;

import com.google.gson.Gson;
import com.google.gson.reflect.TypeToken;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Follows one Speed Builders game round by round: which build it was, how long you took,
 * whether it was perfect, what you placed and broke, and how you compared with the lobby.
 *
 * It only reads chat, the sidebar clock and your own clicks. It never shows where blocks go,
 * so the timer it feeds is just a stopwatch with your best time next to it.
 */
public final class SpbTracker {
    /** Your best and the Better Battle world record for a build, and where a new best is saved. */
    public interface Records {
        Long personalBest(String buildId);
        Long worldRecord(String buildId);
        String worldRecordHolder(String buildId);
        void savePersonalBest(String buildId, String buildName, long timeMs, double precision);
    }

    /** One round. Serialised as-is into the match's spb_rounds JSON. */
    public static final class Round {
        public int number;                 // round number, from 1
        public String build;               // build id, e.g. "chicken_coop"
        public String name;                // as Hypixel shows it, e.g. "Chicken Coop"
        public String difficulty;          // Simple, Easy, Medium, Hard, Insane
        public Integer limitMs;            // the round's time limit
        public int playersAtStart;         // players left when the round began
        public Integer timeMs;             // your perfect time; null if you didn't get a perfect build
        public Double accuracy;            // 1.0 for perfect, else what Hypixel reported, null if unknown
        public Double precision;           // needed / touched blocks, for perfect rounds
        public int placed, broken;
        public boolean perfect;
        public Integer remainingMs;        // round clock left when you finished
        public int othersPerfect;          // other players with a perfect build this round
        public int othersPerfectBefore;    // ...of whom finished before you
        public boolean oneTypeAtATime = true;
        public Long pbBeforeMs;            // your best on this build before this round
        public boolean newPb;
        // True when the sidebar never showed this round's own build (it still had the round before's), so the
        // time can't be filed under a build and isn't a best. Null, and left out of the JSON, otherwise.
        public Boolean unsure;

        transient Long wrMs;
        transient String wrHolder;

        transient long startedAt;
        transient String prevBuild;        // the round before's build, which a stale sidebar can still show
        transient String adoptedName;      // set while the perfect line was taken as yours only from its timing
        transient String currentType;
        transient Set<String> finishedTypes = new HashSet<String>();
    }

    private static final long NICK_MATCH_MS = 1500;
    private final String playerName;
    private final java.util.Set<String> selfNames = new java.util.HashSet<String>();
    private boolean nicked;
    private long lastTouchAt;
    /** Names taken as your nick only because a perfect line came right after your own placement. Still on trial. */
    private final Set<String> guessedNames = new HashSet<String>();
    /** The last round's build, so a new round still showing it can be recognised as stale. */
    private String lastBuild;
    private final List<Round> rounds = new ArrayList<Round>();
    private Records records;
    private Round current;
    private long finishedAt;
    private boolean eliminated;

    public SpbTracker(String playerName, Records records) {
        this.playerName = playerName;
        if (playerName != null) selfNames.add(playerName.toLowerCase(java.util.Locale.ROOT));
        this.records = records;
    }

    /** "Pagoda Tower" → "pagoda_tower". The server uses the same rule. */
    public static String buildId(String name) {
        String id = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "_").replaceAll("^_+|_+$", "");
        return id.isEmpty() ? "unknown" : (id.length() > 48 ? id.substring(0, 48) : id);
    }

    // ---- events

    /**
     * The sidebar shows a round and its build ("Round: 3", "Theme: Mineshaft"). Called on every sidebar
     * read; only the first call for a round number starts it. The build is on show at this point: the
     * clock starts with onBuildClock.
     */
    public void onRound(int number, String name, String difficulty, int playersLeft, long now) {
        if (eliminated) return;
        if (current != null && current.number == number) {
            // Hypixel moves the round number on a moment before the theme: for a second the sidebar shows
            // "Round: 4" with round 3's build. Until the build clock starts, the newer theme wins. After that the
            // round's build only changes while it is still the round before's (the clock got there first, e.g. on a
            // lagging client), and never back to it: a late stale theme must not rename the round.
            String id = buildId(buildKey(name, difficulty));
            if (!id.equals(current.build) && (current.startedAt == 0
                || (current.build.equals(current.prevBuild) && !id.equals(current.prevBuild)))) {
                identify(current, name, difficulty);
            }
            return;
        }
        if (current != null) lastBuild = current.build;
        closeRound();
        Round r = new Round();
        r.number = number;
        r.prevBuild = lastBuild;
        identify(r, name, difficulty);
        r.playersAtStart = playersLeft;
        current = r;
        finishedAt = 0;
    }

    private void identify(Round r, String name, String difficulty) {
        r.name = name;
        // The same build name comes up at more than one difficulty (Turret on Simple and on Easy are different
        // builds), so the difficulty is part of the id
        r.build = buildId(buildKey(name, difficulty));
        r.difficulty = difficulty;
        if (records != null) {
            r.pbBeforeMs = records.personalBest(r.build);
            r.wrMs = records.worldRecord(r.build);
            r.wrHolder = records.worldRecordHolder(r.build);
        }
        r.newPb = isNewBest(r);
    }

    /** A time that can stand as a best: perfect, timed, and filed under the round's own build. */
    private static boolean countsAsBest(Round r) {
        return r.perfect && r.timeMs != null && (r.prevBuild == null || !r.prevBuild.equals(r.build));
    }

    private static boolean isNewBest(Round r) {
        return countsAsBest(r) && (r.pbBeforeMs == null || r.timeMs < r.pbBeforeMs);
    }

    private static String buildKey(String name, String difficulty) {
        return difficulty == null ? name : name + " " + difficulty;
    }

    /**
     * The sidebar's "Time Left" clock, in seconds. Its first value in a round is the round's time limit
     * (30s on Simple up to 2 minutes on Insane) and marks the moment building starts.
     */
    public void onBuildClock(int secondsLeft, long now) {
        if (current == null || current.startedAt != 0) return;
        current.limitMs = secondsLeft * 1000;
        // The sidebar is read twice a second, so on average building began a quarter second ago.
        current.startedAt = now - 250;
    }

    /**
     * True while you are building a round: its clock has been running for a couple of seconds, and you
     * haven't finished it or been eliminated. Speed Builders drops you in from the air, so this leaves time to land.
     */
    public boolean buildingRound() {
        return current != null && current.startedAt != 0 && !current.perfect && !eliminated
            && System.currentTimeMillis() - current.startedAt > 2000;
    }

    /** "You were eliminated": no more rounds are yours. Returns the place that gives you. */
    public Integer onEliminated() {
        eliminated = true;
        return current == null || current.playersAtStart <= 0 ? null : Integer.valueOf(current.playersAtStart);
    }

    /** Someone got a perfect build. name is null for "You ...". seconds is null if the line had no time. */
    /**
     * You're playing under a Hypixel /nick, so the perfect-build line shows the nick, not your name.
     * nick may be null when we only know you're nicked.
     */
    public void setNick(boolean nicked, String nick) {
        this.nicked = nicked;
        if (nick != null && !nick.isEmpty()) selfNames.add(nick.toLowerCase(java.util.Locale.ROOT));
    }

    /** The name you show up as in this game, if it isn't your account name. */
    public String nickSeen() {
        for (String n : selfNames) if (playerName == null || !n.equalsIgnoreCase(playerName)) return n;
        return null;
    }

    public void onPerfect(String name, String seconds, long now) {
        if (current == null) return;
        String lower = name == null ? "" : name.toLowerCase(java.util.Locale.ROOT);
        // Everyone builds at once in Speed Builders and each perfect line names its player, so a line is yours by
        // name. A name only guessed from timing (below) stays on trial for the whole game.
        boolean self = lower.isEmpty() || (selfNames.contains(lower) && !guessedNames.contains(lower));
        boolean justPlaced = !current.perfect && current.placed > 0 && now - lastTouchAt <= NICK_MATCH_MS;
        boolean guessed = false;
        if (!self && guessedNames.contains(lower)) {
            // Guessed in an earlier round: yours again only if this line also comes right after your own placement.
            // Otherwise it was another player who happened to finish as you placed a block: stop counting them as you.
            if (justPlaced) self = guessed = true;
            else forgetGuess(lower);
        } else if (!self && nicked && nickSeen() == null && justPlaced) {
            // Nicked but the nick isn't known yet (once it is, only that name counts): Hypixel calls the build perfect
            // the moment the last block goes down, so a perfect line right after your own placement is probably yours.
            self = guessed = true;
            selfNames.add(lower);
            guessedNames.add(lower);
        }
        if (!self) {
            current.othersPerfect++;
            return;
        }
        if (current.perfect) return;
        current.perfect = true;
        current.adoptedName = guessed ? lower : null;
        current.accuracy = 1.0;
        current.othersPerfectBefore = current.othersPerfect;
        // Hypixel's own time from the line; only without it, the build clock. With neither there is no time.
        Long ms = null;
        if (seconds != null) {
            try {
                ms = Math.round(Double.parseDouble(seconds) * 1000.0);
            } catch (NumberFormatException ignored) {
            }
        }
        if (ms == null && current.startedAt != 0) ms = now - current.startedAt;
        current.timeMs = ms == null || ms <= 0 ? null : Integer.valueOf((int) Math.min(Integer.MAX_VALUE, ms));
        if (current.limitMs != null && current.timeMs != null) current.remainingMs = Math.max(0, current.limitMs - current.timeMs);
        int touched = current.placed + current.broken;
        current.precision = touched == 0 ? 1.0 : Math.max(0, current.placed - current.broken) / (double) touched;
        finishedAt = now;
        // Saved when the round ends, so whatever contradicts it first (an accuracy line, more placing, the round's
        // real build turning up) can still undo it
        current.newPb = isNewBest(current);
    }

    /** A perfect line taken as yours from its timing turned out to be someone else's. */
    private void undoGuessedPerfect() {
        Round r = current;
        if (r == null || r.adoptedName == null) return;
        forgetGuess(r.adoptedName);
        r.adoptedName = null;
        r.perfect = false;
        r.accuracy = null;
        r.timeMs = null;
        r.remainingMs = null;
        r.precision = null;
        r.newPb = false;
        r.othersPerfect++;
        r.othersPerfectBefore = 0;
        finishedAt = 0;
    }

    private void forgetGuess(String lower) {
        guessedNames.remove(lower);
        selfNames.remove(lower);
    }

    /** Hypixel's accuracy for a build that wasn't perfect, as a percentage. */
    public void onAccuracy(String percent) {
        if (current == null || percent == null) return;
        // Hypixel only gives your accuracy when your build wasn't perfect, so a perfect line guessed to be yours wasn't
        if (current.perfect) undoGuessedPerfect();
        if (current.perfect) return;
        try {
            current.accuracy = Math.max(0, Math.min(1, Integer.parseInt(percent) / 100.0));
        } catch (NumberFormatException ignored) {
        }
    }

    public void onPlace(String blockId) {
        onPlace(blockId, System.currentTimeMillis());
    }

    public void onPlace(String blockId, long now) {
        if (current == null) return;
        // Still placing well after a perfect line guessed to be yours: that line was someone else's
        if (current.perfect && current.adoptedName != null && now - finishedAt > NICK_MATCH_MS) undoGuessedPerfect();
        if (current.perfect) return;
        current.placed++;
        lastTouchAt = now;
        if (blockId.equals(current.currentType)) return;
        if (current.finishedTypes.contains(blockId)) current.oneTypeAtATime = false;
        if (current.currentType != null) current.finishedTypes.add(current.currentType);
        current.currentType = blockId;
    }

    public void onBreak() {
        onBreak(System.currentTimeMillis());
    }

    public void onBreak(long now) {
        if (current == null) return;
        if (current.perfect && current.adoptedName != null && now - finishedAt > NICK_MATCH_MS) undoGuessedPerfect();
        if (current.perfect) return;
        current.broken++;
        lastTouchAt = now;
    }

    /** Ends the last round and returns them all. */
    public List<Round> finish() {
        closeRound();
        return Collections.unmodifiableList(rounds);
    }

    private void closeRound() {
        // A round counts once its build clock started, even if you placed nothing.
        if (current != null && (current.startedAt != 0 || current.perfect)) {
            settle(current);
            rounds.add(current);
        }
        current = null;
    }

    /** The round is over: save its time as a best if it is one. */
    private void settle(Round r) {
        // A real time, but the sidebar only ever showed the round before's build, so which build it was isn't known
        if (r.perfect && r.timeMs != null && !countsAsBest(r)) r.unsure = Boolean.TRUE;
        r.newPb = isNewBest(r);
        if (!r.newPb || records == null) return;
        Long best = records.personalBest(r.build);   // again: it may have changed since the round began
        if (best != null && best <= r.timeMs) {
            r.newPb = false;
            return;
        }
        records.savePersonalBest(r.build, r.name, r.timeMs, r.precision == null ? 1.0 : r.precision);
    }

    // ---- the timer overlay

    /** Lines for the on-screen timer, with § colours. Empty when there's nothing to show. */
    public List<String> hudLines(long now, boolean showWorldRecord) {
        List<String> out = new ArrayList<String>();
        Round r = current;
        if (r == null) return out;
        if (r.perfect && now - finishedAt > 6000) return out;   // fade out a few seconds after finishing
        out.add("§6" + r.name + (r.difficulty == null ? "" : " §8" + r.difficulty));
        if (!r.perfect && r.startedAt == 0) {
            // The build is on show; the clock hasn't started
            out.add("§7Memorise it");
            if (r.pbBeforeMs != null) out.add("§7Best §f" + seconds(r.pbBeforeMs));
            if (showWorldRecord && r.wrMs != null) out.add("§7Record §f" + seconds(r.wrMs) + holder(r.wrHolder));
            return out;
        }
        if (r.perfect && r.timeMs == null) {
            out.add("§aPerfect");
            return out;
        }
        long ms = r.perfect ? r.timeMs : now - r.startedAt;
        if (!r.perfect && r.limitMs != null && ms > r.limitMs + 1500) return new ArrayList<String>();   // time's up: judging
        out.add((r.perfect ? "§a" : "§f") + seconds(ms) + (r.perfect && r.newPb ? " §d§lNEW BEST" : ""));
        if (r.pbBeforeMs != null) out.add("§7Best §f" + seconds(r.pbBeforeMs) + "  " + delta(ms - r.pbBeforeMs, r.perfect));
        if (showWorldRecord && r.wrMs != null) {
            // The gap comes first and the holder's name last, so a long name can't push the gap off the screen
            out.add("§7Record §f" + seconds(r.wrMs) + "  " + delta(ms - r.wrMs, r.perfect) + holder(r.wrHolder));
        }
        return out;
    }

    /** The record holder's name, cut short so the timer stays small on screen. */
    private static String holder(String name) {
        if (name == null || name.isEmpty()) return "";
        return " §8" + (name.length() > 10 ? name.substring(0, 9) + "\u2026" : name);
    }

    /** While still building, only show how far behind you are once you are behind. */
    private static String delta(long diff, boolean finished) {
        if (!finished && diff < 0) return "";
        return (diff <= 0 ? "§a-" : "§c+") + seconds(Math.abs(diff));
    }

    public static String seconds(long ms) {
        return String.format(Locale.ROOT, "%.2fs", ms / 1000.0);
    }

    // ---- JSON

    public static String toJson(List<Round> rounds) {
        return rounds.isEmpty() ? null : new Gson().toJson(rounds);
    }

    public static List<Round> fromJson(String json) {
        if (json == null || json.trim().isEmpty()) return Collections.emptyList();
        try {
            List<Round> list = new Gson().fromJson(json, new TypeToken<List<Round>>() {}.getType());
            if (list == null) return Collections.emptyList();
            List<Round> out = new ArrayList<Round>();
            for (Round r : list) if (r != null && r.build != null) out.add(r);
            return out;
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }
}
