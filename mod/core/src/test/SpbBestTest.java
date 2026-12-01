import net.aspir3.betterbattle.BetterBattle;
import net.aspir3.betterbattle.game.SpbTracker;
import net.aspir3.betterbattle.store.LocalDatabase;

import java.io.File;
import java.nio.file.Files;
import java.util.Arrays;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Speed Builders personal bests that must not be saved. From a player's report (Sadiedoge, 29-30 Nov 2026): after
 * a glitchy session the mod said their best on Eclipse was 5.6s, about world-record pace.
 *
 * Hypixel's perfect line carries its own time ("<name> got a perfect build in 5.6s!"), so a wrong best is a real
 * time filed under the wrong build, or another player's line taken as yours. These replay both:
 *  1. The clock started while the sidebar still showed the round before's build (Eclipse), so a quick Simple build
 *     was filed as Eclipse. Versions before 0.3.0 did this on every stale sidebar; 0.3.0 still did it when the
 *     clock came before the new theme.
 *  2. Nicked with the nick not known yet: another player's perfect line, right after one of your own placements,
 *     was taken as yours and saved at once, though you kept building and Hypixel then gave your accuracy.
 * Compile next to the core classes and run: java SpbBestTest
 */
public class SpbBestTest {
    private static int failures;

    private static void check(boolean ok, String what) {
        System.out.println((ok ? "ok    " : "FAIL  ") + what);
        if (!ok) failures++;
    }

    /** Bests kept in memory, saved the way LocalDatabase keeps them (only a faster time replaces one). */
    static final class Bests implements SpbTracker.Records {
        final Map<String, Long> pb = new HashMap<String, Long>();
        final List<String> saves = new ArrayList<String>();

        public Long personalBest(String buildId) { return pb.get(buildId); }
        public Long worldRecord(String buildId) { return "eclipse_hard".equals(buildId) ? Long.valueOf(14900) : null; }
        public String worldRecordHolder(String buildId) { return null; }

        public void savePersonalBest(String buildId, String buildName, long timeMs, double precision) {
            saves.add(buildId + "=" + timeMs);
            Long old = pb.get(buildId);
            if (old == null || timeMs < old) pb.put(buildId, timeMs);
        }
    }

    public static void main(String[] args) throws Exception {
        clockBeforeTheme();
        themeNeverArrives();
        anotherPlayersLineWhileNicked();
        guessedNickOnTrialInLaterRounds();
        realNickGuessStillCounts();
        ownLineByName();
        noTimeNoBest();
        resetLookup();
        resetInDatabase();

        System.out.println(failures == 0 ? "SpbBestTest: all passed" : "SpbBestTest: " + failures + " failed");
        if (failures > 0) System.exit(1);
    }

    /** Round 3's clock arrives in the same sidebar read as round 2's build; its own build follows a moment later. */
    static void clockBeforeTheme() {
        Bests b = new Bests();
        b.pb.put("eclipse_hard", 41250L);
        SpbTracker t = new SpbTracker("Sadiedoge", b);
        long now = 5_000_000L;
        t.onRound(2, "Eclipse", "Hard", 7, now);
        t.onBuildClock(90, now += 10_000);
        for (int i = 0; i < 40; i++) t.onPlace("minecraft:black_concrete", now += 900);
        t.onPerfect("Sadiedoge", "38.20", now += 400);
        // Judging, then a lagging client reads "Round: 3 | Time Left: 00:30 | Theme: Eclipse | Difficulty: Hard"
        now += 15_000;
        t.onRound(3, "Eclipse", "Hard", 6, now);
        t.onBuildClock(30, now);
        t.onRound(3, "Bench", "Simple", 6, now += 500);   // the round's own build, after its clock
        for (int i = 0; i < 6; i++) t.onPlace("minecraft:oak_stairs", now += 800);
        t.onPerfect("Sadiedoge", "5.6", now += 300);
        t.onRound(3, "Eclipse", "Hard", 6, now += 200);   // a stale read must not rename it back
        List<SpbTracker.Round> rounds = t.finish();

        check(b.pb.get("eclipse_hard") == 38200L, "clock first: Eclipse keeps the real 38.20s, got " + b.pb.get("eclipse_hard"));
        check(Long.valueOf(5600).equals(b.pb.get("bench_simple")), "clock first: 5.6s is filed under Bench, got " + b.pb.get("bench_simple"));
        SpbTracker.Round r3 = rounds.get(1);
        check("bench_simple".equals(r3.build) && r3.unsure == null, "clock first: round 3 is Bench, got " + r3.build + " unsure=" + r3.unsure);
    }

