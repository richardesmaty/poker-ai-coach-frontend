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
import { ChipAnimation } from "./ui/ChipAnimation";

// Utility: get hero player from game
function getHero(game) {
  if (!game) return null;
  return game.players?.find((p) => p.is_human) ?? null;
}

// Calculate hand strength for bot timing
function calculateHandStrength(holeCards) {
  if (!holeCards || holeCards.length !== 2) return 0.3;
  
  const [card1, card2] = holeCards;
  const rank1 = card1[0];
  const rank2 = card2[0];
  const suit1 = card1[1];
  const suit2 = card2[1];
  
  const rankValues = {
    '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
    'T': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14
  };
  
  const val1 = rankValues[rank1] || 2;
  const val2 = rankValues[rank2] || 2;
  const isPair = rank1 === rank2;
  const isSuited = suit1 === suit2;
  const isHighCard = val1 >= 11 || val2 >= 11;
  
  let strength = (Math.max(val1, val2) / 14) * 0.5;
  
  if (isPair) {
    strength += 0.35;
    if (val1 >= 10) strength += 0.15; // Premium pairs
  }
  
  if (isSuited) strength += 0.08;
  if (isHighCard) strength += 0.12;
  if (Math.abs(val1 - val2) <= 2) strength += 0.05; // Connected
  
  return Math.min(1.0, strength);
}

