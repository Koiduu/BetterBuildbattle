package net.aspir3.betterbattle.forge;

import com.mojang.authlib.GameProfile;
import net.aspir3.betterbattle.BetterBattle;
import net.aspir3.betterbattle.Platform;
import net.aspir3.betterbattle.achieve.Catalog;
import net.aspir3.betterbattle.forge.ui.AchievementToasts;
import net.aspir3.betterbattle.forge.ui.MenuScreen;
import net.aspir3.betterbattle.forge.ui.SpbTimerOverlay;
import net.aspir3.betterbattle.forge.ui.PinnedAchievementsHud;
import net.aspir3.betterbattle.forge.ui.TextPageScreen;
import net.aspir3.betterbattle.forge.ui.ThemedScreens;
import net.aspir3.betterbattle.pages.Pages;
import net.aspir3.betterbattle.game.GameStateMachine;
import net.aspir3.betterbattle.game.JumpTracker;
import net.aspir3.betterbattle.legacy.LegacyIds;
import net.minecraft.block.Block;
import net.minecraft.block.state.IBlockState;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiScreen;
import net.minecraft.client.network.NetworkPlayerInfo;
import net.minecraft.client.settings.KeyBinding;
import net.minecraft.creativetab.CreativeTabs;
import net.minecraft.init.Blocks;
import net.minecraft.init.Items;
import net.minecraft.item.ItemBlock;
import net.minecraft.item.ItemStack;
import net.minecraft.scoreboard.Score;
import net.minecraft.scoreboard.ScoreObjective;
import net.minecraft.scoreboard.ScorePlayerTeam;
import net.minecraft.scoreboard.Scoreboard;
import net.minecraft.util.BlockPos;
import net.minecraft.util.ChatComponentText;
import net.minecraft.util.EnumChatFormatting;
import net.minecraftforge.client.ClientCommandHandler;
import net.minecraftforge.client.event.ClientChatReceivedEvent;
import net.minecraftforge.client.event.RenderGameOverlayEvent;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.entity.player.PlayerInteractEvent;
import net.minecraftforge.fml.client.registry.ClientRegistry;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.event.FMLInitializationEvent;
import net.minecraftforge.fml.common.event.FMLPreInitializationEvent;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import net.minecraftforge.fml.common.gameevent.TickEvent;
import net.minecraftforge.fml.common.network.FMLNetworkEvent;
import org.lwjgl.input.Keyboard;

import java.io.File;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ConcurrentLinkedQueue;

@Mod(modid = BetterBattle.MOD_ID, name = "Better Battle", version = BetterBattleForge.VERSION,
    clientSideOnly = true, acceptedMinecraftVersions = "[1.8.9]")
public class BetterBattleForge implements Platform {
    public static final String VERSION = "0.3.0";
    public static final String MC_VERSION = "1.8.9";
    static final String PREFIX = "§d§lBetter Battle §8» §7";

    private static BetterBattleForge instance;

    private File configDir;
    private BetterBattle core;
    private KeyBinding menuKey;
    private KeyBinding pingWheelKey, blockPingKey;
    private final ConcurrentLinkedQueue<PacketWatcher.BlockChange> blockChanges = new ConcurrentLinkedQueue<PacketWatcher.BlockChange>();
    private GuiScreen pendingScreen;
    private boolean connected, joined, plotFound;
    private int plotTries, ticks;
    private final JumpTracker jumpTracker = new JumpTracker();

    public static BetterBattleForge get() {
        return instance;
    }

    @Mod.EventHandler
    public void preInit(FMLPreInitializationEvent event) {
        instance = this;
        configDir = event.getModConfigurationDirectory();
    }

