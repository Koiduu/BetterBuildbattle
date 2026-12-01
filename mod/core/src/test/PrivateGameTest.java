import net.aspir3.betterbattle.game.GameStateMachine;
import net.aspir3.betterbattle.game.MatchRecord;
import net.aspir3.betterbattle.parse.ChatParser;
import net.aspir3.betterbattle.report.ReportLog;

import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Hypixel private games (Nov 2026 debug log): the party leader's "[MVP++] Koidu enabled Private Game", and
 * "Everyone else in your private game has left and you can't play a game alone." from inside one.
 * BetterBattle.onChat routes the parsed lines the same way as route() here.
 */
public class PrivateGameTest {
    private static int checks;

    private static void check(boolean ok, String what) {
        checks++;
        if (!ok) throw new AssertionError(what);
    }

    private static ChatParser parser() {
        return new ChatParser(new InputStreamReader(
            PrivateGameTest.class.getResourceAsStream("/betterbattle/patterns.json"), StandardCharsets.UTF_8));
    }

    private static final ChatParser PARSER = parser();

    private static GameStateMachine machine(final List<MatchRecord> done) {
        return new GameStateMachine(PARSER, new GameStateMachine.Listener() {
            public void onStateChanged(GameStateMachine.State state) {}
            public void onMatchFinished(MatchRecord match) { done.add(match); }
        }, "26.3", "Koidu");
    }

    /** What BetterBattle.onChat does with a line. */
    private static void route(GameStateMachine game, String line) {
        ChatParser.Event e = PARSER.parse(line);
        if (e != null && e.type == ChatParser.Type.PRIVATE_GAME_ON) game.setPrivateParty(true);
        else if (e != null && (e.type == ChatParser.Type.PRIVATE_GAME_OFF || e.type == ChatParser.Type.PARTY_GONE)) game.setPrivateParty(false);
        else if (e != null && e.type == ChatParser.Type.PRIVATE_GAME_HINT) game.onPrivateGameHint();
        game.onChat(line);
    }

    private static ChatParser.Type type(String line) {
        ChatParser.Event e = PARSER.parse(line);
        return e == null ? null : e.type;
    }

    private static void playSoloGame(GameStateMachine game) {
        String bb = "BUILD BATTLE";
        game.onSidebar(bb, Arrays.asList("11/30/26  m39D", "", "Players: 2/2", "", "Starting in 10s", "", "Mode: Solo"));
        game.onSidebar("", new ArrayList<String>());
        game.onSidebar(bb, Arrays.asList("Time: 4:59", "", "Theme:", "Pond", "", "Players: 2", "", "Mode: Solo"));
        route(game, "Build something relevant to the theme: Pond");
        route(game, "Vote for your competitors' plots!");
        route(game, "Your Score: 12");
        route(game, "(1st Place)");
        route(game, "Reward Summary");
    }

    public static void main(String[] args) {
        patterns();
        leaderTurnsItOn();
        settingCarriesOverUntilPartyEnds();
        joinedSomeoneElsesPrivateGame();
        normalGameStillCounts();
        reportLeavesPartyLinesOut();
        System.out.println("PrivateGameTest: " + checks + " assertions passed");
    }

    private static void patterns() {
        check(type("[MVP++] Koidu enabled Private Game") == ChatParser.Type.PRIVATE_GAME_ON, "enable line");
        check(type("Koidu disabled Private Game") == ChatParser.Type.PRIVATE_GAME_OFF, "disable line");
        check(type("Everyone else in your private game has left and you can't play a game alone.") == ChatParser.Type.PRIVATE_GAME_HINT, "in-game line");
        check(type("The party was disbanded because all invites expired and the party was empty.") == ChatParser.Type.PARTY_GONE, "disband");
        check(type("You left the party.") == ChatParser.Type.PARTY_GONE, "left");
        check(type("You have joined [MVP+] mooofies's party!") == ChatParser.Type.PARTY_GONE, "joined another party");
        // People talking about private games must not count
        check(type("Guild > [MVP++] Koidu [GM]: lets do a private game") == null, "guild chat");
        check(type("Party > [VIP] AspireBot2: private game?") == null, "party chat");
        check(type("★ Grandmaster [MVP++] Koidu: private games are fun") == null, "lobby chat");
    }

