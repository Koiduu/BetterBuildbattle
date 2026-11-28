package net.aspir3.betterbattle;

import net.aspir3.betterbattle.achieve.Catalog;

/** What the core needs from the game. One implementation per Minecraft version. */
public interface Platform {
    /** Ask Mojang's session server to vouch for this player (runs on the sync thread). */
    void joinServer(String serverId) throws Exception;

    void runOnMainThread(Runnable task);

    /** Show the achievement toast. Called on the main thread. */
    void showAchievement(Catalog.Entry achievement);

    /** Print a chat line. Uses § colour codes. Called on the main thread. */
    void chat(String message);

    /** Open a text page (What's New, Last Game...). Called on the main thread. */
    void openPage(net.aspir3.betterbattle.pages.Pages.Page page);

    /** Save a picture of the game screen to this file (a round screenshot). Called on the main thread; Forge does nothing. */
    default void screenshot(java.io.File file) {
    }

    /**
     * The block state at a position in the world the player is in, as a modern id with its properties
     * ("minecraft:oak_stairs[facing=east,half=bottom]"), or null if that chunk isn't loaded. Main thread only.
     * Used to save the player's own plot after building ends.
     */
    default String blockAt(int x, int y, int z) {
        return null;
    }
}