    @Mod.EventHandler
    public void init(FMLInitializationEvent event) {
        core = BetterBattle.init(this, configDir, VERSION, MC_VERSION);
        ThemePack.install();
        menuKey = new KeyBinding("key.betterbattle.menu", Keyboard.KEY_B, "key.category.betterbattle");
        ClientRegistry.registerKeyBinding(menuKey);
        pingWheelKey = new KeyBinding("key.betterbattle.ping_wheel", Keyboard.KEY_G, "key.category.betterbattle");
        blockPingKey = new KeyBinding("key.betterbattle.block_ping", Keyboard.KEY_V, "key.category.betterbattle");
        ClientRegistry.registerKeyBinding(pingWheelKey);
        ClientRegistry.registerKeyBinding(blockPingKey);
        ClientCommandHandler.instance.registerCommand(new BbCommand(this));
        MinecraftForge.EVENT_BUS.register(this);
        MinecraftForge.EVENT_BUS.register(new AchievementToasts());
        MinecraftForge.EVENT_BUS.register(new net.aspir3.betterbattle.forge.ui.LobbyToasts());
        MinecraftForge.EVENT_BUS.register(new net.aspir3.betterbattle.forge.ui.PingToasts());
        MinecraftForge.EVENT_BUS.register(new SpbTimerOverlay());
        MinecraftForge.EVENT_BUS.register(new PinnedAchievementsHud());
        MinecraftForge.EVENT_BUS.register(new ThemedScreens());
    }

    BetterBattle core() {
        return core;
    }

    /** The B menu, or What's New on the first press after an update (Back goes to the menu). */
    GuiScreen menu() {
        MenuScreen menu = new MenuScreen(null);
        return core.takeWhatsNew() ? new TextPageScreen(menu, BetterBattle.get().whatsNewPage()) : menu;
    }

    /** Opens on the next tick, after the chat box has closed. */
    public void openLater(GuiScreen screen) {
        pendingScreen = screen;
    }

    @SubscribeEvent
    public void onConnect(FMLNetworkEvent.ClientConnectedToServerEvent event) {
        // Network thread: just hook the pipeline. Joining happens on the first tick with a player.
        PacketWatcher.install(event.manager, blockChanges);
        connected = true;
        joined = false;
    }

    @SubscribeEvent
    public void onDisconnect(FMLNetworkEvent.ClientDisconnectionFromServerEvent event) {
        Minecraft.getMinecraft().addScheduledTask(new Runnable() {
            public void run() {
                connected = false;
                joined = false;
                core.onLeave();
            }
        });
    }

    @SubscribeEvent
    public void onChat(ClientChatReceivedEvent event) {
        if (event.type == 2) {   // action bar
            if (core.onActionBar(event.message.getUnformattedText())) event.setCanceled(true);
            return;
        }
        core.onChat(event.message.getUnformattedText());
    }

    @SubscribeEvent
    public void onInteract(PlayerInteractEvent event) {
        if (!event.world.isRemote || !core.active()) return;
        Minecraft mc = Minecraft.getMinecraft();
        if (event.entityPlayer != mc.thePlayer) return;
        if (event.action != PlayerInteractEvent.Action.RIGHT_CLICK_AIR) core.onOwnClick();
        if (event.action == PlayerInteractEvent.Action.LEFT_CLICK_BLOCK) {
            // Left-clicking a block breaks it. Measure Twice and Speed Builders precision count these.
            if (!event.world.isAirBlock(event.pos)) core.game().onOwnBlockBroken();
            return;
        }
        ItemStack held = mc.thePlayer.getHeldItem();
        if (held == null || event.action != PlayerInteractEvent.Action.RIGHT_CLICK_BLOCK) return;

        String id = null;
        String tab = null;
        if (held.getItem() == Items.water_bucket) id = "minecraft:water";
        else if (held.getItem() == Items.lava_bucket) id = "minecraft:lava";
        else if (held.getItem() instanceof ItemBlock) {
            Block block = ((ItemBlock) held.getItem()).getBlock();
            id = LegacyIds.modern(Block.blockRegistry.getNameForObject(block).toString(), held.getItem().getMetadata(held.getMetadata()));
            CreativeTabs creative = block.getCreativeTabToDisplayOn();
            if (creative == CreativeTabs.tabBlock) tab = "building";
            else if (creative == CreativeTabs.tabRedstone) tab = "redstone";
        }
        if (id == null) return;
        BlockPos target = event.pos;
        if (!event.world.getBlockState(target).getBlock().isReplaceable(event.world, target)) target = target.offset(event.face);
        core.game().onOwnBlockPlaced(id, tab, target.getY());
    }

