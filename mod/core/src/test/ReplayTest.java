import net.aspir3.betterbattle.game.GameStateMachine;
import net.aspir3.betterbattle.game.MatchRecord;
import net.aspir3.betterbattle.game.PlotTracker;
import net.aspir3.betterbattle.parse.ChatParser;
import net.aspir3.betterbattle.replay.BuildReplay;
import net.aspir3.betterbattle.replay.ReplayCapture;
import net.aspir3.betterbattle.replay.ReplayStore;

import java.io.File;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 3D build replays:
 *  - the BBR1 format reads back exactly, and a fixed sample decodes the same here as in the API's test
 *  - a capture keeps positions relative to the plot, trims empty layers and gives up on unloaded plots
 *  - only the building modes are saved, and finished replays wait in the store until the game's result is in
 *  - voting reaching your own plot is reported once (the round screenshot is taken then)
 */
public class ReplayTest {
    private static int checks;

    private static void check(boolean ok, String what) {
        checks++;
        if (!ok) throw new AssertionError(what);
    }

    /**
     * 3 x 2 x 2: a stone floor with one oak stair on top at (1,1,0). Made with BuildReplay.encode and checked
     * in api/src/lib/replayFormat.test.ts too, so the mod and the server read the format the same way.
     */
    static final String FIXTURE = "QkJSMR+LCAAAAAAAAP9jZGZiYubNzcxLTS5KTCuxSsws4kfwikvy81KVEPz8xOz44hKgmuLotMTkzLx027z8opKMWEY2BkYmRgYWAMKRhnxOAAAA";

    public static void main(String[] args) throws Exception {
        roundTrip();
        fixture();
        capture();
        modesAndStore();
        ownPlotShown();
        legacyStates();
        System.out.println("ReplayTest: " + checks + " assertions passed");
    }

    private static void roundTrip() throws Exception {
        int sx = 5, sy = 4, sz = 3;
        String[] cells = new String[sx * sy * sz];
        Arrays.fill(cells, BuildReplay.AIR);
        for (int i = 0; i < sx * sz; i++) cells[i] = "minecraft:white_terracotta";
        cells[sx * sz + 2] = "minecraft:oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]";
        cells[cells.length - 1] = "minecraft:glowstone";
        byte[] data = BuildReplay.encode(sx, sy, sz, cells);
        BuildReplay.Decoded d = BuildReplay.decode(data);
        check(d.sizeX == sx && d.sizeY == sy && d.sizeZ == sz, "size reads back");
        check(d.palette.get(0).equals(BuildReplay.AIR), "air is palette entry 0");
        for (int i = 0; i < cells.length; i++) check(d.palette.get(d.cells[i]).equals(cells[i]), "cell " + i + " reads back");
        check(d.at(2, 1, 0).startsWith("minecraft:oak_stairs[facing=east"), "properties are kept");

        // A full Teams plot of one block costs almost nothing
        int big = 41 * 51 * 41;
        String[] flat = new String[big];
        Arrays.fill(flat, "minecraft:stone");
        check(BuildReplay.encode(41, 51, 41, flat).length < 200, "one run compresses to a few bytes");

        boolean refused = false;
        try {
            BuildReplay.decode(new byte[] {'N', 'O', 'P', 'E', 0});
        } catch (java.io.IOException e) {
            refused = true;
        }
        check(refused, "anything without the BBR1 header is refused");
    }

    static String[] fixtureCells() {
        String[] cells = new String[3 * 2 * 2];
        Arrays.fill(cells, BuildReplay.AIR);
        for (int i = 0; i < 6; i++) cells[i] = "minecraft:stone";
        cells[(1 * 2 + 0) * 3 + 1] = "minecraft:oak_stairs[facing=north]";
        return cells;
    }

    private static void fixture() throws Exception {
        if (args0("--print-fixture")) {
            System.out.println(java.util.Base64.getEncoder().encodeToString(BuildReplay.encode(3, 2, 2, fixtureCells())));
        }
        BuildReplay.Decoded d = BuildReplay.decode(java.util.Base64.getDecoder().decode(FIXTURE));
        String[] want = fixtureCells();
        check(d.sizeX == 3 && d.sizeY == 2 && d.sizeZ == 2, "fixture size");
        for (int i = 0; i < want.length; i++) check(d.palette.get(d.cells[i]).equals(want[i]), "fixture cell " + i);
        check(d.palette.size() == 3, "fixture palette is air, stone, stair");
    }

    private static boolean args0(String flag) {
        return flag.equals(System.getProperty("replay.flag"));
    }

