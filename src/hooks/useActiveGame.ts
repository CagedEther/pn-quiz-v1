import { useEffect, useMemo, useState } from 'react';
import type PubNub from 'pubnub';
import { ch } from '@/types/pubnub';
import { getHubMeta, setHubMeta } from '@/lib/hub';
import { setGameMeta } from '@/lib/objects';

/**
 * Generate a random game ID
 */
function createGameId(): string {
  return Math.random().toString(36).slice(2, 8);
}

export interface UseActiveGameOptions {
  isHost?: boolean;
  hostUuid?: string;
}

export interface UseActiveGameReturn {
  activeGameId?: string;
  loading: boolean;
  launchNewGame?: () => Promise<string>;
}

/**
 * Hook for managing the active game hub system
 */
export function useActiveGame(pubnub: PubNub, opts?: UseActiveGameOptions): UseActiveGameReturn {
  const { isHost = false, hostUuid } = opts || {};
  const [activeGameId, setActiveGameId] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);

  // Listen for hub broadcasts so open players switch to new game
  useEffect(() => {
    const lobbyChannel = ch.lobby();
    pubnub.subscribe({ channels: [lobbyChannel] });
    
    const listener = {
      message: ({ channel, message }: any) => {
        if (channel === lobbyChannel && message?.type === 'active_changed' && typeof message?.gameId === 'string') {
          console.log(`📡 Active game changed to: ${message.gameId}`);
          setActiveGameId(message.gameId);
        }
      }
    };
    
    pubnub.addListener(listener);
    
    return () => {
      pubnub.removeListener(listener);
      pubnub.unsubscribe({ channels: [lobbyChannel] });
    };
  }, [pubnub]);

  // Initial hub pointer - fetch current active game on mount
  useEffect(() => {
    let mounted = true;
    
    const fetchHubState = async () => {
      try {
        const hub = await getHubMeta(pubnub);
        if (!mounted) return;
        
        if (hub?.currentGameId) {
          console.log(`🎯 Found active game from hub: ${hub.currentGameId}`);
          setActiveGameId(hub.currentGameId);
        }
      } catch (error) {
        console.warn('Failed to fetch initial hub state:', error);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    fetchHubState();
    
    return () => { 
      mounted = false; 
    };
  }, [pubnub]);

  // Host launches a new game
  const launchNewGame = useMemo(() => {
    if (!isHost) return undefined;
    
    return async (): Promise<string> => {
      try {
        const id = createGameId();
        console.log(`🚀 Host launching new game: ${id}`);
        
        // Initialize game metadata
        await setGameMeta(pubnub, id, { 
          status: 'waiting', 
          round: 0, 
          leaderboard: [] 
        });
        
        // Update hub to point to new game
        await setHubMeta(pubnub, { 
          currentGameId: id, 
          hostUuid: hostUuid || 'unknown',
        });
        
        // Broadcast to all players that the active game has changed
        await pubnub.publish({ 
          channel: ch.lobby(), 
          message: { 
            type: 'active_changed', 
            gameId: id,
            hostUuid: hostUuid || 'unknown',
            timestamp: Date.now()
          } 
        });
        
        setActiveGameId(id);
        console.log(`✅ Successfully launched game: ${id}`);
        return id;
      } catch (error) {
        console.error('Failed to launch new game:', error);
        throw error;
      }
    };
  }, [isHost, pubnub, hostUuid]);

  return { 
    activeGameId, 
    loading, 
    launchNewGame 
  };
}