    @SubscribeEvent
    public void onTick(TickEvent.ClientTickEvent event) {
        if (event.phase != TickEvent.Phase.END) return;
        Minecraft mc = Minecraft.getMinecraft();

        while (menuKey.isPressed()) pendingScreen = menu();
        Pings.tick(mc, core, pingWheelKey, blockPingKey);
        if (pendingScreen != null) {
            mc.displayGuiScreen(pendingScreen);
            pendingScreen = null;
        }

        if (connected && !joined && mc.thePlayer != null) {
            joined = true;
            GameProfile profile = mc.getSession().getProfile();
            String address = mc.getCurrentServerData() == null ? "singleplayer" : mc.getCurrentServerData().serverIP;
            core.onJoin(address, profile.getId(), profile.getName());
            plotFound = false;
        }

        if (!core.active() || mc.thePlayer == null || mc.theWorld == null) {
            blockChanges.clear();
            jumpTracker.reset();
            return;
        }
        GameStateMachine game = core.game();
        ticks++;

        PacketWatcher.BlockChange change;
        while ((change = blockChanges.poll()) != null) game.onBlockUpdate(change.x, change.y, change.z, change.block);

        if (ticks % 10 == 0) readSidebar(mc);
        if (ticks % 100 == 0) readTabList(mc);

        boolean jumped = jumpTracker.update(mc.thePlayer.onGround, mc.thePlayer.motionY,
            mc.gameSettings.keyBindJump.isKeyDown(), mc.thePlayer.isOnLadder(),
            mc.thePlayer.isInWater() || mc.thePlayer.isInLava(), mc.thePlayer.capabilities.isFlying);
        if (game.state() == GameStateMachine.State.BUILDING) {
            if (mc.thePlayer.capabilities.allowFlying) game.onCanFly();
            if (mc.thePlayer.capabilities.isFlying) game.onFlying();
            if (jumped) game.onJumping();
            if (!plotFound && plotTries++ < 200 && ticks % 5 == 0) findPlot(mc);
        } else {
            plotFound = false;
            plotTries = 0;
        }
    }

    private void readSidebar(Minecraft mc) {
        Scoreboard board = mc.theWorld.getScoreboard();
        ScoreObjective objective = board.getObjectiveInDisplaySlot(1);
        if (objective == null) {
            core.onSidebar("", new ArrayList<String>());
            return;
        }
        List<Score> scores = new ArrayList<Score>(board.getSortedScores(objective));
        List<String> lines = new ArrayList<String>();
        for (int i = scores.size() - 1; i >= 0; i--) {
            String owner = scores.get(i).getPlayerName();
            if (owner == null || owner.startsWith("#")) continue;
            ScorePlayerTeam team = board.getPlayersTeam(owner);
            lines.add(strip(ScorePlayerTeam.formatPlayerName(team, owner)));
        }
        core.onSidebar(strip(objective.getDisplayName()), lines);
    }

    private void readTabList(Minecraft mc) {
        if (mc.getNetHandler() == null) return;
        Collection<NetworkPlayerInfo> infos = mc.getNetHandler().getPlayerInfoMap();
        List<UUID> players = new ArrayList<UUID>();
        for (NetworkPlayerInfo info : infos) {
            UUID id = info.getGameProfile().getId();
            if (id != null && id.version() == 4) players.add(id);   // NPCs use other UUID versions
        }
        core.onTabList(players);
        NetworkPlayerInfo self = mc.getNetHandler().getPlayerInfo(mc.getSession().getProfile().getId());
        if (self != null) core.onOwnTabName(self.getGameProfile().getName());
        markUnusualGuessers(infos);
    }

