import { useState, useEffect, useRef, useCallback } from 'react';
import PubNub from 'pubnub';
import { makePubNub, generateUUID } from '@/lib/pubnub';
import { setGameMeta } from '@/lib/objects';
import { 
  AnswerMessage, 
  EventMessage, 
  PubNubMessage,
  LBEntry,
  ch
} from '@/types/pubnub';

interface SendAnswerParams {
  questionId: string;
  answerId: 'A' | 'B' | 'C' | 'D';
  uuid: string;
}

interface UsePubNubAnswersReturn {
  sendAnswer: (args: SendAnswerParams) => Promise<void>;
  lastEvent?: { type: 'first_correct' | 'correct_answer' | 'leaderboard'; [k: string]: any };
  leaderboard: LBEntry[];
  setLeaderboard: (leaderboard: LBEntry[]) => void;
  isConnected: boolean;
  error: string | null;
}

// Dev-only answer key (guarded with import.meta.env.DEV)
const DEV_ANSWERS: Record<string, 'A' | 'B' | 'C' | 'D'> = {
  'q-sample-1': 'C', // Saturn has most moons
  'q-1': 'C',
  'q-2': 'B',
  // Add more dev questions here
};

const FIRST_CORRECT_POINTS = 10;
const SUBSEQUENT_CORRECT_POINTS = 5;

