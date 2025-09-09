import { useState, useEffect, useRef, useCallback } from 'react';
import PubNub from 'pubnub';
import { makePubNub, generateUUID } from '@/lib/pubnub';
import { setGameMeta } from '@/lib/objects';
import { QuestionMessage, PubNubMessage, ch } from '@/types/pubnub';

interface UsePubNubQuestionProps {
  gameId: string;
}

interface UsePubNubQuestionReturn {
  question: QuestionMessage | null;
  publishQuestion: (questionData: Omit<QuestionMessage, 'type'>) => Promise<void>;
  isConnected: boolean;
  error: string | null;
}

export function usePubNubQuestion({ gameId }: UsePubNubQuestionProps): UsePubNubQuestionReturn {
  const [question, setQuestion] = useState<QuestionMessage | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pubnubRef = useRef<PubNub | null>(null);
  const userIdRef = useRef<string>(generateUUID());
  const lastQuestionIdRef = useRef<string | undefined>();

  // Generate the channel name for the specific game
  const questionChannel = ch.question(gameId);

  // Initialize PubNub connection
  useEffect(() => {
    let mounted = true;

    const initPubNub = async () => {
      try {
        if (!pubnubRef.current) {
          pubnubRef.current = makePubNub(userIdRef.current);
        }

        const pubnub = pubnubRef.current;

        // Set up message listener
        const listener = {
          message: (messageEvent: PubNubMessage<QuestionMessage>) => {
            console.log('Received message:', messageEvent);
            
            if (messageEvent.channel === questionChannel && 
                messageEvent.message.type === 'question') {
              const incoming = messageEvent.message;
              if (lastQuestionIdRef.current === incoming.questionId) return;
              lastQuestionIdRef.current = incoming.questionId;
              if (mounted) {
                setQuestion(incoming);
                setError(null);
              }
            }
          },
          status: (statusEvent: any) => {
            console.log('PubNub Status:', statusEvent);
            
            if (statusEvent.category === 'PNConnectedCategory') {
              if (mounted) {
                setIsConnected(true);
                setError(null);
              }
            } else if (statusEvent.category === 'PNNetworkDownCategory' || 
                      statusEvent.category === 'PNNetworkIssuesCategory') {
              if (mounted) {
                setIsConnected(false);
                setError('Network connection issues');
              }
            }
          }
        };

        // Add listener and subscribe to the question channel
        pubnub.addListener(listener);
        pubnub.subscribe({
          channels: [questionChannel]
        });

        console.log(`Subscribed to channel: ${questionChannel}`);

      } catch (err) {
        console.error('Failed to initialize PubNub:', err);
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Failed to connect to PubNub');
          setIsConnected(false);
        }
      }
    };

    initPubNub();

    // Cleanup function
    return () => {
      mounted = false;
      if (pubnubRef.current) {
        pubnubRef.current.unsubscribe({
          channels: [questionChannel]
        });
        pubnubRef.current.removeAllListeners();
        console.log(`Unsubscribed from channel: ${questionChannel}`);
      }
    };
  }, [questionChannel]);

  // Function to publish a question
  const publishQuestion = useCallback(async (questionData: Omit<QuestionMessage, 'type'>) => {
    if (!pubnubRef.current) {
      throw new Error('PubNub not initialized');
    }

    try {
      const questionMessage: QuestionMessage = {
        type: 'question',
        ...questionData
      };

      const result = await pubnubRef.current.publish({
        channel: questionChannel,
        message: questionMessage
      });

      console.log('Question published successfully:', result);
      
      // Persist question state to Objects
      try {
        await setGameMeta(pubnubRef.current, questionData.gameId, {
          status: 'in_progress',
          currentQuestionId: questionData.questionId,
          updatedAt: Date.now(),
        });
      } catch (metaError) {
        // Don't block the UI if Objects persistence fails
        console.warn('Failed to persist question state to Objects:', metaError);
      }
      
      setError(null);
    } catch (err) {
      console.error('Failed to publish question:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to publish question';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  }, [questionChannel]);

  return {
    question,
    publishQuestion,
    isConnected,
    error
  };
}
