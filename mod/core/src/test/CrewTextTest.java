import net.aspir3.betterbattle.pages.CrewText;
import net.aspir3.betterbattle.sync.ApiClient;

import java.util.List;

/**
 * /bb crew text and the B menu tag:
 *  - only a colour code and a 2-5 letter tag ever reach chat or the menu, whatever the server sent
 *  - the summary has the tag, members, totals, the crew challenge and the week's top members
 *  - no crew gives a pointer to the website instead
 */
public class CrewTextTest {
    private static int checks;

    private static void check(boolean ok, String what) {
        checks++;
        if (!ok) throw new AssertionError(what);
    }

    public static void main(String[] args) {
        check("§b[ASP]".equals(CrewText.safeTag("§b[ASP]")), "plain tag");
        check(CrewText.safeTag(null) == null, "null");
        check(CrewText.safeTag("") == null, "cleared");
        check(CrewText.safeTag("§k[ASP]") == null, "obfuscated code");
        check(CrewText.safeTag("§b[ASP]§k") == null, "trailing code");
        check(CrewText.safeTag("§b[TOOLONG]") == null, "long tag");

        ApiClient.Crew c = new ApiClient.Crew();
        c.name = "Aspiring Builders"; c.tag = "ASP"; c.chat = "§b[ASP]"; c.role = "member";
        c.members = 4; c.maxMembers = 20; c.crews = 12; c.score = 296000; c.wins = 29600; c.weekXp = 2080;
        c.scoreRank = 1; c.weekXpRank = null;
        c.weekly = new ApiClient.CrewWeekly();
        c.weekly.text = "Win 25 Teams games as a crew"; c.weekly.progress = 13; c.weekly.target = 25; c.weekly.xp = 300;
        ApiClient.CrewMember m = new ApiClient.CrewMember();
        m.name = "Koidu"; m.xp = 960;
        c.topThisWeek.add(m);
        String all = String.join("\n", CrewText.crew(c));
        check(all.contains("§b[ASP] §fAspiring Builders"), "tag and name: " + all);
        check(all.contains("4/20 members, you're a member"), "members: " + all);
        check(all.contains("296,000 §8(#1 of 12)"), "score rank: " + all);
        check(all.contains("2,080 §8(not ranked)"), "unranked: " + all);
        check(all.contains("13/25"), "challenge: " + all);
        check(all.contains("Koidu §898") || all.contains("Koidu §8960 XP"), "top: " + all);
        check(all.contains("battle.aspir3.net/crew/ASP"), "link: " + all);

        c.role = "owner";
        check(String.join("\n", CrewText.crew(c)).contains("you're the owner"), "owner");
        c.role = "officer";
        check(String.join("\n", CrewText.crew(c)).contains("you're an officer"), "officer");

        List<String> none = CrewText.crew(null);
        check(none.size() == 2 && none.get(1).contains("battle.aspir3.net/crews"), "no crew");
        System.out.println("CrewTextTest: " + checks + " checks passed");
    }
}