export function usePubNubAnswers(
  gameId: string, 
  opts?: { isHost?: boolean }
): UsePubNubAnswersReturn {
  const [lastEvent, setLastEvent] = useState<{ type: 'first_correct' | 'leaderboard'; [k: string]: any }>();
  const [leaderboard, setLeaderboard] = useState<LBEntry[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const pubnubRef = useRef<PubNub | null>(null);
  const userIdRef = useRef<string>(generateUUID());
  
  // Host-only state (referee data)
  const awardedRef = useRef<Map<string, { winnerUuid: string; tt: string }>>(new Map());
  const correctAnswersRef = useRef<Map<string, string[]>>(new Map()); // questionId -> [uuid1, uuid2, ...]
  const scoresRef = useRef<Map<string, number>>(new Map());
  const answerKeyRef = useRef<Map<string, 'A' | 'B' | 'C' | 'D'>>(new Map());
  
  const isHost = opts?.isHost || false;
  
  // Generate channel names
  const ANSWERS = ch.answers(gameId);
  const EVENTS = ch.events(gameId);
  const QUESTION = ch.question(gameId);

  // Host-only: Process incoming answer for adjudication
  const processAnswer = useCallback((answerMessage: AnswerMessage, timetoken: string) => {
    if (!isHost) return;
    
    const { questionId, answerId, uuid } = answerMessage;
    
    // Validate answer correctness
    let correctAnswer = answerKeyRef.current.get(questionId);
    if (!correctAnswer && import.meta.env.DEV) {
      correctAnswer = DEV_ANSWERS[questionId];
    }
    if (!correctAnswer) {
      console.warn(`No answer key for question ${questionId}`);
      return;
    }
    
    // Check if answer is correct
    if (answerId !== correctAnswer) {
      console.log(`Incorrect answer from ${uuid}: ${answerId} (correct: ${correctAnswer})`);
      return;
    }
    
    // Get current correct answers for this question
    const currentCorrectAnswers = correctAnswersRef.current.get(questionId) || [];
    
    // Check if this player already answered this question correctly
    if (currentCorrectAnswers.includes(uuid)) {
      console.log(`Player ${uuid} already answered question ${questionId} correctly`);
      return;
    }
    
    // Determine points to award
    const isFirstCorrect = currentCorrectAnswers.length === 0;
    const pointsToAward = isFirstCorrect ? FIRST_CORRECT_POINTS : SUBSEQUENT_CORRECT_POINTS;
    
    // Add this player to the correct answers list
    const updatedCorrectAnswers = [...currentCorrectAnswers, uuid];
    correctAnswersRef.current.set(questionId, updatedCorrectAnswers);
    
    // Update scores
    const currentScore = scoresRef.current.get(uuid) || 0;
    const newScore = currentScore + pointsToAward;
    scoresRef.current.set(uuid, newScore);
    
    // Create updated leaderboard
    const newLeaderboard: LBEntry[] = Array.from(scoresRef.current.entries())
      .map(([uuid, score]) => ({ uuid, score }))
      .sort((a, b) => b.score - a.score);
    
    setLeaderboard(newLeaderboard);
    
    // Publish correct answer event
    const correctAnswerEvent = {
      type: isFirstCorrect ? 'first_correct' : 'correct_answer' as const,
      gameId,
      questionId,
      winnerUuid: uuid,
      award: pointsToAward,
      timetoken,
      isFirstCorrect
    };
    
    setLastEvent(correctAnswerEvent);
    
    // Publish leaderboard event  
    const leaderboardEvent = {
      type: 'leaderboard' as const,
      gameId,
      entries: newLeaderboard
    };
    
    if (pubnubRef.current) {
      // Publish events
      pubnubRef.current.publish({
        channel: EVENTS,
        message: correctAnswerEvent
      }).catch(console.error);
      
      pubnubRef.current.publish({
        channel: EVENTS,
        message: leaderboardEvent
      }).catch(console.error);

      // Persist game state to PubNub Objects (don't block UI)
      setGameMeta(pubnubRef.current, gameId, {
        status: 'in_progress',
        leaderboard: newLeaderboard,
      }).catch((err) => {
        console.warn('Failed to persist game state to Objects:', err);
      });
    }
    
    console.log(`🎯 ${isFirstCorrect ? 'First' : 'Subsequent'} correct answer! Player: ${uuid}, Question: ${questionId}, Points: ${pointsToAward}`);
    console.log('📊 Updated leaderboard:', newLeaderboard);
  }, [isHost, gameId]);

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
          message: (messageEvent: PubNubMessage<AnswerMessage | EventMessage>) => {
            console.log('Received message:', messageEvent);
            
            if (!mounted) return;

            // Handle answers channel (host only)
            if (messageEvent.channel === ANSWERS && isHost) {
              const answerMessage = messageEvent.message as AnswerMessage;
              
              if (answerMessage.type === 'answer') {
                const timetoken = messageEvent.timetoken?.toString() || '';
                processAnswer(answerMessage, timetoken);
              }
            }
            
            // Handle question channel (all clients - for dynamic answer key)
            if (messageEvent.channel === QUESTION) {
              const qm = messageEvent.message as any; // QuestionMessage
              if (qm?.type === 'question') {
                const idx = qm.choices.findIndex((c: any) => c.id === qm.correctChoiceId);
                const letter = (['A','B','C','D'] as const)[idx];
                if (letter) answerKeyRef.current.set(qm.questionId, letter);
              }
            }
            
            // Handle events channel (all clients)
            if (messageEvent.channel === EVENTS) {
              const eventMessage = messageEvent.message as EventMessage;
              
              // Update state with received events
              setLastEvent(eventMessage);
              
              // Handle different event types
              switch (eventMessage.type) {
                case 'first_correct':
                  console.log(`📥 Received first_correct event: ${(eventMessage as any).winnerUuid} gets ${(eventMessage as any).award} points`);
                  break;
                  
                case 'correct_answer':
                  console.log(`📥 Received subsequent correct event: ${(eventMessage as any).winnerUuid} gets ${(eventMessage as any).award} points`);
                  break;
                  
                case 'leaderboard':
                  if ('entries' in eventMessage) {
                    const entries = (eventMessage as any).entries as LBEntry[];
                    setLeaderboard(entries);
                    console.log(`📥 Received leaderboard update:`, entries);
                  }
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

        // Add listener and subscribe
        pubnub.addListener(listener);
        
        // Determine subscription channels
        const channels = [EVENTS, QUESTION];
        if (isHost) {
          channels.push(ANSWERS);
        }
        
        pubnub.subscribe({ channels });

        const channelsList = isHost ? `${ANSWERS}, ${EVENTS}, ${QUESTION}` : `${EVENTS}, ${QUESTION}`;
        console.log(`Subscribed to channels: ${channelsList}`);
        console.log(`Host mode: ${isHost}`);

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
        const channels = [EVENTS, QUESTION];
        if (isHost) {
          channels.push(ANSWERS);
        }
        
        pubnubRef.current.unsubscribe({ channels });
        pubnubRef.current.removeAllListeners();
        
        const channelsList = isHost ? `${ANSWERS}, ${EVENTS}, ${QUESTION}` : `${EVENTS}, ${QUESTION}`;
        console.log(`Unsubscribed from channels: ${channelsList}`);
      }
    };
  }, [ANSWERS, EVENTS, QUESTION, isHost, processAnswer]);

  // Function to send an answer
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
        channel: ANSWERS,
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
  }, [gameId, ANSWERS]);

  return {
    sendAnswer,
    lastEvent,
    leaderboard,
    setLeaderboard,
    isConnected,
    error,
  };
}