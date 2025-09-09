
import React, { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Brain, Trophy, RotateCcw, X, Send } from "lucide-react";
import { usePubNubQuestion } from "@/hooks/usePubNubQuestion";
import { usePubNubAnswers } from "@/hooks/usePubNubAnswers";
import { usePresence } from "@/hooks/usePresence";
import { useHydrateGame } from "@/hooks/useHydrateGame";
import { useActiveGame } from "@/hooks/useActiveGame";
import { makePubNub } from "@/lib/pubnub";
import { generateUUID } from "@/lib/pubnub";
import LeaderboardPanel from '@/components/LeaderboardPanel';
import quizData from '../../media-trivia-quiz.json';


// Fisher-Yates shuffle helper
function shuffleInPlace<T>(array: T[]): T[] {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

type GameState = "start" | "playing" | "finished";

interface QuizAppProps {
  gameId?: string;
  isHost?: boolean;
}

const QuizApp = ({ gameId = "demo-game", isHost = false }: QuizAppProps) => {
  const [gameState, setGameState] = useState<GameState>("start");
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [playerUUID] = useState(() => generateUUID());
  const [hostQuestionIndex, setHostQuestionIndex] = useState(0);
  
  // PubNub instance - shared across all hooks
  const [pubnub] = useState(() => makePubNub(playerUUID));
  
  // Active game management
  const { activeGameId, loading, launchNewGame } = useActiveGame(pubnub, { 
    isHost, 
    hostUuid: playerUUID 
  });
  
  // Use activeGameId if available, otherwise fall back to prop
  const effectiveGameId = activeGameId || gameId;
  
  // PubNub integration for real-time questions
  const { question: pubNubQuestion, publishQuestion, isConnected, error } = usePubNubQuestion({ gameId: effectiveGameId });
  
  // PubNub integration for answers
  const { 
    sendAnswer, 
    lastEvent, 
    leaderboard,
    setLeaderboard,
    isConnected: answersConnected, 
    error: answersError 
  } = usePubNubAnswers(effectiveGameId, { isHost });
  
  // PubNub presence integration for live player counts
  const { 
    occupancy, 
    roster, 
    setPresenceState,
    showReconnectHint,
    hostsOnline,
    playersOnline
  } = usePresence(effectiveGameId, { 
    channelType: 'question', 
    client: pubnub, 
    uuid: playerUUID,
    initialState: isHost ? { isHost: true } : undefined
  });

  // Late joiner hydration
  const { hydrated } = useHydrateGame(
    pubnub, 
    effectiveGameId, 
    {
      setQuestion: () => {}, // Not needed for real-time only mode
      setLeaderboard, // Use the real setter from usePubNubAnswers
      setCurrentQuestionId: () => {}, // Not needed for real-time only mode
    }
  );
  
  const [isRealTimeMode, setIsRealTimeMode] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string>("");
  
  // Host preview data derived from the live question
  const hostPreview = useMemo(() => {
    if (!isRealTimeMode) return null;
    const q = pubNubQuestion;
    if (!q) return null;
    const idx = q.choices?.findIndex((c: any) => c.id === q.correctChoiceId) ?? -1;
    const correctText = idx >= 0 ? q.choices[idx].text : undefined;
    return { text: q.text, correctText, explanation: q.explanation };
  }, [isRealTimeMode, pubNubQuestion]);

  // Handle PubNub answer events
  useEffect(() => {
    if (lastEvent) {
      switch (lastEvent.type) {
        case 'first_correct':
          // Winner flash display
          const winnerDisplay = lastEvent.winnerUuid === playerUUID ? "You" : lastEvent.winnerUuid;
          // TODO: In Step 5 we'll map winnerUuid to display name via App Context
          setFeedbackMessage(`🏆 First correct: ${winnerDisplay} (+${lastEvent.award})`);
          setTimeout(() => setFeedbackMessage(""), 4000);
          break;
        case 'correct_answer':
          // Subsequent correct answer display
          const subsequentWinnerDisplay = lastEvent.winnerUuid === playerUUID ? "You" : lastEvent.winnerUuid;
          setFeedbackMessage(`✅ Correct: ${subsequentWinnerDisplay} (+${lastEvent.award})`);
          setTimeout(() => setFeedbackMessage(""), 3000);
          break;
        case 'leaderboard':
          setFeedbackMessage("📊 Leaderboard updated!");
          setTimeout(() => setFeedbackMessage(""), 2000);
          break;
      }
    }
  }, [lastEvent, playerUUID]);


  // Reset state when a new real-time question arrives
  useEffect(() => {
    if (!isRealTimeMode || !pubNubQuestion?.questionId) return;
    setSelectedAnswer(null);
    setShowResult(false);
  }, [isRealTimeMode, pubNubQuestion?.questionId]);

  const startRealTimeMode = () => {
    setIsRealTimeMode(true);
    setGameState("playing");
    setSelectedAnswer(null);
    setShowResult(false);
  };

  const publishJsonQuestion = async (qIndex: number) => {
    if (!isHost) return;
    const raw = (quizData as any).questions[qIndex];
    if (!raw) return;

    // Build stable choice IDs off the raw index BEFORE shuffling
    const baseChoices = raw.options.map((text: string, idx: number) => ({ id: `${raw.id}-${idx}`, text }));

    // JSON marks the second answer as correct; convert to 0-based
    const correctOriginalIndex = 1; // always second option per dataset
    const correctChoiceId = baseChoices[correctOriginalIndex].id;

    // Shuffle order for everyone, once, on the host
    const shuffledChoices = shuffleInPlace([...baseChoices]);

    await publishQuestion({
      gameId: effectiveGameId,
      questionId: `q-${raw.id}`,
      text: raw.question,
      choices: shuffledChoices,
      correctChoiceId,
      explanation: raw.explanation
    });
  };

  const publishSampleQuestion = async () => {
    const totalQuestions = (quizData as any).questions.length;
    await publishJsonQuestion(hostQuestionIndex);
    
    // Increment to next question, wrapping around at the end
    setHostQuestionIndex((prev) => (prev + 1) % totalQuestions);
  };

  const currentRtQuestionId = pubNubQuestion?.questionId;

  const selectAnswer = async (answerIndex: number) => {
    // Prevent double-submit for the same question
    if (selectedAnswer !== null && currentRtQuestionId === pubNubQuestion?.questionId) return;
    
    setSelectedAnswer(answerIndex);
    setShowResult(true);
    
    // Handle PubNub answer sending for real-time mode
    if (isRealTimeMode && pubNubQuestion) {
      try {
        // Map answerIndex to letter (0=A, 1=B, 2=C, 3=D)
        const answerLetter = ['A', 'B', 'C', 'D'][answerIndex] as 'A' | 'B' | 'C' | 'D';
        
        await sendAnswer({
          questionId: pubNubQuestion.questionId,
          answerId: answerLetter,
          uuid: playerUUID
        });
        
        console.log(`Sent answer ${answerLetter} for question ${pubNubQuestion.questionId}`);
      } catch (err) {
        console.error('Failed to send answer:', err);
      }
    }
    
  };


  const restartQuiz = () => {
    setGameState("start");
    setIsRealTimeMode(false);
    setSelectedAnswer(null);
    setShowResult(false);
  };


  const renderStartScreen = () => {
    // Derive accurate player count excluding hosts
    const playerCount = typeof playersOnline === 'number'
      ? playersOnline
      : roster.filter(m => m.state?.isHost !== true).length;
    
    return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="quiz-card max-w-md w-full animate-bounce-in text-center">
        <div className="mb-8">
          <Brain className="w-16 h-16 mx-auto mb-4 text-foreground" />
          <h1 className="quiz-title mb-2">QUIZ</h1>
          <p className="quiz-subtitle">Test your knowledge!</p>
        </div>
        
        {/* Connection Status */}
        <div className="mb-6 p-3 rounded-lg bg-muted">
          <div className="text-sm font-medium mb-1">
            PubNub Status: {(isConnected && answersConnected) ? (
              <span className="text-green-600">Connected</span>
            ) : (
              <span className="text-red-600">Disconnected</span>
            )}
          </div>
          <div className="text-xs text-foreground/60">Game ID: {effectiveGameId}</div>
          <div className="text-xs text-foreground/60">Player UUID: {playerUUID.slice(0, 8)}...</div>
          {isHost && (
            <div className="text-xs text-foreground/60">You are the host</div>
          )}
          {isHost && (
            <div className="text-xs text-foreground/60">
              Host online: {roster.some(m => m.state?.isHost) ? 'Yes' : 'No'} · Players online: {playersOnline ?? Math.max(occupancy - 1, 0)}
            </div>
          )}
          
          {/* Presence Information */}
          <div className="mt-2 pt-2 border-t border-border/50">
            {!isHost && (
              <div className="text-sm font-medium mb-1">
                Players online: <span className="inline-flex items-center px-2 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
                  {playerCount}
                </span>
              </div>
            )}
            {roster.length > 0 && (
              <div className="mt-2">
                {/* Avatar Grid */}
                <div className="flex flex-wrap gap-2 mb-2">
                  {roster.slice(0, 8).map((member) => {
                    const displayName = member.state?.name || member.uuid.slice(-6);
                    const initials = member.state?.name 
                      ? member.state.name.split('-').map((n: string) => n[0]).join('').slice(0, 2)
                      : member.uuid.slice(-2).toUpperCase();
                    
                    return (
                      <div 
                        key={member.uuid} 
                        className="group relative"
                        title={`${displayName} (${member.uuid})`}
                      >
                        {member.state?.avatar ? (
                          <img 
                            src={member.state.avatar} 
                            alt={displayName}
                            className="w-6 h-6 rounded-full border border-border/50"
                          />
                        ) : (
                          <div className="w-6 h-6 rounded-full bg-primary/20 text-primary text-xs font-bold flex items-center justify-center border border-border/50">
                            {initials}
                          </div>
                        )}
                        {member.state?.isHost && (
                          <div className="absolute -top-1 -right-1 text-xs">👑</div>
                        )}
                        
                        {/* Tooltip */}
                        <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 bg-popover text-popover-foreground text-xs rounded shadow-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">
                          {displayName}
                          <br />
                          <span className="text-muted-foreground">{member.uuid}</span>
                        </div>
                      </div>
                    );
                  })}
                  {roster.length > 8 && (
                    <div 
                      className="w-6 h-6 rounded-full bg-muted text-muted-foreground text-xs font-bold flex items-center justify-center border border-border/50"
                      title={`+${roster.length - 8} more players`}
                    >
                      +{roster.length - 8}
                    </div>
                  )}
                </div>
                
                {/* Fallback text list for accessibility */}
                <div className="text-xs text-foreground/50 leading-tight">
                  {roster.slice(0, 6).map((member, index) => (
                    <span key={member.uuid}>
                      {member.state?.name || member.uuid.slice(-6)}
                      {member.state?.isHost && " 👑"}
                      {index < Math.min(roster.length - 1, 5) && ", "}
                    </span>
                  ))}
                  {roster.length > 6 && (
                    <span className="text-foreground/30"> and {roster.length - 6} more</span>
                  )}
                </div>
              </div>
            )}
            {occupancy === 1 && (
              <div className="text-xs text-primary mt-1">
                You're the first here 🎉
              </div>
            )}
            {occupancy > 1 && (
              <div className="text-xs text-primary mt-1">
                Game is live!
              </div>
            )}
          </div>
          
          {(error || answersError) && (
            <div className="text-xs text-red-600 mt-1">{error || answersError}</div>
          )}
        </div>
        
        
        {/* Active Game Hub Controls */}
        {loading && (
          <div className="space-y-4 mb-8 text-center">
            <div className="text-lg font-semibold text-foreground/80">
              Loading...
            </div>
            <div className="text-sm text-foreground/60">
              Connecting to quiz hub...
            </div>
          </div>
        )}


        {!loading && !activeGameId && !isHost && (
          <div className="space-y-4 mb-8 text-center">
            <div className="text-lg font-semibold text-foreground/80">
              Waiting for host to start a game...
            </div>
            <div className="text-sm text-foreground/60">
              A host will launch a quiz shortly
            </div>
          </div>
        )}


        <div className="space-y-3">

          <Button 
            onClick={startRealTimeMode}
            className="quiz-button w-full"
            size="lg"
            disabled={!(isConnected && answersConnected)}
          >
            JOIN REAL-TIME QUIZ
            <div className="text-xs opacity-70 mt-1">
              Live questions from host
            </div>
          </Button>

          
          {/* Player leaderboard at bottom of main section */}
          {!isHost && leaderboard.length > 0 && (
            <LeaderboardPanel
              entries={leaderboard}
              selfUuid={playerUUID}
              compact
              className="mt-4"
            />
          )}
        </div>
        
        {/* Host leaderboard stays outside for larger display */}
        {isHost && leaderboard.length > 0 && (
          <LeaderboardPanel 
            entries={leaderboard} 
            title="🏆 Live Leaderboard (Host)" 
            maxItems={20} 
            className="mt-4" 
          />
        )}
      </div>
    </div>
    );
  };

  const renderQuizScreen = () => {
    // Derive accurate player count excluding hosts
    const playerCount = typeof playersOnline === 'number'
      ? playersOnline
      : roster.filter(m => m.state?.isHost !== true).length;
    
    // Only use PubNub questions now
    if (!isRealTimeMode || !pubNubQuestion) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4">
          <div className="quiz-card max-w-md w-full text-center">
            <div className="animate-pulse mb-4">
              <Brain className="w-12 h-12 mx-auto text-foreground/50" />
            </div>
            <h2 className="text-xl font-bold text-foreground mb-2">
              Waiting for question...
            </h2>
            <p className="text-foreground/60">
              The host will send a question shortly
            </p>
            {isHost && (
              <Button 
                onClick={publishSampleQuestion}
                className="mt-4"
                size="sm"
                variant="outline"
              >
                <Send className="w-4 h-4 mr-2" />
                Send Question {hostQuestionIndex + 1}
              </Button>
            )}
          </div>
        </div>
      );
    }

    const question = {
      id: pubNubQuestion.questionId,
      question: pubNubQuestion.text,
      options: pubNubQuestion.choices.map(c => c.text),
      // Find the index of the correct choice in the shuffled array
      correctAnswer: pubNubQuestion.choices.findIndex(c => c.id === pubNubQuestion.correctChoiceId),
      explanation: pubNubQuestion.explanation
    };
    
    const isCorrect = showResult && selectedAnswer !== null && selectedAnswer === question.correctAnswer;
    
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="quiz-card max-w-md w-full animate-slide-up">
          <div className="mb-6">
            
            {/* Show connection status */}
            <div className="text-xs text-center mb-4 text-foreground/60">
              {(isConnected && answersConnected) ? (
                <span className="text-green-600">🟢 Connected to {effectiveGameId}</span>
              ) : (
                <span className="text-red-600">🔴 Disconnected</span>
              )}
              {feedbackMessage && (
                <div className="text-green-600 mt-1 font-medium">{feedbackMessage}</div>
              )}
            </div>
          </div>

          {/* Player roster display for hosts in quiz mode */}
          {isHost && roster.length > 0 && (
            <div className="mb-4 p-2 rounded bg-muted/50">
              <div className="text-xs font-medium text-foreground/70 mb-2 text-center">
                Connected Players ({occupancy})
              </div>
              <div className="flex flex-wrap gap-1 justify-center">
                {roster.slice(0, 12).map((member) => {
                  const displayName = member.state?.name || member.uuid.slice(-6);
                  const initials = member.state?.name 
                    ? member.state.name.split('-').map((n: string) => n[0]).join('').slice(0, 2)
                    : member.uuid.slice(-2).toUpperCase();
                  
                  return (
                    <div 
                      key={member.uuid} 
                      className="group relative"
                      title={`${displayName} (${member.uuid})`}
                    >
                      {member.state?.avatar ? (
                        <img 
                          src={member.state.avatar} 
                          alt={displayName}
                          className="w-5 h-5 rounded-full border border-border/50"
                        />
                      ) : (
                        <div className="w-5 h-5 rounded-full bg-primary/20 text-primary text-xs font-bold flex items-center justify-center border border-border/50">
                          {initials}
                        </div>
                      )}
                      {member.state?.isHost && (
                        <div className="absolute -top-1 -right-1 text-xs">👑</div>
                      )}
                    </div>
                  );
                })}
                {roster.length > 12 && (
                  <div 
                    className="w-5 h-5 rounded-full bg-muted text-muted-foreground text-xs font-bold flex items-center justify-center border border-border/50"
                    title={`+${roster.length - 12} more players`}
                  >
                    +{roster.length - 12}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Question and answers - Players only */}
          {!isHost && (
            <>
              <h2 className="text-xl font-bold text-foreground mb-6 text-center">
                {question.question}
              </h2>

              <div className="space-y-3 mb-6">
                {question.options.map((option, index) => (
              <Button
                key={index}
                onClick={() => selectAnswer(index)}
                className={`quiz-button w-full justify-start transition-all duration-300 ${
                  selectedAnswer !== null
                    ? selectedAnswer === index
                      ? index === question.correctAnswer
                        ? "bg-info text-info-foreground"
                        : "bg-destructive text-destructive-foreground"
                      : index === question.correctAnswer
                        ? "bg-info text-info-foreground"
                        : "opacity-50"
                    : ""
                }`}
                disabled={showResult}
                variant="secondary"
              >
                {option}
              </Button>
            ))}
          </div>

          {showResult && (
            <div className="text-center animate-bounce-in">
              <div className={`text-2xl font-bold mb-4 ${isCorrect ? 'text-info' : 'text-destructive'}`}>
                {isCorrect ? 'Correct!' : 'Wrong!'}
              </div>

              <div className="text-sm text-foreground/70 mb-2">Wait for next question</div>
              {!isCorrect && question.explanation && (
                <div className="mt-2 p-3 text-left bg-muted rounded text-sm text-foreground/80">
                  {question.explanation}
                </div>
              )}
            </div>
          )}
            </>
          )}
          
          {/* Host controls for quiz progression - always visible for hosts */}
          {isHost && showResult && (
            <div className="text-center animate-bounce-in">
              <div className="space-y-3">
                <div className="text-sm text-foreground/70 mb-2 text-center">Host Controls</div>
                <div className="flex space-x-2">
                  <Button 
                    onClick={publishSampleQuestion}
                    className="flex-1"
                    size="sm"
                    variant="default"
                  >
                    <Send className="w-4 h-4 mr-2" />
                    Next Question
                  </Button>
                  <Button 
                    onClick={restartQuiz}
                    className="flex-1"
                    size="sm"
                    variant="outline"
                  >
                    <RotateCcw className="w-4 h-4 mr-2" />
                    End Quiz
                  </Button>
                </div>
              </div>
            </div>
          )}
          
          {/* Players online section for non-host */}
          {!isHost && (
            <div className="mt-4 text-center">
              <span className="inline-flex items-center px-2 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
                {playerCount} player{playerCount !== 1 ? 's' : ''} online
              </span>
            </div>
          )}
          
          {/* Debug counts above leaderboard */}
          {!isHost && (
            <div className="text-[11px] text-foreground/50 mt-2">
              Debug: Hosts {hostsOnline ?? 0} · Players {playerCount}
              {roster.length > 0 && (
                <span className="ml-1">(total {roster.length})</span>
              )}
            </div>
          )}
          
          {/* Leaderboard at bottom of main section */}
          {!isHost && leaderboard.length > 0 && (
            <LeaderboardPanel
              entries={leaderboard}
              selfUuid={playerUUID}
              compact
              className="mt-2"
              maxItems={5}
            />
          )}

          {/* Host preview panel inside the main card */}
          {isHost && (
            <div className="mt-4 p-3 rounded border border-primary/20 bg-primary/5">
              <div className="text-xs font-semibold text-primary mb-1">Current question (host)</div>
              {hostPreview ? (
                <>
                  <div className="text-sm font-medium">{hostPreview.text}</div>
                  {hostPreview.correctText && (
                    <div className="mt-1 text-xs">Answer: <span className="font-semibold">{hostPreview.correctText}</span></div>
                  )}
                  {hostPreview.explanation && (
                    <div className="mt-2 text-xs text-foreground/70">{hostPreview.explanation}</div>
                  )}
                </>
              ) : (
                <div className="text-xs text-foreground/50">No question yet</div>
              )}
            </div>
          )}

          {/* Host controls always visible during quiz */}
          {isHost && (
            <div className="mt-4 p-3 rounded border border-blue-700 bg-blue-900/20">
              <div className="text-xs font-semibold text-blue-400 mb-2">Quiz Controls</div>
              <div className="flex space-x-2">
                <Button 
                  onClick={publishSampleQuestion}
                  className="flex-1"
                  size="sm"
                  variant="default"
                >
                  <Send className="w-4 h-4 mr-2" />
                  Send Question {hostQuestionIndex + 1}
                </Button>
                <Button 
                  onClick={restartQuiz}
                  className="flex-1"
                  size="sm"
                  variant="outline"
                >
                  <RotateCcw className="w-4 h-4 mr-2" />
                  End Quiz
                </Button>
              </div>
            </div>
          )}

          {/* Host leaderboard inside the main card */}
          {isHost && (
            <LeaderboardPanel 
              entries={leaderboard} 
              title="🏆 Live Leaderboard (Host)" 
              maxItems={10} 
              className="mt-4" 
              compact
            />
          )}
        </div>
      </div>
    );
  };

  const renderFinishScreen = () => {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="quiz-card max-w-md w-full animate-celebration text-center">
          <div className="mb-8">
            <Trophy className="w-16 h-16 mx-auto mb-4 text-info" />
            
            <h1 className="quiz-title mb-2">Quiz Complete!</h1>
            <p className="quiz-subtitle">
              Thanks for playing!
            </p>
          </div>

          {/* Show final leaderboard */}
          {leaderboard.length > 0 && (
            <LeaderboardPanel
              entries={leaderboard}
              selfUuid={playerUUID}
              title="🏆 Final Leaderboard"
              maxItems={20}
              className="mb-8"
            />
          )}

          <Button 
            onClick={restartQuiz}
            className="quiz-button w-full"
            size="lg"
          >
            <RotateCcw className="w-5 h-5 mr-2" />
            BACK TO START
          </Button>
        </div>
      </div>
    );
  };

  switch (gameState) {
    case "start":
      return renderStartScreen();
    case "playing":
      return renderQuizScreen();
    case "finished":
      return renderFinishScreen();
    default:
      return null;
  }
};

export default QuizApp;