    private static void leaderTurnsItOn() {
        List<MatchRecord> done = new ArrayList<MatchRecord>();
        GameStateMachine game = machine(done);
        route(game, "[MVP++] Koidu enabled Private Game");
        playSoloGame(game);
        check(done.size() == 1, "game finished");
        check(done.get(0).privateGame, "leader's toggle marks the game private");
    }

    private static void settingCarriesOverUntilPartyEnds() {
        List<MatchRecord> done = new ArrayList<MatchRecord>();
        GameStateMachine game = machine(done);
        route(game, "[MVP++] Koidu enabled Private Game");
        playSoloGame(game);
        playSoloGame(game);
        check(done.get(1).privateGame, "second game in the same party is private too");
        route(game, "The party was disbanded because all invites expired and the party was empty.");
        playSoloGame(game);
        check(!done.get(2).privateGame, "after the party ends, games count again");

        route(game, "[MVP++] Koidu enabled Private Game");
        route(game, "[MVP++] Koidu disabled Private Game");
        playSoloGame(game);
        check(!done.get(3).privateGame, "turned off again");
    }

    private static void joinedSomeoneElsesPrivateGame() {
        // No toggle seen: only a line inside the game says it's private
        List<MatchRecord> done = new ArrayList<MatchRecord>();
        GameStateMachine game = machine(done);
        String bb = "BUILD BATTLE";
        game.onSidebar(bb, Arrays.asList("11/30/26  m39D", "", "Players: 2/2", "", "Starting in 10s", "", "Mode: Solo"));
        route(game, "This is a private game, so stats and rewards are off.");   // wording assumed
        game.onSidebar("", new ArrayList<String>());
        game.onSidebar(bb, Arrays.asList("Time: 4:59", "", "Theme:", "Pond", "", "Players: 2", "", "Mode: Solo"));
        route(game, "Build something relevant to the theme: Pond");
        route(game, "Reward Summary");
        check(done.size() == 1 && done.get(0).privateGame, "line in the lobby before the build marks it");

        // ... and the hint doesn't leak into the next, normal game
        playSoloGame(game);
        check(!done.get(1).privateGame, "next game is normal");

        // Saw the line in a lobby, then left for another server before it started: the next game counts
        game.onSidebar(bb, Arrays.asList("11/30/26  m39D", "", "Players: 2/2", "", "Starting in 10s", "", "Mode: Solo"));
        route(game, "Everyone else in your private game has left and you can't play a game alone.");
        game.onSidebar(bb, Arrays.asList("11/30/26  L14G", "", "Wins: 6,155", "", "www.hypixel.net"));
        game.onSidebar(bb, Arrays.asList("11/30/26  m12A", "", "Players: 12/12", "", "Starting in 10s", "", "Mode: Solo"));
        game.onSidebar("", new ArrayList<String>());
        game.onSidebar(bb, Arrays.asList("Time: 4:59", "", "Theme:", "Pond", "", "Players: 12", "", "Mode: Solo"));
        route(game, "Build something relevant to the theme: Pond");
        route(game, "Reward Summary");
        check(!done.get(2).privateGame, "a private lobby left behind doesn't mark the next server's game");

        // A private-game line while not in a game (main lobby) changes nothing
        route(game, "Want to play private games? Rank up!");
        playSoloGame(game);
        check(!done.get(3).privateGame, "lobby ads ignored");
    }

    private static void normalGameStillCounts() {
        List<MatchRecord> done = new ArrayList<MatchRecord>();
        GameStateMachine game = machine(done);
        playSoloGame(game);
        check(done.size() == 1 && !done.get(0).privateGame, "normal game not private");
        check(done.get(0).placement != null && done.get(0).placement == 1, "results still read");
    }

    private static void reportLeavesPartyLinesOut() {
        check("(private game setting changed)".equals(ReportLog.keep("[MVP++] Koidu enabled Private Game", PARSER)), "toggle anonymised");
        check(ReportLog.keep("You left the party.", PARSER) == null, "party line left out");
    }
}
