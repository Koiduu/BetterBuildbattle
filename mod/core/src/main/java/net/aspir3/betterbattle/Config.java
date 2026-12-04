package net.aspir3.betterbattle;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.Reader;
import java.io.Writer;
import java.nio.charset.StandardCharsets;

/** config/betterbattle/config.json */
public final class Config {
    public String apiBase = "https://battle.aspir3.net/bb/v1";
    public String website = "https://battle.aspir3.net";
    public boolean toasts = true;
    public boolean chatMessages = true;
    /** Track games on any server, not just Hypixel (for testing). */
    public boolean anyServer = false;
    /** Save the votes you cast, for your end-of-year Build Battle Wrapped. */
    public boolean shareVotes = true;
    /** Set once the player has been told about vote saving. */
    public boolean votesNoticeShown = false;
    /** Write chat and scoreboard lines to debug.log while in a game. */
    public boolean debug = false;

    // ---- Build Battle update features. All of them can be switched off to play normally.
    /** Speed Builders stopwatch with your best time next to it. */
    public boolean spbTimer = true;
    /** Special challenge: hide Guess the Build's word hint (the "_ _ _" line above the hotbar). */
    public boolean challengeNoHints = false;
    /** Special challenge: every block is plain white. Fabric only. */
    public boolean challengeNoTextures = false;
    /** Also show the Better Battle world record on the stopwatch. */
    public boolean spbShowRecord = true;
    public boolean pinnedAchievementsHud = true;
    private java.util.List<String> pinnedAchievements = new java.util.ArrayList<String>();
    /** A short summary in chat after each game. */
    public boolean recap = true;
    /** Open the What's New page once after the mod updates. */
    public boolean whatsNew = true;
    /** Say in chat when you finish a weekly challenge. */
    public boolean weeklyAlerts = true;
    /** Say in chat when a newer version of the mod is out. Nothing is ever downloaded automatically. */
    public boolean updateNotices = true;
    /** Save a screenshot of your build when each round's building time ends. Kept for 15 days. */
    public boolean roundScreenshots = true;
    /** Save the blocks of your own plot when building ends and upload them, so the website can show it in 3D. */
    public boolean saveReplays = true;
    /** The dark, pink-accented look of battle.aspir3.net: a resource pack built into the mod, plus the mod's own screens. */
    public boolean uiTheme = true;
    /** Pop-ups when someone asks to join your lobby, the host answers you, or a lobby slot frees up. */
    public boolean lobbyNotifications = true;
    /** For slower PCs: far fewer heads drawn at once in the Head Database, which is the heaviest screen. */
    public boolean lowEndMode = false;
    /**
     * Sync with battle.aspir3.net: uploads games, My heads, /bb rank, crews, lobbies, voice and teammate pings.
     * Logging in uses Minecraft's own login check (the token goes to Mojang's session server, never to us).
     * Off: the mod never touches the login token and keeps everything on this PC. A download chosen
     * with this off on the website sets it off the first time the mod starts (see DOWNLOAD_DEFAULTS).
     */
    public boolean onlineFeatures = true;
    /** Guess the Build: a private marker on players whose guessing looks unusual, with the evidence. */
    public boolean gtbMarkers = true;
    /** Teams only: callouts and block markers to and from a teammate who also has Better Battle. */
    public boolean teammatePings = true;
    /** The version whose What's New page was last shown. */
    public String lastSeenVersion = "";

    /** One on/off setting as the Settings screen shows it. */
    public static final class Toggle {
        public final String label, help;
        private final java.lang.reflect.Field field;

        /** True for the toggle that switches this Config field. */
        public boolean is(String fieldName) {
            return field.getName().equals(fieldName);
        }

        Toggle(String fieldName, String label, String help) {
            try {
                this.field = Config.class.getField(fieldName);
            } catch (NoSuchFieldException e) {
                throw new IllegalStateException(e);
            }
            this.label = label;
            this.help = help;
        }

        public boolean get(Config c) {
            try {
                return field.getBoolean(c);
            } catch (IllegalAccessException e) {
                return false;
            }
        }

        public void flip(Config c) {
            try {
                field.setBoolean(c, !field.getBoolean(c));
            } catch (IllegalAccessException ignored) {
            }
            c.save();
        }
    }

