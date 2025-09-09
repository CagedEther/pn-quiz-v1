import { useState, useEffect, useRef, useCallback } from 'react';
import PubNub from 'pubnub';
import { makePubNub, generateUUID } from '@/lib/pubnub';
import { ch } from '@/types/pubnub';

/**
 * Presence roster member
 */
export interface RosterMember {
  uuid: string;
  state?: any;
  lastSeen?: number; // Timestamp for presence expiration
}

/**
 * Channel type for presence subscription
 */
export type ChannelType = 'lobby' | 'question';

/**
 * Options for usePresence hook
 */
interface UsePresenceOptions {
  channelType?: ChannelType;
  client?: PubNub;
  uuid?: string;
  initialState?: Record<string, any>;
}

/**
 * Return type for usePresence hook
 */
interface UsePresenceReturn {
  channel: string;
  occupancy: number;
  roster: RosterMember[];
  setPresenceState: (partial: Record<string, any>) => Promise<void>;
  showReconnectHint: boolean;
  hostsOnline?: number;
  playersOnline?: number;
}

/**
 * PubNub Presence hook for tracking live player counts and roster
 * 
 * Features:
 * - Real-time occupancy tracking
 * - Lightweight roster with UUID and state
 * - Presence state management
 * - Automatic initial data loading via hereNow
 * 
 * @param gameId - Game identifier for channel naming
 * @param opts - Optional configuration
 * @returns Presence data and state management functions
 */