    /** The sidebar never shows round 3's build before the round ends: the time is kept, but isn't anyone's best. */
    static void themeNeverArrives() {
        Bests b = new Bests();
        b.pb.put("eclipse_hard", 41250L);
        SpbTracker t = new SpbTracker("Sadiedoge", b);
        long now = 6_000_000L;
        t.onRound(2, "Eclipse", "Hard", 7, now);
        t.onBuildClock(90, now += 10_000);
        t.onPlace("minecraft:black_concrete", now += 1000);
        now += 60_000;
        t.onRound(3, "Eclipse", "Hard", 6, now);
        t.onBuildClock(30, now);
        t.onPlace("minecraft:oak_stairs", now += 3000);
        t.onPerfect("Sadiedoge", "5.6", now += 2600);
        List<SpbTracker.Round> rounds = t.finish();

        check(b.pb.get("eclipse_hard") == 41250L, "stale build: Eclipse best untouched, got " + b.pb.get("eclipse_hard"));
        check(b.saves.isEmpty(), "stale build: nothing saved, got " + b.saves);
        SpbTracker.Round r3 = rounds.get(1);
        check(Boolean.TRUE.equals(r3.unsure) && r3.perfect && r3.timeMs == 5600 && !r3.newPb,
            "stale build: round kept as perfect 5.6s, marked unsure, not a best");
        check(SpbTracker.toJson(rounds).contains("\"unsure\":true") && !SpbTracker.toJson(rounds.subList(0, 1)).contains("unsure"),
            "stale build: only that round says unsure in the JSON");
    }

    /** Nicked, nick unknown: a faster player's line lands 0.3s after one of your placements. */
    static void anotherPlayersLineWhileNicked() {
        Bests b = new Bests();
        b.pb.put("eclipse_hard", 41250L);
        SpbTracker t = new SpbTracker("Sadiedoge", b);
        t.setNick(true, null);
        long now = 7_000_000L;
        t.onRound(1, "Eclipse", "Hard", 8, now);
        t.onBuildClock(90, now += 10_000);
        t.onPlace("minecraft:black_concrete", now += 5300);
        t.onPerfect("Speedy", "5.6", now += 300);         // not you: you're one block in
        check(t.hudLines(now, false).toString().contains("5.60s"), "nicked: the timer shows the guessed finish at first");
        t.onPlace("minecraft:black_concrete", now += 2000); // ...and you keep building
        check(!t.hudLines(now, false).toString().contains("5.60s"), "nicked: placing again takes the guess back");
        for (int i = 0; i < 30; i++) t.onPlace("minecraft:black_concrete", now += 900);
        t.onAccuracy("84");
        List<SpbTracker.Round> rounds = t.finish();

        SpbTracker.Round r = rounds.get(0);
        check(b.pb.get("eclipse_hard") == 41250L, "nicked: Eclipse best untouched, got " + b.pb.get("eclipse_hard"));
        check(b.saves.isEmpty(), "nicked: nothing saved, got " + b.saves);
        check(!r.perfect && r.timeMs == null && r.accuracy != null && Math.abs(r.accuracy - 0.84) < 1e-9,
            "nicked: round is 84% accurate, not perfect");
        check(r.othersPerfect == 1, "nicked: Speedy counted as another player, got " + r.othersPerfect);
        check(t.nickSeen() == null, "nicked: Speedy isn't kept as your nick, got " + t.nickSeen());
    }

