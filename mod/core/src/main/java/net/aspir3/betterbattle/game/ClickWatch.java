package net.aspir3.betterbattle.game;

import java.util.ArrayList;
import java.util.List;

/**
 * Counts the player's own block clicks (place and break) per second and notes long, steady runs at a click rate
 * people can't hold up by hand. Holding a mouse button down gives about 5 a second, so only separate clicks count.
 * A run is kept when every second in it has at least {@link #SECOND_MIN} clicks, it lasts {@link #MIN_SECONDS}
 * or more, and it averages {@link #AVG_MIN} or more. The server decides what to do with it.
 */
public final class ClickWatch {
    public static final int SECOND_MIN = 16;
    public static final int MIN_SECONDS = 10;
    public static final double AVG_MIN = 20.0;

    /** One long run of fast clicking. */
    public static final class Run {
        public long startedAt;      // wall clock, ms
        public int seconds;
        public int clicks;
        public double avgCps;
        public int minCps, maxCps;
        public double intervalMeanMs, intervalSdMs;   // spacing between clicks: autoclickers are very even
        public String mode;
    }

    private long curSec = Long.MIN_VALUE;
    private int curCount;
    private long lastClickMs = -1;
    // spacing between clicks in the current second (Welford)
    private int secN; private double secMean, secM2;

    private long runStartMs = -1;
    private int runSeconds, runClicks, runMin = Integer.MAX_VALUE, runMax;
    private int runN; private double runMean, runM2;
    private String mode;

    private final List<Run> found = new ArrayList<Run>();

    /** A click at this time (ms, any steady clock), in this game mode. */
    public synchronized void click(long ms, long wallMs, String gameMode) {
        long sec = Math.floorDiv(ms, 1000L);
        if (curSec == Long.MIN_VALUE) curSec = sec;
        if (sec != curSec) {
            closeSecond(wallMs - (ms - curSec * 1000L));
            if (sec > curSec + 1) endRun();   // a quiet second in between
            curSec = sec;
        }
        if (lastClickMs >= 0) {
            long gap = ms - lastClickMs;
            if (gap >= 0 && gap < 1000) {
                secN++;
                double d = gap - secMean;
                secMean += d / secN;
                secM2 += d * (gap - secMean);
            }
        }
        lastClickMs = ms;
        curCount++;
        mode = gameMode;
    }

    private void closeSecond(long secondWallStart) {
        if (curCount >= SECOND_MIN) {
            if (runSeconds == 0) runStartMs = secondWallStart;
            runSeconds++;
            runClicks += curCount;
            runMin = Math.min(runMin, curCount);
            runMax = Math.max(runMax, curCount);
            if (secN > 0) {   // merge this second's spacing into the run's
                int n = runN + secN;
                double d = secMean - runMean;
                runMean += d * secN / n;
                runM2 += secM2 + d * d * runN * (double) secN / n;
                runN = n;
            }
        } else {
            endRun();
        }
        curCount = 0;
        secN = 0; secMean = 0; secM2 = 0;
    }

    private void endRun() {
        if (runSeconds >= MIN_SECONDS && runClicks / (double) runSeconds >= AVG_MIN) {
            Run r = new Run();
            r.startedAt = runStartMs;
            r.seconds = runSeconds;
            r.clicks = runClicks;
            r.avgCps = Math.round(runClicks * 10.0 / runSeconds) / 10.0;
            r.minCps = runMin;
            r.maxCps = runMax;
            r.intervalMeanMs = Math.round(runMean * 10) / 10.0;
            r.intervalSdMs = runN > 1 ? Math.round(Math.sqrt(runM2 / (runN - 1)) * 10) / 10.0 : 0;
            r.mode = mode;
            found.add(r);
            while (found.size() > 20) found.remove(0);
        }
        runSeconds = 0; runClicks = 0; runMin = Integer.MAX_VALUE; runMax = 0; runStartMs = -1;
        runN = 0; runMean = 0; runM2 = 0;
    }

    /** Ends whatever is going on (round over, left the server) and hands over the runs found. */
    public synchronized List<Run> take(long ms, long wallMs) {
        if (curSec != Long.MIN_VALUE) {
            long sec = Math.floorDiv(ms, 1000L);
            // Only once a whole second has gone by with no click; a run still going stays open
            if (sec >= curSec + 2) {
                closeSecond(wallMs - (ms - curSec * 1000L));
                curSec = Long.MIN_VALUE;
                lastClickMs = -1;
            }
            if (curSec == Long.MIN_VALUE) endRun();
        }
        List<Run> out = new ArrayList<Run>(found);
        found.clear();
        return out;
    }
}