export function usePresence(
  gameId: string, 
  opts: UsePresenceOptions = {}
): UsePresenceReturn {
  const { channelType = 'question' } = opts;
  
  const [occupancy, setOccupancy] = useState<number>(0);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [showReconnectHint, setShowReconnectHint] = useState<boolean>(false);
  
  const pubnubRef = useRef<PubNub | null>(opts.client || null);
  const userIdRef = useRef<string>(opts.uuid || generateUUID());
  const [channel, setChannel] = useState<string>('');
  const debounceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastOccupancyRef = useRef<number>(0);
  const hasAnnouncedRef = useRef<boolean>(false); // Prevent duplicate announcements
  const cleanupIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Build channel name based on type
  const buildChannelName = useCallback((type: ChannelType, gameId: string): string => {
    return type === 'lobby' ? ch.lobby() : ch.question(gameId);
  }, []);

  // Update channel when dependencies change
  useEffect(() => {
    setChannel(buildChannelName(channelType, gameId));
  }, [channelType, gameId, buildChannelName]);

  // Debounced occupancy update to avoid flicker
  const updateOccupancyDebounced = useCallback((newOccupancy: number) => {
    // Clear existing timeout
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }

    // Handle immediate reconnect hint logic
    const wasDisconnected = lastOccupancyRef.current > 0 && newOccupancy === 0;
    const isReconnecting = lastOccupancyRef.current === 0 && newOccupancy > 0;
    
    if (wasDisconnected) {
      setShowReconnectHint(true);
    } else if (isReconnecting) {
      setShowReconnectHint(false);
    }

    // Debounce the actual occupancy update
    debounceTimeoutRef.current = setTimeout(() => {
      setOccupancy(newOccupancy);
      lastOccupancyRef.current = newOccupancy;
      
      // Auto-hide reconnect hint after a delay if we're back online
      if (newOccupancy > 0 && showReconnectHint) {
        setTimeout(() => setShowReconnectHint(false), 1000);
      }
    }, 300); // 300ms debounce as specified
  }, [showReconnectHint]);

  // Cleanup expired roster entries
  const cleanupExpiredEntries = useCallback(() => {
    const now = Date.now();
    const PRESENCE_TIMEOUT = 60000; // 60 seconds timeout
    
    setRoster(prev => {
      const activeRoster = prev.filter(member => {
        const timeSinceLastSeen = now - (member.lastSeen || 0);
        return timeSinceLastSeen < PRESENCE_TIMEOUT;
      });
      
      // Only update occupancy if roster changed
      if (activeRoster.length !== prev.length) {
        console.log(`Cleaned up expired entries: ${prev.length} -> ${activeRoster.length} members`);
        updateOccupancyDebounced(activeRoster.length);
      }
      
      return activeRoster;
    });
  }, [updateOccupancyDebounced]);

  // Add or update roster member with deduplication
  const updateRosterMember = useCallback((uuid: string, state: any) => {
    const now = Date.now();
    
    setRoster(prev => {
      // Find existing member
      const existingIndex = prev.findIndex(member => member.uuid === uuid);
      
      if (existingIndex >= 0) {
        // Update existing member's lastSeen
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          state,
          lastSeen: now
        };
        return updated;
      } else {
        // Add new member
        const newRoster = [...prev, { uuid, state, lastSeen: now }];
        console.log(`Added new member: ${uuid}, roster now has ${newRoster.length} members`);
        updateOccupancyDebounced(newRoster.length);
        return newRoster;
      }
    });
  }, [updateOccupancyDebounced]);

  // Initialize PubNub and presence tracking
  useEffect(() => {
    let mounted = true;
    if (!channel) return;

    const initPresence = async () => {
      try {
        // Initialize PubNub client
        if (!pubnubRef.current) {
          pubnubRef.current = makePubNub(userIdRef.current);
        }

        const pubnub = pubnubRef.current;

        // Set up presence listener
        const presenceListener = {
          presence: (presenceEvent: any) => {
            console.log('Presence event:', presenceEvent);
            
            if (presenceEvent.channel !== channel || !mounted) return;

            const { action, uuid, occupancy: eventOccupancy, state } = presenceEvent;

            // Update occupancy from presence event (debounced)
            if (typeof eventOccupancy === 'number') {
              updateOccupancyDebounced(eventOccupancy);
            }

            // Update roster based on presence action
            switch (action) {
              case 'join':
                console.log(`Official presence join: ${uuid}`);
                updateRosterMember(uuid, state);
                break;

              case 'leave':
              case 'timeout':
                console.log(`Official presence ${action}: ${uuid}`);
                setRoster(prev => {
                  const newRoster = prev.filter(member => member.uuid !== uuid);
                  if (newRoster.length !== prev.length) {
                    console.log(`Removed user: ${uuid}, roster now has ${newRoster.length} members`);
                    updateOccupancyDebounced(newRoster.length);
                  }
                  return newRoster;
                });
                break;

              case 'state-change':
                console.log(`Official presence state changed for user: ${uuid}`);
                updateRosterMember(uuid, state);
                break;

              case 'interval':
                // Handle bulk occupancy updates but don't modify roster
                console.log(`Presence interval update - occupancy: ${eventOccupancy}`);
                break;

              default:
                console.log('Unhandled presence action:', action);
            }
          },
          status: (statusEvent: any) => {
            console.log('Presence status:', statusEvent);
          }
        };

        // Add message listener for presence announcements
        const messageListener = {
          message: (messageEvent: any) => {
            if (messageEvent.channel === `${channel}-presence-announce`) {
              const { action, uuid, state } = messageEvent.message;
              
              if (action === 'announce' && mounted && uuid !== userIdRef.current) {
                // Only process announcements from other users to avoid self-duplication
                console.log('Received presence announcement from other user:', { uuid, state });
                updateRosterMember(uuid, state);
              }
            }
          }
        };

        // Add both listeners and subscribe
        pubnub.addListener(presenceListener);
        pubnub.addListener(messageListener);
        pubnub.subscribe({ 
          channels: [channel, `${channel}-presence-announce`], 
          withPresence: true 
        });

        // Delay hereNow call to allow presence to establish
        setTimeout(async () => {
          if (!mounted) return;
          
          try {
            const hereNowResponse = await pubnub.hereNow({ 
              channels: [channel], 
              includeUUIDs: true, 
              includeState: true 
            });

            console.log('Initial hereNow response:', hereNowResponse);

            if (mounted && hereNowResponse.channels && hereNowResponse.channels[channel]) {
              const channelData = hereNowResponse.channels[channel];
              
              // Only use hereNow data if we don't already have a roster from manual announcements
              setRoster(prev => {
                if (prev.length > 0) {
                  console.log('Keeping existing manual roster, ignoring hereNow:', prev.length, 'members');
                  return prev; // Keep existing roster
                } else {
                  // Set initial roster from hereNow only if empty
                  const initialRoster: RosterMember[] = (channelData.occupants || []).map((occupant: any) => ({
                    uuid: occupant.uuid,
                    state: occupant.state,
                    lastSeen: Date.now()
                  }));
                  
                  console.log('Set initial roster from hereNow:', initialRoster);
                  updateOccupancyDebounced(initialRoster.length);
                  return initialRoster;
                }
              });
            } else {
              console.log('No channel data in hereNow response');
              // Only set occupancy to 0 if we don't have a manually-built roster
              setRoster(prev => {
                if (prev.length === 0) {
                  updateOccupancyDebounced(0);
                }
                return prev;
              });
            }
          } catch (hereNowError) {
            console.error('Failed to get initial presence data:', hereNowError);
            // Don't throw here, presence should be non-blocking
          }
        }, 1000); // Wait 1 second for presence to establish

        console.log(`Subscribed to presence on channel: ${channel}`);

        // Set initial presence state after subscription is established (only once)
        if (!hasAnnouncedRef.current) {
          setTimeout(async () => {
            if (!mounted || hasAnnouncedRef.current) return;
            
            try {
              // Generate default presence state if not already set
              const defaultState = {
                name: `Player-${userIdRef.current.slice(-4)}`,
                avatar: `https://api.dicebear.com/7.x/personas/svg?seed=${userIdRef.current}`,
                timestamp: Date.now(),
                isOnline: true,
                ...opts.initialState // Merge any initial state passed in
              };
              
              
              // First set the PubNub state
              await pubnub.setState({
                channels: [channel],
                state: defaultState
              });
              
              console.log('Set initial presence state:', defaultState);
              
              // Then announce presence to other users
              try {
                await pubnub.publish({
                  channel: `${channel}-presence-announce`,
                  message: {
                    action: 'announce',
                    uuid: userIdRef.current,
                    state: defaultState
                  }
                });
                console.log('Announced presence on channel');
                hasAnnouncedRef.current = true; // Mark as announced
              } catch (announceError) {
                console.warn('Failed to announce presence:', announceError);
              }
              
            } catch (stateError) {
              console.warn('Failed to set initial presence state:', stateError);
            }
          }, 500); // Set state after subscription is established
        }

        // Start periodic cleanup
        cleanupIntervalRef.current = setInterval(cleanupExpiredEntries, 15000); // Every 15 seconds

      } catch (err) {
        console.error('Failed to initialize presence:', err);
        // Presence should be non-blocking, so don't throw
      }
    };

    initPresence();

    // Cleanup function
    return () => {
      mounted = false;
      
      // Clear debounce timeout
      if (debounceTimeoutRef.current) {
        clearTimeout(debounceTimeoutRef.current);
        debounceTimeoutRef.current = null;
      }
      
      // Clear cleanup interval
      if (cleanupIntervalRef.current) {
        clearInterval(cleanupIntervalRef.current);
        cleanupIntervalRef.current = null;
      }
      
      // Reset announcement flag so it can re-announce on next mount
      hasAnnouncedRef.current = false;
      
      if (pubnubRef.current) {
        try {
          pubnubRef.current.unsubscribe({ 
            channels: [channel, `${channel}-presence-announce`] 
          });
          pubnubRef.current.removeAllListeners();
          console.log(`Unsubscribed from presence channels: ${channel}, ${channel}-presence-announce`);
        } catch (err) {
          console.error('Error during presence cleanup:', err);
        }
      }
    };
  }, [channel, updateOccupancyDebounced, updateRosterMember, cleanupExpiredEntries]); // Add all callback dependencies

  // Function to set presence state
  const setPresenceState = useCallback(async (partial: Record<string, any>): Promise<void> => {
    
    if (!pubnubRef.current) {
      console.warn('PubNub client not initialized, cannot set presence state');
      return;
    }

    try {
      await pubnubRef.current.setState({
        channels: [channel],
        state: partial
      });
      
      console.log('Presence state updated:', partial);
    } catch (err) {
      console.error('Failed to set presence state:', err);
      // Don't throw, presence should be non-blocking
    }
  }, [channel]);

  // After roster state, compute counts
  const hostsOnline = roster.filter(m => m.state?.isHost === true).length;
  const playersOnline = roster.filter(m => m.state?.isHost !== true).length;

  return {
    channel,
    occupancy,
    roster,
    setPresenceState,
    showReconnectHint,
    hostsOnline,
    playersOnline,
  };
}
