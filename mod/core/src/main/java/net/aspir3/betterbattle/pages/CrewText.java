package net.aspir3.betterbattle.pages;

import net.aspir3.betterbattle.sync.ApiClient;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** The chat lines for /bb crew. Built here so both Minecraft versions match. */
public final class CrewText {
    private CrewText() {}

    private static final String HEAD = "§d§lBetter Battle §8» ";

    private static String num(long n) {
        return String.format(Locale.US, "%,d", n);
    }

    private static String rank(Integer r, int of) {
        if (r == null) return " §8(not ranked)";
        return " §8(#" + num(r) + (of > 0 ? " of " + num(of) : "") + ")";
    }

    /** A chat-safe tag: only a colour code and letters or digits, whatever the server sent. */
    public static String safeTag(String chat) {
        if (chat == null || !chat.matches("§[0-9a-f]\\[[A-Za-z0-9]{2,5}\\]")) return null;
        return chat;
    }

    public static List<String> crew(ApiClient.Crew c) {
        List<String> out = new ArrayList<String>();
        if (c == null) {
            out.add(HEAD + "§7You're not in a crew.");
            out.add("§7Start one or join with an invite at §bbattle.aspir3.net/crews§7. Crews are free.");
            return out;
        }
        String tag = safeTag(c.chat);
        String role = "owner".equals(c.role) ? "owner" : "officer".equals(c.role) ? "officer" : "member";
        out.add(HEAD + (tag == null ? "" : tag + " ") + "§f" + c.name + " §8· §7" + c.members + "/" + c.maxMembers
            + " members, you're " + ("owner".equals(role) ? "the owner" : "an " + role).replace("an member", "a member"));
        out.add("§7Combined score §f" + num(c.score) + rank(c.scoreRank, c.crews) + "  §7Wins §f" + num(c.wins));
        out.add("§7XP this week §f" + num(c.weekXp) + rank(c.weekXpRank, c.crews));
        if (c.weekly != null) {
            out.add("§eCrew challenge" + (c.weekly.done ? " §a✔" : "") + " §7" + c.weekly.text + " §f"
                + num(Math.min(c.weekly.progress, c.weekly.target)) + "/" + num(c.weekly.target) + " §8(+" + num(c.weekly.xp) + " XP each)");
        }
        if (c.topThisWeek != null && !c.topThisWeek.isEmpty()) {
            StringBuilder top = new StringBuilder("§7Top this week:");
            for (int i = 0; i < c.topThisWeek.size(); i++) {
                ApiClient.CrewMember m = c.topThisWeek.get(i);
                top.append(i == 0 ? " " : "§8, ").append("§f").append(m.name).append(" §8").append(num(m.xp)).append(" XP");
            }
            out.add(top.toString());
        }
        out.add("§8Members, activity and settings: battle.aspir3.net/crew/" + c.tag);
        return out;
    }
}