    /** A wrong guess that nothing contradicted in its round is dropped when the name finishes away from your placing. */
    static void guessedNickOnTrialInLaterRounds() {
        Bests b = new Bests();
        SpbTracker t = new SpbTracker("Sadiedoge", b);
        t.setNick(true, null);
        long now = 8_000_000L;
        t.onRound(1, "Fire Exit", "Easy", 8, now);
        t.onBuildClock(40, now += 10_000);
        t.onPlace("minecraft:red_wool", now += 7000);
        t.onPerfect("Speedy", "7.4", now += 200);          // guessed as you; the round ends before anything says otherwise
        now += 30_000;
        t.onRound(2, "Eclipse", "Hard", 7, now);
        t.onBuildClock(90, now += 10_000);
        t.onPlace("minecraft:black_concrete", now += 2000);
        t.onPerfect("Speedy", "5.6", now += 3600);         // 3.6s after your last block: not you
        t.onAccuracy("70");
        List<SpbTracker.Round> rounds = t.finish();

        check(b.pb.get("eclipse_hard") == null, "on trial: no Eclipse best from Speedy's 5.6s, got " + b.pb.get("eclipse_hard"));
        check(!rounds.get(1).perfect && rounds.get(1).othersPerfect == 1, "on trial: round 2 counts Speedy as another player");
        check(t.nickSeen() == null, "on trial: Speedy dropped as your nick, got " + t.nickSeen());
    }

    /** The guess is still how a nicked player gets their own times: a line right after your last block, then nothing. */
    static void realNickGuessStillCounts() {
        Bests b = new Bests();
        SpbTracker t = new SpbTracker("Sadiedoge", b);
        t.setNick(true, null);
        long now = 9_000_000L;
        t.onRound(1, "Eclipse", "Hard", 8, now);
        t.onBuildClock(90, now += 10_000);
        for (int i = 0; i < 25; i++) t.onPlace("minecraft:black_concrete", now += 1000);
        t.onPerfect("Pr1vateNick", "25.4", now += 250);
        t.onPlace("minecraft:black_concrete", now += 500);  // a click that landed as the build completed
        now += 20_000;
        t.onRound(2, "Bench", "Simple", 7, now);
        t.onBuildClock(30, now += 10_000);
        for (int i = 0; i < 6; i++) t.onPlace("minecraft:oak_stairs", now += 1000);
        t.onPerfect("Pr1vateNick", "6.1", now += 300);
        t.finish();

        check(Long.valueOf(25400).equals(b.pb.get("eclipse_hard")), "real nick: 25.4s saved on Eclipse, got " + b.pb.get("eclipse_hard"));
        check(Long.valueOf(6100).equals(b.pb.get("bench_simple")), "real nick: 6.1s saved on Bench, got " + b.pb.get("bench_simple"));
        check("pr1vatenick".equals(t.nickSeen()), "real nick: nick learned, got " + t.nickSeen());
    }

    /** Your own name: the time is saved when the round ends, others' lines never are. */
    static void ownLineByName() {
        Bests b = new Bests();
        b.pb.put("eclipse_hard", 30000L);
        SpbTracker t = new SpbTracker("Sadiedoge", b);
        long now = 10_000_000L;
        t.onRound(1, "Eclipse", "Hard", 8, now);
        t.onBuildClock(90, now += 10_000);
        t.onPlace("minecraft:black_concrete", now += 1000);
        t.onPerfect("Speedy", "5.6", now += 200);
        for (int i = 0; i < 20; i++) t.onPlace("minecraft:black_concrete", now += 1000);
        t.onPerfect("Sadiedoge", "27.9", now += 100);
        check(b.saves.isEmpty(), "by name: not saved before the round ends");
        t.onRound(2, "Bench", "Simple", 7, now += 20_000);
        t.onBuildClock(30, now += 10_000);
        t.onPerfect("Sadiedoge", "9.9", now += 9900);
        t.finish();

        check(Long.valueOf(27900).equals(b.pb.get("eclipse_hard")), "by name: 27.9s replaces 30.0s, got " + b.pb.get("eclipse_hard"));
        check(b.saves.size() == 2, "by name: one save per best, got " + b.saves);
    }