    /** What each marked player's tab name was before the marker, and the name we put there. */
    private final java.util.Map<UUID, net.minecraft.util.IChatComponent[]> tabMarks = new java.util.HashMap<UUID, net.minecraft.util.IChatComponent[]>();

    /**
     * Guess the Build: a small yellow "(!)" after the tab-list name of a player whose guessing looks unusual.
     * Only this player sees it, and it goes away with the setting or outside Guess the Build. Hypixel may
     * rewrite a tab name at any time, so the mark is put back when it's gone.
     */
    private void markUnusualGuessers(Collection<NetworkPlayerInfo> infos) {
        java.util.Set<UUID> present = new java.util.HashSet<UUID>();
        for (NetworkPlayerInfo info : infos) {
            UUID id = info.getGameProfile().getId();
            if (id == null) continue;
            present.add(id);
            String name = info.getGameProfile().getName();
            boolean mark = core.unusualGuessing(name) != null;
            net.minecraft.util.IChatComponent[] was = tabMarks.get(id);
            if (!mark) {
                if (was != null) {
                    if (info.getDisplayName() == was[1]) info.setDisplayName(was[0]);
                    tabMarks.remove(id);
                }
                continue;
            }
            if (was != null && info.getDisplayName() == was[1]) continue;   // still marked
            net.minecraft.util.IChatComponent original = info.getDisplayName();
            String base = original != null ? original.getFormattedText() : ScorePlayerTeam.formatPlayerName(info.getPlayerTeam(), name);
            net.minecraft.util.IChatComponent marked = new ChatComponentText(base + " §e(!)");
            info.setDisplayName(marked);
            tabMarks.put(id, new net.minecraft.util.IChatComponent[] {original, marked});
        }
        tabMarks.keySet().retainAll(present);
    }

    private void findPlot(Minecraft mc) {
        BlockPos feet = new BlockPos(mc.thePlayer.posX, mc.thePlayer.posY, mc.thePlayer.posZ);
        int floorY = Integer.MIN_VALUE;
        for (int y = feet.getY() - 1; y > feet.getY() - 40; y--) {
            if (isFloor(mc, feet.getX(), y, feet.getZ())) {
                floorY = y;
                break;
            }
        }
        if (floorY == Integer.MIN_VALUE) return;
        int x = feet.getX(), z = feet.getZ();
        int minX = x, maxX = x, minZ = z, maxZ = z;
        while (minX > x - 45 && isFloor(mc, minX - 1, floorY, z)) minX--;
        while (maxX < x + 45 && isFloor(mc, maxX + 1, floorY, z)) maxX++;
        while (minZ > z - 45 && isFloor(mc, x, floorY, minZ - 1)) minZ--;
        while (maxZ < z + 45 && isFloor(mc, x, floorY, maxZ + 1)) maxZ++;
        if (maxX - minX < 10 || maxZ - minZ < 10) return;
        core.game().onPlotFound(minX, minZ, maxX, maxZ, floorY);
        core.debug("plot: x " + minX + ".." + maxX + ", z " + minZ + ".." + maxZ + ", floor y=" + floorY);
        plotFound = true;
    }

    /** White terracotta: Hypixel's default floor. */
    private static boolean isFloor(Minecraft mc, int x, int y, int z) {
        IBlockState state = mc.theWorld.getBlockState(new BlockPos(x, y, z));
        return state.getBlock() == Blocks.stained_hardened_clay && state.getBlock().getMetaFromState(state) == 0;
    }

    static String strip(String s) {
        String out = EnumChatFormatting.getTextWithoutFormattingCodes(s);
        return out == null ? "" : out.trim();
    }

    // ---- Platform

    @Override
    public void joinServer(String serverId) throws Exception {
        Minecraft mc = Minecraft.getMinecraft();
        mc.getSessionService().joinServer(mc.getSession().getProfile(), mc.getSession().getToken(), serverId);
    }

    @Override
    public void runOnMainThread(Runnable task) {
        Minecraft.getMinecraft().addScheduledTask(task);
    }

    @Override
    public void showAchievement(Catalog.Entry achievement) {
        AchievementToasts.add(achievement);
    }

