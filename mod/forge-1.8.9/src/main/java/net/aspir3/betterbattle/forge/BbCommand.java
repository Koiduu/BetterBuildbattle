package net.aspir3.betterbattle.forge;

import net.aspir3.betterbattle.BetterBattle;
import net.aspir3.betterbattle.forge.ui.AchievementsScreen;
import net.aspir3.betterbattle.forge.ui.BannersScreen;
import net.aspir3.betterbattle.forge.ui.LobbiesScreen;
import net.aspir3.betterbattle.forge.ui.MyLobbyScreen;
import net.aspir3.betterbattle.forge.ui.StartLobbyScreen;
import net.aspir3.betterbattle.forge.ui.MenuScreen;
import net.aspir3.betterbattle.forge.ui.SettingsScreen;
import net.aspir3.betterbattle.forge.ui.TextPageScreen;
import net.aspir3.betterbattle.forge.ui.VoiceScreen;
import net.aspir3.betterbattle.pages.Pages;
import net.aspir3.betterbattle.palette.Palettes;
import net.minecraft.command.CommandBase;
import net.minecraft.command.ICommandSender;
import net.minecraft.util.BlockPos;

import java.util.Arrays;
import java.util.List;
import java.util.Random;

/** /bb, /bb voice [names|leave], /bb achievements, /bb recap, /bb weekly, /bb news, /bb settings, /bb sync, /bb palette [size], /bb debug */
final class BbCommand extends CommandBase {
    private static final String P = BetterBattleForge.PREFIX;
    private final BetterBattleForge mod;

    BbCommand(BetterBattleForge mod) {
        this.mod = mod;
    }

    @Override
    public String getCommandName() {
        return "bb";
    }

    @Override
    public String getCommandUsage(ICommandSender sender) {
        return "/bb [help|stats|rank|compare|voice|achievements|heads|recap|weekly|news|lfg|settings|sync|link|report|palette|pb|debug]";
    }

    @Override
    public int getRequiredPermissionLevel() {
        return 0;
    }

    @Override
    public boolean canCommandSenderUseCommand(ICommandSender sender) {
        return true;
    }

    @Override
    public List<String> addTabCompletionOptions(ICommandSender sender, String[] args, BlockPos pos) {
        if (args.length == 1) return getListOfStringsMatchingLastWord(args, "help", "stats", "rank", "crew", "compare", "voice", "achievements", "heads", "banners", "recap", "weekly", "news", "lfg", "settings", "sync", "link", "report", "palette", "pb", "debug");
        if (args.length == 2 && args[0].equalsIgnoreCase("pb")) return getListOfStringsMatchingLastWord(args, "reset");
        return null;
    }