// Seat positions relative to the hero
const SEAT_POSITIONS = [
  "bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2",
  "bottom-[8%] right-[8%]",
  "top-1/2 right-0 -translate-y-1/2 translate-x-1/2",
  "top-[8%] right-[8%]",
  "top-0 left-1/2 -translate-x-1/2 -translate-y-1/2",
  "top-[8%] left-[8%]",
  "top-1/2 left-0 -translate-y-1/2 -translate-x-1/2",
  "bottom-[8%] left-[8%]",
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
  const [currentActingPlayer, setCurrentActingPlayer] = useState(null);
  const [chipAnimations, setChipAnimations] = useState([]);
  const [showdown, setShowdown] = useState(false);

  const autoFoldRef = useRef(false);
  const decisionTimerRef = useRef(null);
  const autoNewHandRef = useRef(null);
  const botActionQueueRef = useRef([]);
  const processingBotsRef = useRef(false);
  const chipSoundRef = useRef(null);
  const bgMusicRef = useRef(null);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicVolume, setMusicVolume] = useState(0.2);

  // Initialize sounds
  useEffect(() => {
    // Chip sound - short casino chip sound
    chipSoundRef.current = new Audio('https://cdn.freesound.org/previews/536/536946_11935698-lq.mp3');
    chipSoundRef.current.volume = 0.4;
    
    // Background music - smooth jazz/lounge casino music
    bgMusicRef.current = new Audio('https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3');
    bgMusicRef.current.loop = true;
    bgMusicRef.current.volume = musicVolume;
    
    return () => {
      if (bgMusicRef.current) {
        bgMusicRef.current.pause();
        bgMusicRef.current = null;
      }
    };
  }, []);

  // Update music volume
  useEffect(() => {
    if (bgMusicRef.current) {
      bgMusicRef.current.volume = musicVolume;
    }
  }, [musicVolume]);

  // Play chip sound
  const playChipSound = useCallback(() => {
    if (chipSoundRef.current) {
      chipSoundRef.current.currentTime = 0;
      chipSoundRef.current.play().catch(err => console.log('Audio play failed:', err));
    }
  }, []);

  // Toggle background music
  const toggleMusic = useCallback(() => {
    if (!bgMusicRef.current) return;
    
    if (musicPlaying) {
      bgMusicRef.current.pause();
      setMusicPlaying(false);
    } else {
      bgMusicRef.current.play().catch(err => {
        console.log('Music play failed:', err);
        setMusicPlaying(false);
      });
      setMusicPlaying(true);
    }
  }, [musicPlaying]);

  // --------------------------------------------------
  // Chip Animation Helper
  // --------------------------------------------------
  const addChipAnimation = useCallback((fromSeat, amount) => {
    const animId = Date.now() + Math.random();
    setChipAnimations(prev => [...prev, { id: animId, fromSeat, amount }]);
    
    // Remove animation after it completes
    setTimeout(() => {
      setChipAnimations(prev => prev.filter(a => a.id !== animId));
    }, 1000);
  }, []);

  // Note: Auto-rebuy for bots would need backend API support
  // Currently the addChips API only works for the human player
  // If you want auto-rebuy for bots, you'll need to update your backend

  // --------------------------------------------------
  // Detect showdown
  // --------------------------------------------------
  useEffect(() => {
    if (!game) return;
    
    // Showdown happens when betting_round is "finished" and there are active players
    const activePlayers = game.players?.filter(p => p.in_hand && !p.has_folded) || [];
    const isShowdown = game.betting_round === "finished" && activePlayers.length > 1;
    
    setShowdown(isShowdown);
  }, [game]);

  // --------------------------------------------------
  // API helpers
  // --------------------------------------------------

  const loadGameState = useCallback(
    async (id, { allowCreateNew = true } = {}) => {
      if (!id) return;
      try {
        setError(null);
        const state = await fetchState(id);

        if (state?.error) {
          if (state.error === "Game not found" && allowCreateNew) {
            await startNewGame();
            return;
          }
          throw new Error(state.error);
        }

        setGame(state);
        const hero = getHero(state);
        if (hero) setHeroName(hero.name || "You");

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
      setCurrentActingPlayer(null);
      setShowdown(false);
      botActionQueueRef.current = [];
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
        setCurrentActingPlayer(null);
        setShowdown(false);
        botActionQueueRef.current = [];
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

      // Show chip animation for human action
      if (action !== "fold" && betSize > 0) {
        addChipAnimation(hero.seat, betSize);
        playChipSound();
      }

      try {
        const data = await sendAction(gameId, action, betSize);
        const newState = data.state || data;
        setGame(newState);

        setHistory((prev) => [
          {
            ts: new Date().toLocaleTimeString(),
            text: `You chose ${action.toUpperCase()} on ${newState.betting_round?.toUpperCase()}.`,
          },
          ...prev.slice(0, 30),
        ]);

        // Small delay before bots start acting
        setTimeout(() => {
          setThinking(false);
          setCurrentActingPlayer(null);
        }, 500);
      } catch (err) {
        console.error(err);
        setError("Failed to send action.");
        setThinking(false);
      } finally {
        setActionLoading(false);
      }
    },
    [gameId, betSize, actionLoading, thinking, game, addChipAnimation, playChipSound]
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
  // Bot Action Simulation with Smart Timing
  // --------------------------------------------------
  useEffect(() => {
    if (!game || thinking || processingBotsRef.current) return;
    if (game.betting_round === "finished") return;

    const hero = getHero(game);
    const isHeroTurn = hero && hero.in_hand && !hero.has_folded;

    if (isHeroTurn) {
      setCurrentActingPlayer(hero.seat);
      return;
    }

    // Simulate bots acting with smart timing
    const activeBots = game.players.filter(
      p => !p.is_human && p.in_hand && !p.has_folded && p.stack > 0
    );

    if (activeBots.length > 0 && !processingBotsRef.current) {
      processingBotsRef.current = true;
      
      const processNextBot = (index) => {
        if (index >= activeBots.length) {
          processingBotsRef.current = false;
          setCurrentActingPlayer(null);
          // Refresh game state after all bots act
          setTimeout(() => loadGameState(gameId, { allowCreateNew: false }), 300);
          return;
        }

        const bot = activeBots[index];
        setCurrentActingPlayer(bot.seat);

        // Calculate thinking time based on hand strength
        const handStrength = calculateHandStrength(bot.hole_cards);
        const willBluff = Math.random() < 0.2; // 20% chance to bluff
        
        let thinkTime;
        if (handStrength > 0.7 || willBluff) {
          // Strong hand or bluffing: 5-10 seconds
          thinkTime = 5000 + Math.random() * 5000;
        } else if (handStrength > 0.4) {
          // Medium hand: 3-6 seconds
          thinkTime = 3000 + Math.random() * 3000;
        } else {
          // Weak hand: quick fold 1-3 seconds
          thinkTime = 1000 + Math.random() * 2000;
        }

        // Show chip animation when bot bets
        if (bot.contribution_this_round > 0) {
          addChipAnimation(bot.seat, bot.contribution_this_round);
          playChipSound();
        }

        setTimeout(() => {
          processNextBot(index + 1);
        }, thinkTime);
      };

      processNextBot(0);
    }
  }, [game, thinking, gameId, loadGameState, addChipAnimation, playChipSound]);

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
      }, 5000); // Extended to 5 seconds to show showdown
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

  const arrangedPlayers = (() => {
    if (!game?.players?.length) return [];
    const sorted = [...game.players].sort((a, b) => a.seat - b.seat);
    const heroIdx = sorted.findIndex((p) => p.is_human);
    if (heroIdx === -1) return sorted.map((p, i) => ({ player: p, seatIdx: i }));
    const len = sorted.length;
    return sorted.map((p, i) => {
      const relativeIdx = (i - heroIdx + len) % len;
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
      <header className="w-full max-w-6xl flex flex-col items-center mb-4">
        <h1 className="text-4xl font-extrabold tracking-wide mb-2">
          Poker AI Coach
        </h1>
        <div className="flex items-center gap-4">
          <button
            onClick={toggleMusic}
            className="flex items-center gap-2 px-4 py-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg border border-zinc-700 transition-colors"
          >
            <span className="text-xl">{musicPlaying ? '🔊' : '🔇'}</span>
            <span className="text-sm">{musicPlaying ? 'Music On' : 'Music Off'}</span>
          </button>
          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-400">Volume</span>
            <input
              type="range"
              min="0"
              max="100"
              value={musicVolume * 100}
              onChange={(e) => setMusicVolume(parseInt(e.target.value) / 100)}
              className="w-24 accent-indigo-500"
            />
          </div>
        </div>
      </header>

      <main className="w-full max-w-6xl flex flex-col gap-6">
        {/* TABLE + PLAYERS */}
        <section className="relative w-full mx-auto">
          <div
            className="relative mx-auto w-full max-w-5xl aspect-[2.5/1] rounded-full shadow-[0_0_80px_rgba(0,0,0,0.7)] bg-[radial-gradient(circle_at_50%_30%,#15803d,#064e3b)] border-[12px] border-emerald-900"
          >
            {/* Chip Animations */}
            {chipAnimations.map(anim => (
              <ChipAnimation 
                key={anim.id}
                fromSeat={anim.fromSeat}
                amount={anim.amount}
                arrangedPlayers={arrangedPlayers}
                playSound={playChipSound}
              />
            ))}

            {/* Pot + board */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <div className="text-xl font-bold text-amber-300 mb-1">
                Pot: ${game?.pot ?? 0}
              </div>
              <div className="text-xs uppercase tracking-wider text-emerald-100 mb-3">
                Street: {game?.betting_round?.toUpperCase() || "WAITING"}
              </div>

              <div className="mt-2">
                {boardCards && boardCards.length > 0 ? (
                  <CardsRow cards={boardCards} size="normal" />
                ) : (
                  <div className="text-xs text-emerald-100 opacity-70">
                    Community cards will appear here
                  </div>
                )}
              </div>

              {showdown && (
                <div className="mt-3 text-sm font-bold text-amber-400 bg-zinc-900/80 px-4 py-1 rounded-lg">
                  🏆 SHOWDOWN
                </div>
              )}
            </div>

            {/* Player seats */}
            <div className="absolute inset-0">
              {arrangedPlayers.map(({ player, seatIdx }) => {
                const posClass = SEAT_POSITIONS[seatIdx] || "top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2";
                const isHero = player.is_human;
                const isActing = currentActingPlayer === player.seat;
                const shouldShowCards = showdown && player.in_hand && !player.has_folded;

                return (
                  <div
                    key={player.id}
                    className={`absolute ${posClass} pointer-events-auto z-10`}
                  >
                    <div
                      className={`px-3 py-2 rounded-xl bg-zinc-900/95 border-2 ${
                        isHero
                          ? "border-indigo-400 shadow-[0_0_20px_rgba(129,140,248,0.6)]"
                          : "border-zinc-700"
                      } text-xs min-w-[120px] text-zinc-100 ${
                        isActing ? "ring-4 ring-amber-400 shadow-[0_0_30px_rgba(251,191,36,0.8)] animate-pulse" : ""
                      } backdrop-blur-sm transition-all duration-300`}
                    >
                      <div className="font-semibold truncate mb-1 text-center">
                        {isHero ? heroName || "You" : player.name}
                      </div>
                      <div className="flex justify-between text-[11px] text-zinc-300">
                        <span>{player.position}</span>
                        <span className="font-mono">${player.stack}</span>
                      </div>
                      <div className="mt-1 text-[10px] text-zinc-400 text-center">
                        Bet: ${player.contribution_this_round ?? 0}
                      </div>
                      {player.has_folded && (
                        <div className="mt-1 text-[11px] text-rose-400 text-center font-semibold">
                          FOLDED
                        </div>
                      )}
                      {/* Show cards during showdown */}
                      {shouldShowCards && !isHero && player.hole_cards && (
                        <div className="mt-2 flex justify-center gap-1">
                          <CardsRow cards={player.hole_cards} size="tiny" />
                        </div>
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
            <div className="flex flex-col items-center">
              <h2 className="text-xl font-semibold mb-3">Your Hand</h2>

              <div className="flex items-center gap-4 mb-2">
                {heroCards && heroCards.length > 0 ? (
                  <CardsRow cards={heroCards} size="large" />
                ) : (
                  <div className="text-sm text-zinc-400">
                    Waiting for cards…
                  </div>
                )}
              </div>

              <div className="text-xs text-zinc-400">
                Position: {hero?.position || "—"} • Stack: ${hero?.stack ?? 0}
              </div>
              {decisionSeconds !== null && (
                <div className="mt-2 text-sm font-bold text-amber-300">
                  ⏱ Time to act: {decisionSeconds}s
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-2 text-sm">
              <span className="text-zinc-300 w-24">Your name</span>
              <input
                type="text"
                value={heroName}
                onChange={(e) => setHeroName(e.target.value)}
                className="flex-1 bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                maxLength={20}
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <Button
                variant="secondary"
                disabled={actionLoading}
                onClick={handleAddChips}
              >
                💰 Add 1000 Chips
              </Button>
              <Button
                variant="secondary"
                disabled={actionLoading}
                onClick={() => startNewHand(gameId)}
              >
                🔄 New Hand
              </Button>
            </div>

            <div className="mt-2">
              <div className="flex justify-between items-center text-xs mb-1 text-zinc-300">
                <span>Bet / Raise Size</span>
                <span className="font-mono font-bold">${betSize}</span>
              </div>
              <input
                type="range"
                min={10}
                max={Math.max(1000, hero?.stack ?? 1000)}
                step={10}
                value={betSize}
                onChange={(e) => setBetSize(parseInt(e.target.value, 10))}
                className="w-full accent-indigo-500"
              />
            </div>

            <div className="flex flex-wrap justify-center sm:justify-start gap-3 mt-2">
              <Button
                className="bg-rose-600 hover:bg-rose-700"
                disabled={actionLoading || thinking}
                onClick={() => handleAction("fold")}
              >
                ✋ Fold
              </Button>
              <Button
                className="bg-indigo-600 hover:bg-indigo-700"
                disabled={actionLoading || thinking}
                onClick={() => handleAction("check_call")}
              >
                ✅ Check / Call
              </Button>
              <Button
                className="bg-amber-600 hover:bg-amber-700"
                disabled={actionLoading || thinking}
                onClick={() => handleAction("bet_raise")}
              >
                💰 Bet / Raise ${betSize}
              </Button>
            </div>

            <div className="mt-2">
              <Button
                className="bg-purple-600 hover:bg-purple-700 w-full"
                disabled={actionLoading}
                onClick={handleGetCoachAdvice}
              >
                🎓 Get Coach Advice
              </Button>
            </div>

            {thinking && (
              <div className="mt-2 text-sm text-zinc-300 text-center animate-pulse">
                Other players are thinking…
              </div>
            )}

            {error && (
              <div className="mt-2 text-xs text-rose-400 text-center">⚠️ {error}</div>
            )}

            {gameId && (
              <div className="mt-3 text-[10px] text-zinc-500 text-center font-mono">
                Game ID: {gameId.slice(0, 8)}...
              </div>
            )}
          </div>

          {/* RIGHT: COACH + HISTORY */}
          <div className="flex flex-col gap-4">
            <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 min-h-[200px]">
              <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
                <span>🎓</span> Coach Advice
              </h3>
              <div className="text-xs text-zinc-300 leading-relaxed">
                {coachText || (
                  <span className="text-zinc-500">
                    Click "Get Coach Advice" to see AI recommendations for this situation.
                  </span>
                )}
              </div>
            </div>

            <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 max-h-[240px] overflow-y-auto">
              <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
                <span>📜</span> Hand History
              </h3>
              {history.length === 0 ? (
                <div className="text-xs text-zinc-500">
                  Actions will appear here as you play.
                </div>
              ) : (
                <ul className="space-y-1 text-xs text-zinc-300">
                  {history.map((h, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="text-[10px] text-zinc-500 mt-[2px] font-mono">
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