    /** Everything the Settings screen lets you switch, in order. */
    public static final java.util.List<Toggle> TOGGLES = java.util.Collections.unmodifiableList(java.util.Arrays.asList(
        new Toggle("onlineFeatures", "Online features", "Sync games, My heads, rank, crews and lobbies. Uses Minecraft's login check with Mojang. Applies when you next join"),
        new Toggle("uiTheme", "Better Battle look", "Dark menus in the colours of battle.aspir3.net (reloads textures)"),
        new Toggle("lowEndMode", "Low-end mode", "Fewer heads on screen at once in the Head Database, for slower PCs"),
        new Toggle("roundScreenshots", "Round screenshots", "Save a picture of your build each round, kept for 15 days (/bb shots)"),
        new Toggle("saveReplays", "Save 3D replays of my builds", "Upload your own plot after each round for the website's 3D view. Private unless you share it"),
        new Toggle("spbTimer", "Speed Builders timer", "A stopwatch with your best time while you build"),
        new Toggle("spbShowRecord", "Show world record", "Put the Better Battle record on the timer too"),
        new Toggle("pinnedAchievementsHud", "Pinned achievements HUD", "Keep up to three achievement goals on screen"),
        new Toggle("teammatePings", "Teammate pings", "Teams only: send callouts and block markers to a teammate with the mod"),
        new Toggle("recap", "Game recap in chat", "A short summary after each game"),
        new Toggle("toasts", "Achievement pop-ups", "The box in the corner when you unlock one"),
        new Toggle("chatMessages", "Chat messages", "Achievement and sync messages in chat"),
        new Toggle("lobbyNotifications", "Lobby notifications", "Pop-ups for join requests, answers and free lobby slots"),
        new Toggle("weeklyAlerts", "Weekly challenge alerts", "Tell me when I finish a weekly challenge"),
        new Toggle("whatsNew", "What's New after updates", "Show the patch notes once after the mod updates"),
        new Toggle("gtbMarkers", "Unusual guessing hints", "Guess the Build: mark players whose guessing looks unusual (only you see it)"),
        new Toggle("challengeNoHints", "Challenge: no word hint", "Hide Guess the Build's word hint above the hotbar"),
        new Toggle("challengeNoTextures", "Challenge: no textures", "Every block is plain white (Fabric only, reloads textures)"),
        new Toggle("updateNotices", "Update notices", "Tell me in chat when a newer version is out"),
        new Toggle("shareVotes", "Save my votes", "Keep the votes you cast for Build Battle Wrapped")));

    private transient File file;

    public static Config load(File dir) {
        File f = new File(dir, "config.json");
        boolean firstRun = !f.exists();
        Config c = null;
        if (f.exists()) {
            try (Reader r = new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8)) {
                c = new Gson().fromJson(r, Config.class);
            } catch (Exception ignored) {
                // a broken file just falls back to defaults
            }
        }
        if (c == null) c = new Config();
        if (firstRun) c.applyDownloadDefaults();
        c.file = f;
        c.normalizePins();
        c.save();
        return c;
    }

    /** Written into the jar by battle.aspir3.net when a player customises the download. Absent in a normal jar. */
    public static final String DOWNLOAD_DEFAULTS = "/betterbattle-download.json";

    private void applyDownloadDefaults() {
        java.io.InputStream in = Config.class.getResourceAsStream(DOWNLOAD_DEFAULTS);
        if (in == null) return;
        try (Reader r = new InputStreamReader(in, StandardCharsets.UTF_8)) {
            com.google.gson.JsonObject o = new Gson().fromJson(r, com.google.gson.JsonObject.class);
            if (o != null && o.has("online") && o.get("online").isJsonPrimitive()) onlineFeatures = o.get("online").getAsBoolean();
        } catch (Exception ignored) {
            // a broken file leaves the normal defaults
        }
    }

    public synchronized java.util.List<String> pinnedAchievements() {
        normalizePins();
        return new java.util.ArrayList<String>(pinnedAchievements);
    }

    private void normalizePins() {
        java.util.List<String> clean = new java.util.ArrayList<String>();
        if (pinnedAchievements != null) for (String id : pinnedAchievements) {
            if (id != null && net.aspir3.betterbattle.achieve.Catalog.get(id) != null && !clean.contains(id) && clean.size() < 3) clean.add(id);
        }
        pinnedAchievements = clean;
    }

    public synchronized boolean pin(String id) {
        normalizePins();
        net.aspir3.betterbattle.achieve.Catalog.Entry e = net.aspir3.betterbattle.achieve.Catalog.get(id);
        if (e == null || e.secret || pinnedAchievements.contains(id) || pinnedAchievements.size() >= 3) return false;
        pinnedAchievements.add(id);
        save();
        return true;
    }

    public synchronized void unpin(String id) {
        normalizePins();
        if (pinnedAchievements.remove(id)) save();
    }

    public synchronized void removeUnlockedPins(java.util.Collection<String> unlocked) {
        normalizePins();
        if (pinnedAchievements.removeAll(unlocked)) save();
    }

    public synchronized void save() {
        try (Writer w = new OutputStreamWriter(new FileOutputStream(file), StandardCharsets.UTF_8)) {
            new GsonBuilder().setPrettyPrinting().create().toJson(this, w);
        } catch (Exception ignored) {
        }
    }
}