    @Override
    public void processCommand(ICommandSender sender, String[] args) {
        BetterBattle core = mod.core();
        String sub = args.length == 0 ? "" : args[0].toLowerCase();
        if (sub.isEmpty()) {
            mod.openLater(mod.menu());
        } else if (sub.equals("help")) {
            for (String line : core.helpLines(false)) mod.chat(line);
        } else if (sub.equals("stats")) {
            mod.openLater(new TextPageScreen(null, core.statsPage()));
        } else if (sub.equals("rank")) {
            core.rank();
        } else if (sub.equals("crew")) {
            core.crew();
        } else if (sub.equals("compare")) {
            if (args.length < 2) mod.chat(P + "Usage: §b/bb compare <name>");
            else core.compare(args[1]);
        } else if (sub.equals("voice")) {
            if (args.length < 2) {
                mod.openLater(new VoiceScreen(null));
            } else if (args.length == 2 && args[1].equalsIgnoreCase("leave")) {
                core.leaveVoice();
            } else {
                StringBuilder names = new StringBuilder();
                for (int i = 1; i < args.length; i++) names.append(' ').append(args[i]);
                core.voice(BetterBattle.voiceNames(names.toString()));
            }
        } else if (sub.equals("achievements")) {
            mod.openLater(new AchievementsScreen(null));
        } else if (sub.equals("heads")) {
            mod.openLater(new net.aspir3.betterbattle.forge.ui.MyHeadsScreen(null));
        } else if (sub.equals("banners")) {
            mod.openLater(new BannersScreen(null));
        } else if (sub.equals("recap")) {
            mod.openLater(new TextPageScreen(null, core.lastGamePage()));
        } else if (sub.equals("weekly")) {
            mod.openLater(new TextPageScreen(null, core.weeklyPage()));
        } else if (sub.equals("news")) {
            mod.openLater(new TextPageScreen(null, BetterBattle.get().whatsNewPage()));
        } else if (sub.equals("lfg")) {
            lfg(args);
        } else if (sub.equals("settings")) {
            mod.openLater(new SettingsScreen(null));
        } else if (sub.equals("sync")) {
            if (!core.active()) {
                mod.chat(P + "Better Battle only runs on Hypixel.");
                return;
            }
            core.syncNow();
            mod.chat(P + "Syncing your games...");
        } else if (sub.equals("link")) {
            if (args.length < 2) {
                mod.chat(P + "Usage: /bb link <code from the website>");
            } else if (!core.active()) {
                mod.chat(P + "Join Hypixel first, then run this again.");
            } else {
                core.link(args[1]);
            }
        } else if (sub.equals("report")) {
            StringBuilder note = new StringBuilder();
            for (int i = 1; i < args.length; i++) note.append(i > 1 ? " " : "").append(args[i]);
            core.sendReport(note.toString());
        } else if (sub.equals("palette")) {
            int size = 6;
            if (args.length > 1) {
                try {
                    size = Math.max(3, Math.min(12, Integer.parseInt(args[1])));
                } catch (NumberFormatException ignored) {
                }
            }
            Palettes.Palette p = Palettes.roll(size, true, new Random());
            StringBuilder line = new StringBuilder(P + "§6" + p.name + " palette§7: ");
            for (int i = 0; i < p.blocks.size(); i++) {
                if (i > 0) line.append("§8, ");
                line.append("§f").append(pretty(p.blocks.get(i)));
            }
            mod.chat(line.toString());
        } else if (sub.equals("pb")) {
            if (args.length >= 3 && args[1].equalsIgnoreCase("reset")) {
                StringBuilder build = new StringBuilder();
                for (int i = 2; i < args.length; i++) build.append(i > 2 ? " " : "").append(args[i]);
                core.resetPersonalBest(build.toString());
            } else if (args.length >= 2 && args[1].equalsIgnoreCase("reset")) {
                mod.chat(P + "Usage: /bb pb reset <build>, e.g. /bb pb reset eclipse_hard. /bb pb lists your bests.");
            } else {
                core.listPersonalBests();
            }
        } else if (sub.equals("debug")) {
            boolean on = !core.config().debug;
            core.setDebug(on);
            mod.chat(P + (on ? "Debug log §aon§7. Chat and scoreboard lines go to §f" + core.debugFile().getName()
                : "Debug log §coff§7."));
        } else {
            mod.chat(P + "Usage: " + getCommandUsage(sender));
        }
    }

    /** /bb lfg [mine|start|claim|accept <id>|decline <id>]. accept and decline are what lobby chat buttons run. */
    private void lfg(String[] args) {
        String what = args.length > 1 ? args[1].toLowerCase() : "";
        if (what.equals("mine")) {
            mod.openLater(new MyLobbyScreen(new LobbiesScreen(null)));
        } else if (what.equals("start")) {
            mod.openLater(new StartLobbyScreen(new LobbiesScreen(null)));
        } else if (what.equals("claim")) {
            mod.core().lfg().claim();
        } else if ((what.equals("accept") || what.equals("decline")) && args.length > 2) {
            try {
                mod.core().lfg().decide(Long.parseLong(args[2]), what);
            } catch (NumberFormatException e) {
                mod.chat(P + "Usage: /bb lfg " + what + " <request>");
            }
        } else {
            mod.openLater(new LobbiesScreen(null));
        }
    }

    private static String pretty(String id) {
        StringBuilder out = new StringBuilder();
        for (String w : Arrays.asList(id.split("_"))) {
            if (out.length() > 0) out.append(' ');
            out.append(Character.toUpperCase(w.charAt(0))).append(w.substring(1));
        }
        return out.toString();
    }
}