    @Override
    public void openPage(Pages.Page page) {
        pendingScreen = new TextPageScreen(null, page);
    }

    @Override
    public String blockAt(int x, int y, int z) {
        Minecraft mc = Minecraft.getMinecraft();
        if (mc.theWorld == null) return null;
        BlockPos pos = new BlockPos(x, y, z);
        if (!mc.theWorld.isBlockLoaded(pos)) return null;
        return LegacyStates.modern(mc.theWorld.getBlockState(pos), pos);
    }

    @Override
    public void chatEvidence(String message, String hover, String button, String suggest) {
        Minecraft mc = Minecraft.getMinecraft();
        if (mc.ingameGUI == null) return;
        ChatComponentText line = new ChatComponentText(message);
        line.setChatStyle(new net.minecraft.util.ChatStyle().setChatHoverEvent(new net.minecraft.event.HoverEvent(
            net.minecraft.event.HoverEvent.Action.SHOW_TEXT, new ChatComponentText(hover))));
        ChatComponentText report = new ChatComponentText(button);
        report.setChatStyle(new net.minecraft.util.ChatStyle()
            .setChatHoverEvent(new net.minecraft.event.HoverEvent(net.minecraft.event.HoverEvent.Action.SHOW_TEXT,
                new ChatComponentText("§7Puts §f" + suggest + " §7in the chat box. Nothing is sent unless you press Enter.")))
            .setChatClickEvent(new net.minecraft.event.ClickEvent(net.minecraft.event.ClickEvent.Action.SUGGEST_COMMAND, suggest)));
        line.appendSibling(report);
        mc.ingameGUI.getChatGUI().printChatMessage(line);
    }

    @Override
    public void lobbyToast(String title, String line) {
        net.aspir3.betterbattle.forge.ui.LobbyToasts.add(title, line);
    }

    @Override
    public void chatButtons(String message, String[][] buttons) {
        Minecraft mc = Minecraft.getMinecraft();
        if (mc.ingameGUI == null) return;
        ChatComponentText line = new ChatComponentText(message);
        for (String[] b : buttons) {
            ChatComponentText button = new ChatComponentText(" " + b[0]);
            button.setChatStyle(new net.minecraft.util.ChatStyle()
                .setChatClickEvent(new net.minecraft.event.ClickEvent(net.minecraft.event.ClickEvent.Action.RUN_COMMAND, b[1]))
                .setChatHoverEvent(new net.minecraft.event.HoverEvent(net.minecraft.event.HoverEvent.Action.SHOW_TEXT, new ChatComponentText(b[1]))));
            line.appendSibling(button);
        }
        mc.ingameGUI.getChatGUI().printChatMessage(line);
    }

    /** Opens the chat box with the text typed in, on the next tick. Nothing is sent until the player presses Enter. */
    @Override
    public void fillChat(String text) {
        pendingScreen = new net.minecraft.client.gui.GuiChat(text);
    }

    @Override
    public void showPing(String title, String text) {
        net.aspir3.betterbattle.forge.ui.PingToasts.add(title, text);
    }

    @Override
    public void showBlockPing(String from, int x, int y, int z, long untilMs) {
        Pings.mark(x, y, z, untilMs);
    }

    @Override
    public void chat(String message) {
        Minecraft mc = Minecraft.getMinecraft();
        if (mc.ingameGUI != null) mc.ingameGUI.getChatGUI().printChatMessage(new ChatComponentText(message));
    }

    @Override
    public void chatLink(String message, String url) {
        Minecraft mc = Minecraft.getMinecraft();
        if (mc.ingameGUI == null) return;
        ChatComponentText line = new ChatComponentText(message);
        line.setChatStyle(new net.minecraft.util.ChatStyle()
            .setChatClickEvent(new net.minecraft.event.ClickEvent(net.minecraft.event.ClickEvent.Action.OPEN_URL, url)));
        mc.ingameGUI.getChatGUI().printChatMessage(line);
    }
}