    private static void capture() {
        // A 20 x 20 plot at x 100..119, z -50..-31, floor at y 10, with a 2-block tower near one corner
        final Map<String, String> world = new HashMap<String, String>();
        for (int x = 100; x <= 119; x++) for (int z = -50; z <= -31; z++) world.put(x + "," + 10 + "," + z, "minecraft:white_terracotta");
        world.put("101,11,-49", "minecraft:oak_planks");
        world.put("101,12,-49", "minecraft:glass");
        // Someone else's plot next door must never end up in the file
        world.put("125,11,-40", "minecraft:diamond_block");
        BuildReplay.BlockSource src = new BuildReplay.BlockSource() {
            public String blockAt(int x, int y, int z) {
                String b = world.get(x + "," + y + "," + z);
                return b == null ? BuildReplay.AIR : b;
            }
        };
        PlotTracker plot = new PlotTracker(100, -50, 119, -31, 10);
        ReplayStore.Pending p = ReplayCapture.capture(src, plot, "11111111-2222-3333-4444-555555555555", "solo", "Pirates", "26.3", 1000L);
        check(p != null, "a solo plot is captured");
        check(p.sizeX == 20 && p.sizeZ == 20, "x and z cover the plot, got " + p.sizeX + "x" + p.sizeZ);
        check(p.sizeY == 3, "empty layers above the tower are cut, got " + p.sizeY);
        check(p.blockCount == 400 + 2, "floor plus two blocks, got " + p.blockCount);
        BuildReplay.Decoded d;
        try {
            d = BuildReplay.decode(java.util.Base64.getDecoder().decode(p.blocks));
        } catch (Exception e) {
            throw new AssertionError(e);
        }
        check(d.at(1, 1, 1).equals("minecraft:oak_planks"), "positions are relative to the plot corner");
        check(d.at(1, 2, 1).equals("minecraft:glass"), "the second layer");
        check(!d.palette.contains("minecraft:diamond_block"), "nothing outside the plot");

        check(ReplayCapture.capture(src, plot, "n", "gtb", "x", "26.3", 0) == null, "Guess the Build isn't saved");
        check(ReplayCapture.capture(src, plot, "n", "speed_builders", "x", "26.3", 0) == null, "Speed Builders isn't saved");
        check(ReplayCapture.capture(src, null, "n", "solo", "x", "26.3", 0) == null, "no plot found, nothing saved");

        BuildReplay.BlockSource gone = new BuildReplay.BlockSource() {
            public String blockAt(int x, int y, int z) { return null; }
        };
        check(ReplayCapture.capture(gone, plot, "n", "solo", "x", "26.3", 0) == null, "an unloaded plot isn't saved as empty");
    }

    private static void modesAndStore() throws Exception {
        File dir = Files.createTempDirectory("bbr").toFile();
        ReplayStore store = new ReplayStore(new File(dir, "acct"));
        ReplayStore.Pending p = new ReplayStore.Pending();
        p.matchNonce = "11111111-2222-3333-4444-555555555555";
        p.capturedAt = System.currentTimeMillis();
        p.mode = "solo";
        p.blocks = FIXTURE;
        store.save(p);
        check(store.ready().isEmpty(), "not uploaded before the game's result is in");
        check(store.finish(p.matchNonce, 3, 12, 140.0), "result added");
        List<ReplayStore.Pending> ready = store.ready();
        check(ready.size() == 1 && ready.get(0).placement == 3 && ready.get(0).score == 140.0, "finished replay is ready with its result");
        check(store.prune(System.currentTimeMillis()) == 0, "a fresh replay is kept");
        check(store.prune(System.currentTimeMillis() + (ReplayStore.KEEP_DAYS + 1) * 86400000L) == 1, "an old one is pruned");
        check(store.ready().isEmpty(), "and gone");
    }

    private static void ownPlotShown() throws Exception {
        ChatParser parser = new ChatParser(new InputStreamReader(
            ReplayTest.class.getResourceAsStream("/betterbattle/patterns.json"), StandardCharsets.UTF_8));
        final int[] shown = {0};
        final List<MatchRecord> done = new ArrayList<MatchRecord>();
        GameStateMachine game = new GameStateMachine(parser, new GameStateMachine.Listener() {
            public void onStateChanged(GameStateMachine.State state) {}
            public void onMatchFinished(MatchRecord m) { done.add(m); }
            public void onOwnPlotShown() { shown[0]++; }
        }, "26.3", "Koidu");
        String bb = "BUILD BATTLE";
        game.onSidebar(bb, Arrays.asList("Time: 05:00", "", "Theme:", "Pirates", "", "Players: 12", "", "Mode: Solo"));
        game.onChat("Build something relevant to the theme: Pirates");
        String nonce = game.matchNonce();
        check(nonce != null, "a running game has its nonce");
        game.onChat("Vote for your competitors' plots!");
        game.onChat("Builder: someone");
        check(shown[0] == 0, "someone else's plot isn't yours");
        game.onChat("Builder: Koidu");
        check(shown[0] == 1, "your own plot is reported");
        game.onChat("Builder: other");
        game.onChat("Your Score: 95");
        game.onChat("(4th Place)");
        game.onChat("Reward Summary");
        check(shown[0] == 1, "reported once");
        check(done.size() == 1 && nonce.equals(done.get(0).nonce), "the saved game has the same nonce as the replay");
    }

    private static void legacyStates() {
        Map<String, String> stair = new HashMap<String, String>();
        stair.put("facing", "east");
        stair.put("half", "bottom");
        stair.put("shape", "straight");
        check(net.aspir3.betterbattle.legacy.LegacyIds.modernState("minecraft:oak_stairs", 0, stair)
            .equals("minecraft:oak_stairs[facing=east,half=bottom,shape=straight]"), "1.8.9 stairs keep their shape");
        Map<String, String> slab = new HashMap<String, String>();
        slab.put("half", "top");
        slab.put("variant", "stone");
        check(net.aspir3.betterbattle.legacy.LegacyIds.modernState("minecraft:stone_slab", 8 | 0, slab)
            .equals("minecraft:smooth_stone_slab[type=top]"), "slab half is the modern type");
        check(net.aspir3.betterbattle.legacy.LegacyIds.modernState("minecraft:double_stone_slab", 0, new HashMap<String, String>())
            .equals("minecraft:smooth_stone_slab[type=double]"), "double slabs");
        Map<String, String> torch = new HashMap<String, String>();
        torch.put("facing", "north");
        check(net.aspir3.betterbattle.legacy.LegacyIds.modernState("minecraft:torch", 0, torch)
            .equals("minecraft:wall_torch[facing=north]"), "a torch on a wall is a wall torch");
        Map<String, String> wool = new HashMap<String, String>();
        wool.put("color", "red");
        check(net.aspir3.betterbattle.legacy.LegacyIds.modernState("minecraft:wool", 14, wool).equals("minecraft:red_wool"),
            "colour moves into the id, nothing else to add");
    }
}
