import { useState, useEffect } from 'react';
import type { PubNub } from 'pubnub';
import { getGameMeta } from '@/lib/objects';
import { fetchLastMessage, fetchLastEventOfType } from '@/lib/history';
import { ch, LBEntry } from '@/types/pubnub';

interface UseHydrateGameOptions {
  setQuestion?: (q: any) => void;
  setLeaderboard?: (lb: LBEntry[]) => void;
  setCurrentQuestionId?: (id?: string) => void;
}

interface UseHydrateGameReturn {
  hydrated: boolean;
  error?: string;
}

export function useHydrateGame(
  pubnub: PubNub,
  gameId: string,
  opts?: UseHydrateGameOptions
): UseHydrateGameReturn {
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    let mounted = true;

    const hydrateGame = async () => {
      try {
        // 1) Objects first - get persistent game state
        console.log('Hydrating from Objects...');
        const meta = await getGameMeta(pubnub, gameId);
        
        if (meta?.leaderboard && opts?.setLeaderboard) {
          opts.setLeaderboard(meta.leaderboard);
          console.log('Hydrated leaderboard from Objects:', meta.leaderboard);
        }
        
        if (meta?.currentQuestionId && opts?.setCurrentQuestionId) {
          opts.setCurrentQuestionId(meta.currentQuestionId);
          console.log('Hydrated currentQuestionId from Objects:', meta.currentQuestionId);
        }

        // 2) History next - get latest messages
        console.log('Hydrating from History...');
        
        // Get last question
        const lastQuestion = await fetchLastMessage(pubnub, ch.question(gameId));
        if (lastQuestion?.message?.type === 'question' && opts?.setQuestion) {
          opts.setQuestion(lastQuestion.message);
          console.log('Hydrated question from History:', lastQuestion.message);
        }
        
        // Get last leaderboard as fallback if Objects missing
        if (!meta?.leaderboard) {
          const lastLeaderboard = await fetchLastEventOfType(pubnub, ch.events(gameId), 'leaderboard', 20);
          if (lastLeaderboard?.message?.entries && opts?.setLeaderboard) {
            opts.setLeaderboard(lastLeaderboard.message.entries);
            console.log('Hydrated leaderboard from History fallback:', lastLeaderboard.message.entries);
          }
        }

        if (mounted) {
          setHydrated(true);
          console.log('Game hydration completed successfully');
        }
      } catch (err) {
        console.error('Failed to hydrate game state:', err);
        const errorMessage = err instanceof Error ? err.message : 'Failed to hydrate game state';
        
        if (mounted) {
          setError(errorMessage);
          setHydrated(true); // Still set hydrated to true so UI can continue
        }
      }
    };

    // Only run hydration once per game
    if (!hydrated) {
      hydrateGame();
    }

    return () => {
      mounted = false;
    };
  }, [pubnub, gameId]); // Removed opts from dependencies

  return { hydrated, error };
}
