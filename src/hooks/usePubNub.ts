import { useEffect, useRef, useState } from 'react';
import { pubnub, publishMessage, subscribeToChannel, unsubscribeFromChannel, QUIZ_CHANNELS, MESSAGE_TYPES } from '@/lib/pubnub';

export interface PubNubMessage {
  type: string;
  data: any;
  userId: string;
  timestamp: string;
}

export const usePubNub = () => {
  const [isConnected, setIsConnected] = useState(false);
  const [messages, setMessages] = useState<PubNubMessage[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
  const subscribedChannels = useRef<Set<string>>(new Set());

  useEffect(() => {
    // Set up connection status listeners
    pubnub.addListener({
      status: (statusEvent) => {
        if (statusEvent.category === 'PNConnectedCategory') {
          setIsConnected(true);
          console.log('PubNub connected');
        } else if (statusEvent.category === 'PNNetworkDownCategory') {
          setIsConnected(false);
          console.log('PubNub network down');
        }
      },
      presence: (presenceEvent) => {
        // Handle presence events (users joining/leaving)
        if (presenceEvent.action === 'join') {
          setOnlineUsers(prev => [...new Set([...prev, presenceEvent.uuid])]);
        } else if (presenceEvent.action === 'leave' || presenceEvent.action === 'timeout') {
          setOnlineUsers(prev => prev.filter(user => user !== presenceEvent.uuid));
        }
      }
    });

    return () => {
      // Cleanup: unsubscribe from all channels
      subscribedChannels.current.forEach(channel => {
        unsubscribeFromChannel(channel);
      });
      subscribedChannels.current.clear();
    };
  }, []);

  const subscribe = (channel: string, messageHandler?: (message: PubNubMessage) => void) => {
    if (!subscribedChannels.current.has(channel)) {
      subscribedChannels.current.add(channel);
      
      subscribeToChannel(channel, (message: PubNubMessage) => {
        // Add to global messages state
        setMessages(prev => [...prev, message]);
        
        // Call custom handler if provided
        if (messageHandler) {
          messageHandler(message);
        }
      });
    }
  };

  const unsubscribe = (channel: string) => {
    if (subscribedChannels.current.has(channel)) {
      subscribedChannels.current.delete(channel);
      unsubscribeFromChannel(channel);
    }
  };

  const publish = async (channel: string, type: string, data: any) => {
    try {
      await publishMessage(channel, { type, data });
      return true;
    } catch (error) {
      console.error('Failed to publish message:', error);
      return false;
    }
  };

  // Quiz-specific methods
  const joinQuizLobby = () => {
    subscribe(QUIZ_CHANNELS.LOBBY);
    publish(QUIZ_CHANNELS.LOBBY, MESSAGE_TYPES.PLAYER_JOINED, {
      playerName: `Player ${Math.floor(Math.random() * 1000)}`
    });
  };

  const submitAnswer = (questionId: number, answerIndex: number, isCorrect: boolean) => {
    publish(QUIZ_CHANNELS.GAME_ROOM, MESSAGE_TYPES.ANSWER_SUBMITTED, {
      questionId,
      answerIndex,
      isCorrect,
      timestamp: Date.now()
    });
  };

  const updateScore = (score: number, totalQuestions: number) => {
    publish(QUIZ_CHANNELS.LEADERBOARD, MESSAGE_TYPES.SCORE_UPDATE, {
      score,
      totalQuestions,
      percentage: Math.round((score / totalQuestions) * 100)
    });
  };

  const sendChatMessage = (message: string) => {
    publish(QUIZ_CHANNELS.CHAT, MESSAGE_TYPES.CHAT_MESSAGE, {
      message,
      timestamp: Date.now()
    });
  };

  return {
    isConnected,
    messages,
    onlineUsers,
    subscribe,
    unsubscribe,
    publish,
    // Quiz-specific methods
    joinQuizLobby,
    submitAnswer,
    updateScore,
    sendChatMessage
  };
};

export default usePubNub;
