import { useState, useEffect, useRef, useCallback } from 'react';
import PubNub from 'pubnub';
import { makePubNub, generateUUID } from '@/lib/pubnub';
import { 
  AnswerMessage, 
  EventMessage, 
  SendAnswerParams, 
  PubNubAnswersState, 
  PubNubMessage,
  ch 
} from '@/types/pubnub';

interface UsePubNubAnswersReturn extends PubNubAnswersState {
  sendAnswer: (params: SendAnswerParams) => Promise<void>;
  isConnected: boolean;
  error: string | null;
}

interface UsePubNubAnswersProps {
  gameId: string;
  client?: PubNub;
}

// Answer key - could be loaded from props or API
const ANSWER_KEY: Record<string, 'A' | 'B' | 'C' | 'D'> = {
  'q-sample-1': 'C', // Saturn has most moons
  // Add more questions here
};

const POINTS_PER_CORRECT = 10;

export function usePubNubAnswersSimplified({ 
  gameId, 
  client 
}: UsePubNubAnswersProps): UsePubNubAnswersReturn {
  const [lastEvent, setLastEvent] = useState<PubNubAnswersState['lastEvent']>();
  const [leaderboard, setLeaderboard] = useState<PubNubAnswersState['leaderboard']>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const pubnubRef = useRef<PubNub | null>(null);
  const userIdRef = useRef<string>(generateUUID());
  const answersRef = useRef<Map<string, AnswerMessage[]>>(new Map()); // questionId -> answers[]
  const processedQuestions = useRef<Set<string>>(new Set()); // Track processed questions

  const answersChannel = ch.answers(gameId);
  const eventsChannel = ch.events(gameId);

  // Process answers and determine first correct
  const processAnswers = useCallback((questionId: string) => {
    if (processedQuestions.current.has(questionId)) return;
    
    const answers = answersRef.current.get(questionId) || [];
    const correctAnswer = ANSWER_KEY[questionId];
    
    if (!correctAnswer || answers.length === 0) return;

    // Find all correct answers, sorted by timestamp (earliest first)
    const correctAnswers = answers
      .filter(answer => answer.answerId === correctAnswer)
      .sort((a, b) => {
        // Use PubNub timetoken for ordering (string comparison works for timetokens)
        return a.timetoken.localeCompare(b.timetoken);
      });

    if (correctAnswers.length === 0) return;

    // Award points to first correct answer
    const winner = correctAnswers[0];
    
    // Update leaderboard
    setLeaderboard(current => {
      const updated = [...current];
      const existingIndex = updated.findIndex(entry => entry.uuid === winner.uuid);
      
      if (existingIndex >= 0) {
        updated[existingIndex].score += POINTS_PER_CORRECT;
      } else {
        updated.push({ uuid: winner.uuid, score: POINTS_PER_CORRECT });
      }
      
      // Sort by score descending
      return updated.sort((a, b) => b.score - a.score);
    });

    // Publish first_correct event
    const firstCorrectEvent: EventMessage = {
      type: 'first_correct',
      gameId,
      questionId,
      uuid: winner.uuid,
      answerId: winner.answerId,
      points: POINTS_PER_CORRECT,
      timestamp: Date.now()
    };

    if (pubnubRef.current) {
      pubnubRef.current.publish({
        channel: eventsChannel,
        message: firstCorrectEvent
      });
    }

    // Mark question as processed
    processedQuestions.current.add(questionId);
    
    console.log(`🎯 First correct answer: ${winner.uuid} for question ${questionId}`);
  }, [gameId, eventsChannel]);

  useEffect(() => {
    let mounted = true;

    const initPubNub = async () => {
      try {
        if (client) {
          pubnubRef.current = client;
        } else if (!pubnubRef.current) {
          pubnubRef.current = makePubNub(userIdRef.current);
        }

        const pubnub = pubnubRef.current;

        const listener = {
          message: (messageEvent: PubNubMessage<AnswerMessage | EventMessage>) => {
            console.log('Received message:', messageEvent);
            
            if (!mounted) return;

            // Handle answers channel - collect all answers
            if (messageEvent.channel === answersChannel) {
              const answerMessage = messageEvent.message as AnswerMessage;
              
              if (answerMessage.type === 'answer') {
                // Add timetoken to the answer for sorting
                const answerWithTimetoken = {
                  ...answerMessage,
                  timetoken: messageEvent.timetoken
                };

                // Store answer
                const questionId = answerMessage.questionId;
                const currentAnswers = answersRef.current.get(questionId) || [];
                currentAnswers.push(answerWithTimetoken);
                answersRef.current.set(questionId, currentAnswers);

                // Process after a small delay to collect simultaneous answers
                setTimeout(() => {
                  if (mounted) {
                    processAnswers(questionId);
                  }
                }, 100); // 100ms delay to collect near-simultaneous answers

                // Publish answer_received event
                const answerReceivedEvent: EventMessage = {
                  type: 'answer_received',
                  gameId,
                  questionId,
                  uuid: answerMessage.uuid,
                  answerId: answerMessage.answerId,
                  timestamp: Date.now()
                };

                pubnub.publish({
                  channel: eventsChannel,
                  message: answerReceivedEvent
                });
              }
            }

            // Handle events channel
            if (messageEvent.channel === eventsChannel) {
              const eventMessage = messageEvent.message as EventMessage;
              setLastEvent(eventMessage);

              switch (eventMessage.type) {
                case 'first_correct':
                  console.log(`🎯 First correct answer! Winner: ${eventMessage.uuid}`);
                  break;
                case 'answer_received':
                  console.log(`📨 Answer received from: ${eventMessage.uuid}`);
                  break;
                default:
                  console.log(`📢 Event: ${eventMessage.type}`);
                  break;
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
            } else if (
              statusEvent.category === 'PNNetworkDownCategory' || 
              statusEvent.category === 'PNNetworkIssuesCategory'
            ) {
              if (mounted) {
                setIsConnected(false);
                setError('Network connection issues');
              }
            }
          }
        };

        pubnub.addListener(listener);
        pubnub.subscribe({
          channels: [answersChannel, eventsChannel]
        });

        console.log(`Subscribed to: ${answersChannel}, ${eventsChannel}`);

      } catch (err) {
        console.error('Failed to initialize PubNub:', err);
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Failed to connect to PubNub');
          setIsConnected(false);
        }
      }
    };

    initPubNub();

    return () => {
      mounted = false;
      if (pubnubRef.current) {
        pubnubRef.current.unsubscribe({
          channels: [answersChannel, eventsChannel]
        });
        if (!client) {
          pubnubRef.current.removeAllListeners();
        }
      }
    };
  }, [answersChannel, eventsChannel, client, processAnswers]);

  const sendAnswer = useCallback(async ({ questionId, answerId, uuid }: SendAnswerParams) => {
    if (!pubnubRef.current) {
      throw new Error('PubNub not initialized');
    }

    try {
      const answerMessage: AnswerMessage = {
        type: 'answer',
        gameId,
        questionId,
        answerId,
        uuid,
      };

      const result = await pubnubRef.current.publish({
        channel: answersChannel,
        message: answerMessage
      });

      console.log('Answer published successfully:', result);
      setError(null);
    } catch (err) {
      console.error('Failed to publish answer:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to publish answer';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  }, [gameId, answersChannel]);

  return {
    lastEvent,
    leaderboard,
    sendAnswer,
    isConnected,
    error,
  };
};
