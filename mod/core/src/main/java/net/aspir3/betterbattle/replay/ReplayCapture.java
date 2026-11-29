package net.aspir3.betterbattle.replay;

import net.aspir3.betterbattle.game.PlotTracker;

/** Turns the player's own plot into a {@link ReplayStore.Pending} replay. */
public final class ReplayCapture {
    private ReplayCapture() {}

    /** Modes where you build your own plot and the crowd scores it. Guess the Build and Speed Builders aren't. */
    public static boolean replayable(String mode) {
        return "solo".equals(mode) || "teams".equals(mode) || "pro".equals(mode);
    }

    /**
     * Reads the plot from its floor layer up to the height limit. Positions are relative to the plot's corner,
     * never world coordinates. Returns null if the plot couldn't be read or is empty.
     */
    public static ReplayStore.Pending capture(BuildReplay.BlockSource world, PlotTracker plot, String nonce,
                                              String mode, String theme, String mcVersion, long now) {
        if (plot == null || nonce == null || !replayable(mode)) return null;
        BuildReplay.Capture c = BuildReplay.capture(world, plot.minX(), plot.floorY(), plot.minZ(),
            plot.maxX(), plot.floorY() + PlotTracker.PLOT_HEIGHT, plot.maxZ());
        if (c == null) return null;
        ReplayStore.Pending p = new ReplayStore.Pending();
        p.matchNonce = nonce;
        p.capturedAt = now;
        p.mode = mode;
        p.theme = theme;
        p.mcVersion = mcVersion;
        p.sizeX = c.sizeX;
        p.sizeY = c.sizeY;
        p.sizeZ = c.sizeZ;
        p.blockCount = c.nonAir;
        p.blocks = java.util.Base64.getEncoder().encodeToString(c.encode());
        return p;
    }
}
