import { useEffect, useState, useCallback, useRef } from "react";
import {
  createGame,
  fetchState,
  newHand,
  sendAction,
  addChips,
  getCoachAdvice,
} from "./api";
import { Card, CardsRow } from "./ui/Cards";
import { Button } from "./ui/Button";

// Utility: get hero player from game
function getHero(game) {
  if (!game) return null;
  return game.players?.find((p) => p.is_human) ?? null;
}

// Seat positions *relative to the hero* (hero is index 0)
const SEAT_POSITIONS = [
  // 0 – hero, bottom-centre
  "bottom-[-3.5rem] left-1/2 -translate-x-1/2",
  // 1 – bottom-right
  "bottom-[-1.5rem] right-[10%]",
  // 2 – mid-right
  "top-1/2 right-[-1.5rem] -translate-y-1/2",
  // 3 – top-right
  "top-[-1.5rem] right-[10%]",
  // 4 – top-centre
  "top-[-3.2rem] left-1/2 -translate-x-1/2",
  // 5 – top-left
  "top-[-1.5rem] left-[10%]",
  // 6 – mid-left
  "top-1/2 left-[-1.5rem] -translate-y-1/2",
  // 7 – bottom-left
  "bottom-[-1.5rem] left-[10%]",
];

export default function App() {
  const [gameId, setGameId] = useState(null);
  const [game, setGame] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [betSize, setBetSize] = useState(100);
  const [coachText, setCoachText] = useState(null);
  const [history, setHistory] = useState([]);
  const [heroName, setHeroName] = useState("You");
  const [thinking, setThinking] = useState(false);
  const [decisionSeconds, setDecisionSeconds] = useState(null);

  const autoFoldRef = useRef(false);
  const decisionTimerRef = useRef(null);
  const autoNewHandRef = useRef(null);

  // --------------------------------------------------
  // API helpers
  // --------------------------------------------------

  const loadGameState = useCallback(
    async (id, { allowCreateNew = true } = {}) => {
      if (!id) return;
      try {
        setError(null);
        const state = await fetchState(id);

        // If backend responds with error, treat as failure
        if (state?.error) {
          if (state.error === "Game not found" && allowCreateNew) {
            // create a brand new game
            await startNewGame();
            return;
          }
          throw new Error(state.error);
        }

        setGame(state);
        const hero = getHero(state);
        if (hero) setHeroName(hero.name || "You");

        // Append simple history line if there is a last_event
        if (state.last_event) {
          setHistory((prev) => [
            { ts: new Date().toLocaleTimeString(), text: state.last_event },
            ...prev.slice(0, 30),
          ]);
        }
      } catch (err) {
        console.error(err);
        setError(err.message || "Failed to refresh game.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const startNewGame = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await createGame();
      const id = data.game_id;
      setGameId(id);
      window.localStorage.setItem("pokerGameId", id);
      setHistory([]);
      await loadGameState(id, { allowCreateNew: false });
    } catch (err) {
      console.error(err);
      setError("Failed to create a new game.");
      setLoading(false);
    }
  }, [loadGameState]);

  const startNewHand = useCallback(
    async (id) => {
      if (!id) return;
      try {
        setActionLoading(true);
        setError(null);
        const data = await newHand(id);
        setGame(data.state || data);
        setCoachText(null);
      } catch (err) {
        console.error(err);
        setError("Failed to start a new hand.");
      } finally {
        setActionLoading(false);
      }
    },
    []
  );

  const handleAction = useCallback(
    async (action) => {
      if (!gameId || actionLoading || thinking) return;
      const hero = getHero(game);
      if (!hero || game.betting_round === "finished") return;

      setActionLoading(true);
      setThinking(true);
      autoFoldRef.current = false;
      setCoachText(null);

      try {
        const data = await sendAction(gameId, action, betSize);
        const newState = data.state || data;
        setGame(newState);

        // Log simple action line
        setHistory((prev) => [
          {
            ts: new Date().toLocaleTimeString(),
            text: `You chose ${action.toUpperCase()} on ${newState.betting_round?.toUpperCase()}.`,
          },
          ...prev.slice(0, 30),
        ]);

        // Fake "other players thinking" delay (1–3s)
        const delay = 1000 + Math.random() * 2000;
        setTimeout(() => {
          setThinking(false);
        }, delay);
      } catch (err) {
        console.error(err);
        setError("Failed to send action.");
        setThinking(false);
      } finally {
        setActionLoading(false);
      }
    },
    [gameId, betSize, actionLoading, thinking, game]
  );

  const handleAddChips = useCallback(async () => {
    if (!gameId) return;
    try {
      setActionLoading(true);
      const data = await addChips(gameId, 1000);
      const newStack = data.new_stack ?? data.stack ?? null;

      if (newStack != null) {
        setGame((prev) => {
          if (!prev) return prev;
          const hero = getHero(prev);
          if (!hero) return prev;
          const updatedPlayers = prev.players.map((p) =>
            p.id === hero.id ? { ...p, stack: newStack } : p
          );
          return { ...prev, players: updatedPlayers };
        });
      }
    } catch (err) {
      console.error(err);
      setError("Failed to add chips.");
    } finally {
      setActionLoading(false);
    }
  }, [gameId]);

  const handleGetCoachAdvice = useCallback(async () => {
    if (!gameId || !game) return;
    try {
      setActionLoading(true);
      setCoachText("Thinking about this spot...");
      const data = await getCoachAdvice(gameId);

      if (!data || data.advice === null) {
        setCoachText("No advice available for this spot.");
        return;
      }

      // Build a readable paragraph
      const lines = [];
      if (data.recommendation)
        lines.push(`Recommended action: ${data.recommendation.toUpperCase()}.`);
      if (data.reasoning) lines.push(data.reasoning);
      if (data.equity_estimate != null)
        lines.push(`Estimated equity: ${(data.equity_estimate * 100).toFixed(1)}%.`);
      if (data.pot_odds != null)
        lines.push(`Pot odds: ${(data.pot_odds * 100).toFixed(1)}%.`);
      if (data.hand_strength)
        lines.push(`Hand strength: ${data.hand_strength}.`);
      if (data.outs != null) lines.push(`Estimated outs: ${data.outs}.`);
      if (data.alternative)
        lines.push(`Alternative line: ${data.alternative}.`);

      setCoachText(lines.join(" "));
    } catch (err) {
      console.error(err);
      setCoachText("Failed to fetch coach advice.");
    } finally {
      setActionLoading(false);
    }
  }, [gameId, game]);

  // --------------------------------------------------
  // Initial load
  // --------------------------------------------------

  useEffect(() => {
    const stored = window.localStorage.getItem("pokerGameId");
    if (stored) {
      setGameId(stored);
      loadGameState(stored);
    } else {
      startNewGame();
    }
  }, [loadGameState, startNewGame]);

  // --------------------------------------------------
  // Auto-deal new hand when finished
  // --------------------------------------------------

  useEffect(() => {
    if (!gameId || !game) return;

    if (game.betting_round === "finished") {
      if (autoNewHandRef.current) {
        clearTimeout(autoNewHandRef.current);
      }
      autoNewHandRef.current = setTimeout(() => {
        startNewHand(gameId);
      }, 2500); // 2.5s pause to see result
    } else if (autoNewHandRef.current) {
      clearTimeout(autoNewHandRef.current);
      autoNewHandRef.current = null;
    }

    return () => {
      if (autoNewHandRef.current) {
        clearTimeout(autoNewHandRef.current);
        autoNewHandRef.current = null;
      }
    };
  }, [gameId, game, startNewHand]);

  // --------------------------------------------------
  // Decision countdown for hero (10s → auto fold)
  // --------------------------------------------------

  useEffect(() => {
    if (!game) return;
    const hero = getHero(game);
    const isHeroTurn =
      hero &&
      hero.in_hand &&
      !hero.has_folded &&
      game.betting_round !== "finished";

    // reset previous timer
    if (decisionTimerRef.current) {
      clearInterval(decisionTimerRef.current);
      decisionTimerRef.current = null;
    }

    if (!isHeroTurn) {
      setDecisionSeconds(null);
      autoFoldRef.current = false;
      return;
    }

    setDecisionSeconds(10);
    autoFoldRef.current = false;

    decisionTimerRef.current = setInterval(() => {
      setDecisionSeconds((prev) => {
        if (prev === null) return prev;
        if (prev <= 1) {
          clearInterval(decisionTimerRef.current);
          decisionTimerRef.current = null;

          // Auto-fold once
          if (!autoFoldRef.current) {
            autoFoldRef.current = true;
            handleAction("fold");
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (decisionTimerRef.current) {
        clearInterval(decisionTimerRef.current);
        decisionTimerRef.current = null;
      }
    };
  }, [game, handleAction]);

  // --------------------------------------------------
  // Keyboard shortcuts
  // --------------------------------------------------

  useEffect(() => {
    function onKey(e) {
      if (!game) return;
      if (actionLoading || thinking) return;

      if (e.key === "f" || e.key === "F") {
        handleAction("fold");
      } else if (e.key === "c" || e.key === "C") {
        handleAction("check_call");
      } else if (e.key === "b" || e.key === "B") {
        handleAction("bet_raise");
      } else if (e.key === "n" || e.key === "N") {
        startNewHand(gameId);
      } else if (e.key === "a" || e.key === "A") {
        handleGetCoachAdvice();
      }
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [game, gameId, actionLoading, thinking, handleAction, startNewHand, handleGetCoachAdvice]);

  // --------------------------------------------------
  // Derived values
  // --------------------------------------------------

  const hero = game ? getHero(game) : null;

  // Arrange players so hero is seat index 0, then map to SEAT_POSITIONS
  const arrangedPlayers = (() => {
    if (!game?.players?.length) return [];
    const sorted = [...game.players].sort((a, b) => a.seat - b.seat);
    const heroIdx = sorted.findIndex((p) => p.is_human);
    if (heroIdx === -1) return sorted.map((p, i) => ({ player: p, seatIdx: i }));
    const len = sorted.length;
    return sorted.map((p, i) => {
      const relativeIdx = (i - heroIdx + len) % len; // hero → 0
      const seatIdx = Math.min(relativeIdx, SEAT_POSITIONS.length - 1);
      return { player: p, seatIdx };
    });
  })();

  const boardCards = game?.community_cards ?? [];
  const heroCards = hero?.hole_cards ?? [];

  // --------------------------------------------------
  // Render
  // --------------------------------------------------

  if (loading && !game) {
    return (
      <div className="min-h-screen bg-zinc-900 text-zinc-100 flex items-center justify-center">
        <div className="text-xl">Loading table...</div>
      </div>
    );
  }

  if (error && !game) {
    return (
      <div className="min-h-screen bg-zinc-900 text-zinc-100 flex flex-col items-center justify-center">
        <div className="text-2xl font-semibold mb-2">Something went wrong.</div>
        <div className="mb-4 text-zinc-400">{error}</div>
        <Button onClick={() => loadGameState(gameId)}>Try Again</Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100 flex flex-col items-center py-6">
      {/* Top title bar moved up & centred, shortcuts below it */}
      <header className="w-full max-w-6xl flex flex-col items-center mb-4">
        <h1 className="text-4xl font-extrabold tracking-wide mb-1">
          Poker AI Coach
        </h1>
        <div className="text-xs text-zinc-400">
          F = Fold • C = Check / Call • B = Bet / Raise • N = New Hand • A = Coach Advice
        </div>
      </header>

      {/* Main content layout */}
      <main className="w-full max-w-6xl flex flex-col gap-6">
        {/* TABLE + PLAYERS */}
        <section className="relative w-full mx-auto">
          {/* Table image, a bit tighter fit */}
          <div
            className="relative mx-auto w-full max-w-5xl aspect-[3.5/1] rounded-full shadow-[0_0_80px_rgba(0,0,0,0.7)] overflow-hidden bg-[radial-gradient(circle_at_50%_30%,#15803d,#064e3b)] border-[10px] border-emerald-900"
            style={{
              backgroundImage: "url('/table.png')",
              backgroundSize: "cover",
              backgroundPosition: "center",
            }}
          >
            {/* Pot + board */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <div className="text-lg font-semibold text-amber-300 mb-1">
                Pot: ${game?.pot ?? 0}
              </div>
              <div className="text-[11px] uppercase tracking-[0.15em] text-emerald-100 mb-2">
                Street: {game?.betting_round?.toUpperCase() || "UNKNOWN"}
              </div>

              <div className="mt-2">
                {boardCards && boardCards.length > 0 ? (
                  <CardsRow cards={boardCards} />
                ) : (
                  <div className="text-xs text-emerald-100 opacity-70">
                    Community cards will appear as the hand progresses.
                  </div>
                )}
              </div>
            </div>

            {/* Player seats */}
            <div className="absolute inset-0 pointer-events-none">
              {arrangedPlayers.map(({ player, seatIdx }) => {
                const posClass =
                  SEAT_POSITIONS[seatIdx] || "top-1/2 left-1/2 -translate-x-1/2";
                const isHero = player.is_human;
                const isActing =
                  thinking || // while others are "thinking", highlight hero last acted
                  (decisionSeconds !== null && isHero); // or hero has a decision timer

                return (
                  <div
                    key={player.id}
                    className={`absolute ${posClass} pointer-events-auto`}
                  >
                    <div
                      className={`px-3 py-2 rounded-xl bg-zinc-900/90 border ${
                        isHero
                          ? "border-indigo-400 shadow-[0_0_20px_rgba(129,140,248,0.6)]"
                          : "border-zinc-700"
                      } text-xs min-w-[110px] text-zinc-100 ${
                        isActing ? "ring-2 ring-amber-400 animate-pulse" : ""
                      }`}
                    >
                      <div className="font-semibold truncate mb-1">
                        {isHero ? heroName || "You" : player.name}
                      </div>
                      <div className="flex justify-between text-[11px] text-zinc-300">
                        <span>{player.position}</span>
                        <span>${player.stack}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-zinc-400">
                        Bet: ${player.contribution_this_round ?? 0}
                      </div>
                      {player.has_folded && (
                        <div className="mt-1 text-[11px] text-rose-400">folded</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* LOWER HALF: hand + controls + coach */}
        <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-6 items-start">
          {/* LEFT: YOUR HAND + CONTROLS */}
          <div className="flex flex-col gap-4">
            {/* Move Your Hand up closer to table */}
            <div className="flex flex-col items-center">
              <h2 className="text-xl font-semibold mb-2">Your Hand</h2>

              <div className="flex items-center gap-4 mb-1">
                {heroCards && heroCards.length > 0 ? (
                  <CardsRow cards={heroCards} size="large" />
                ) : (
                  <div className="text-sm text-zinc-400">
                    Waiting for cards…
                  </div>
                )}
              </div>

              <div className="text-xs text-zinc-400">
                Position: {hero?.position || "–"} • Stack: ${hero?.stack ?? 0}
              </div>
              {decisionSeconds !== null && (
                <div className="mt-1 text-xs text-amber-300">
                  Time to act: {decisionSeconds}s
                </div>
              )}
            </div>

            {/* Name input */}
            <div className="flex flex-col sm:flex-row items-center gap-2 text-sm">
              <span className="text-zinc-300 w-24">Your name</span>
              <input
                type="text"
                value={heroName}
                onChange={(e) => setHeroName(e.target.value)}
                className="flex-1 bg-zinc-800 border border-zinc-700 rounded-md px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                maxLength={20}
              />
            </div>

            {/* Add chips / New hand (manual) */}
            <div className="flex flex-wrap gap-3">
              <Button
                variant="secondary"
                disabled={actionLoading}
                onClick={handleAddChips}
              >
                Add 1000 Chips
              </Button>
              <Button
                variant="secondary"
                disabled={actionLoading}
                onClick={() => startNewHand(gameId)}
              >
                New Hand
              </Button>
            </div>

            {/* Bet size slider */}
            <div className="mt-2">
              <div className="flex justify-between items-center text-xs mb-1 text-zinc-300">
                <span>Bet / Raise Size</span>
                <span>${betSize}</span>
              </div>
              <input
                type="range"
                min={10}
                max={Math.max(1000, hero?.stack ?? 1000)}
                step={10}
                value={betSize}
                onChange={(e) => setBetSize(parseInt(e.target.value, 10))}
                className="w-full"
              />
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap justify-center sm:justify-start gap-3 mt-2">
              <Button
                className="bg-rose-600 hover:bg-rose-700"
                disabled={actionLoading || thinking}
                onClick={() => handleAction("fold")}
              >
                Fold
              </Button>
              <Button
                className="bg-indigo-600 hover:bg-indigo-700"
                disabled={actionLoading || thinking}
                onClick={() => handleAction("check_call")}
              >
                Check / Call
              </Button>
              <Button
                className="bg-amber-600 hover:bg-amber-700"
                disabled={actionLoading || thinking}
                onClick={() => handleAction("bet_raise")}
              >
                Bet / Raise ${betSize}
              </Button>
            </div>

            <div className="mt-2">
              <Button
                className="bg-purple-600 hover:bg-purple-700"
                disabled={actionLoading}
                onClick={handleGetCoachAdvice}
              >
                Get Coach Advice
              </Button>
            </div>

            {thinking && (
              <div className="mt-2 text-xs text-zinc-300">
                Other players are thinking…
              </div>
            )}

            {error && (
              <div className="mt-2 text-xs text-rose-400">Error: {error}</div>
            )}

            {/* Game ID */}
            {gameId && (
              <div className="mt-3 text-[10px] text-zinc-500 text-center">
                Game ID: {gameId}
              </div>
            )}
          </div>

          {/* RIGHT: COACH + HISTORY */}
          <div className="flex flex-col gap-4">
            <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 h-[190px]">
              <h3 className="text-sm font-semibold mb-2">Coach</h3>
              <div className="text-xs text-zinc-300 leading-relaxed">
                {coachText || (
                  <span className="text-zinc-500">
                    Click &ldquo;Get Coach Advice&rdquo; to see what the AI
                    recommends for this spot.
                  </span>
                )}
              </div>
            </div>

            <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 max-h-[220px] overflow-y-auto">
              <h3 className="text-sm font-semibold mb-2">Hand History</h3>
              {history.length === 0 ? (
                <div className="text-xs text-zinc-500">
                  Actions will appear here as you play.
                </div>
              ) : (
                <ul className="space-y-1 text-xs text-zinc-300">
                  {history.map((h, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="text-[10px] text-zinc-500 mt-[2px]">
                        {h.ts}
                      </span>
                      <span>{h.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
