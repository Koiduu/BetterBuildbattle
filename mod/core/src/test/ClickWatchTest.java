import java.util.List;
import java.util.Random;
import net.aspir3.betterbattle.game.ClickWatch;

public final class ClickWatchTest {
    private static int assertions;

    private static void check(boolean condition) {
        assertions++;
        if (!condition) throw new AssertionError("assertion " + assertions);
    }

    /** Clicks every {@code gapMs} (plus up to {@code jitterMs}) for {@code seconds}, from {@code startMs}. */
    private static long clickFor(ClickWatch w, long startMs, int seconds, int gapMs, int jitterMs, Random rnd) {
        long t = startMs;
        long end = startMs + seconds * 1000L;
        while (t < end) {
            w.click(t, 1_700_000_000_000L + t, "speed_builders");
            t += gapMs + (jitterMs > 0 ? rnd.nextInt(jitterMs) : 0);
        }
        return t;
    }

    public static void main(String[] args) {
        Random rnd = new Random(1);

        // A steady 25 a second for 15 seconds is caught, with very even spacing.
        ClickWatch w = new ClickWatch();
        long t = clickFor(w, 0, 15, 40, 0, rnd);
        List<ClickWatch.Run> runs = w.take(t + 3000, 1_700_000_000_000L + t + 3000);
        check(runs.size() == 1);
        ClickWatch.Run r = runs.get(0);
        check(r.seconds >= 14 && r.seconds <= 15);
        check(r.avgCps >= 24.5 && r.avgCps <= 25.5);
        check(r.intervalSdMs < 1);
        check("speed_builders".equals(r.mode));
        check(w.take(t + 9000, 0).isEmpty());   // handed over once

        // Fast but short (a 5 second burst) is not.
        w = new ClickWatch();
        t = clickFor(w, 0, 5, 40, 0, rnd);
        check(w.take(t + 3000, 0).isEmpty());

        // Long but human speed (about 12 a second) is not.
        w = new ClickWatch();
        t = clickFor(w, 0, 30, 70, 30, rnd);
        check(w.take(t + 3000, 0).isEmpty());

        // Holding a button down (5 a second) is not.
        w = new ClickWatch();
        t = clickFor(w, 0, 60, 200, 0, rnd);
        check(w.take(t + 3000, 0).isEmpty());

        // A pause in the middle splits it: two 6 second runs are both too short.
        w = new ClickWatch();
        t = clickFor(w, 0, 6, 40, 0, rnd);
        t = clickFor(w, t + 2500, 6, 40, 0, rnd);
        check(w.take(t + 3000, 0).isEmpty());

        // Randomised spacing that still averages over 20 is caught, with wider spacing.
        w = new ClickWatch();
        t = clickFor(w, 0, 20, 35, 15, rnd);
        runs = w.take(t + 3000, 0);
        check(runs.size() == 1 && runs.get(0).avgCps >= 20 && runs.get(0).intervalSdMs > 2);

        // A run still going is kept until it ends, then handed over.
        w = new ClickWatch();
        t = clickFor(w, 0, 12, 40, 0, rnd);
        check(w.take(t - 1, 0).isEmpty());
        check(w.take(t + 2000, 0).size() == 1);

        System.out.println("ClickWatchTest: " + assertions + " assertions passed");
    }
}