    /** No time on the line and no clock: perfect, but no 0.00s best. */
    static void noTimeNoBest() {
        Bests b = new Bests();
        SpbTracker t = new SpbTracker("Sadiedoge", b);
        long now = 11_000_000L;
        t.onRound(1, "Eclipse", "Hard", 8, now);
        t.onPerfect("Sadiedoge", null, now += 3000);
        List<SpbTracker.Round> rounds = t.finish();
        check(b.saves.isEmpty(), "no time: nothing saved, got " + b.saves);
        check(rounds.size() == 1 && rounds.get(0).perfect && rounds.get(0).timeMs == null, "no time: round perfect without a time");
    }

    /** /bb pb reset eclipse: which of your bests that means. */
    static void resetLookup() {
        java.util.List<String> ids = Arrays.asList("bench_simple", "eclipse_hard", "eclipse_insane", "fire_exit_easy");
        check(BetterBattle.matchBuilds(ids, "eclipse_hard").equals(Arrays.asList("eclipse_hard")), "lookup: exact id");
        check(BetterBattle.matchBuilds(ids, "Eclipse Hard").equals(Arrays.asList("eclipse_hard")), "lookup: name and difficulty");
        check(BetterBattle.matchBuilds(ids, "eclipse").size() == 2, "lookup: a name on two difficulties asks which");
        check(BetterBattle.matchBuilds(ids, "Fire Exit").equals(Arrays.asList("fire_exit_easy")), "lookup: name alone");
        check(BetterBattle.matchBuilds(ids, "fire").isEmpty(), "lookup: part of a name isn't enough");
        check(BetterBattle.matchBuilds(ids, "").isEmpty(), "lookup: nothing");
    }

    /** The local copy: cleared, listed, and a real time can be set again afterwards. */
    static void resetInDatabase() throws Exception {
        File dir = Files.createTempDirectory("spb-best-test").toFile();
        try (LocalDatabase db = new LocalDatabase(dir, "test")) {
            db.savePersonalBest("eclipse_hard", "Eclipse", 5600, 1.0);
            db.savePersonalBest("bench_simple", "Bench", 9000, 1.0);
            check(db.savePersonalBest("eclipse_hard", "Eclipse", 38200, 1.0) == false, "db: a slower real time can't replace the bad one");
            check(Long.valueOf(5600).equals(db.deletePersonalBest("eclipse_hard")), "db: reset returns the cleared 5.6s");
            check(db.personalBestMs("eclipse_hard") == null && db.personalBests().size() == 1, "db: only Eclipse is gone");
            check(db.deletePersonalBest("eclipse_hard") == null, "db: clearing again finds nothing");
            check(db.savePersonalBest("eclipse_hard", "Eclipse", 38200, 1.0), "db: the next real time is saved");
            db.setWorldRecord("eclipse_hard", "Eclipse (Hard)", "Koidu", 14900L);
            check(Long.valueOf(14900).equals(db.worldRecordMs("eclipse_hard")) && "Koidu".equals(db.worldRecordHolder("eclipse_hard")),
                "db: record replaced with the server's");
            db.setWorldRecord("eclipse_hard", null, null, null);
            check(db.worldRecordMs("eclipse_hard") == null, "db: no record left");
        } finally {
            for (File f : dir.listFiles()) f.delete();
            dir.delete();
        }
    }
}
