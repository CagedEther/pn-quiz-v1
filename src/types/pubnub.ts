// Shared PubNub types for the quiz application

/**
 * Base PubNub message wrapper
 */
export interface PubNubMessage<T = any> {
  message: T;
  channel: string;
  timetoken: string;
  publisher: string;
}

/**
 * Question message published to quiz.{gameId}.question
 */
export interface QuestionMessage {
  type: 'question';
  gameId: string;
  questionId: string;
  text: string;
  choices: Array<{
    id: string;
    text: string;
  }>;
  // ID of the correct choice within the choices array (before shuffling IDs stay stable)
  correctChoiceId: string;
  explanation?: string;
}

/**
 * Answer message published to quiz.{gameId}.answers
 */
export interface AnswerMessage {
  type: 'answer';
  gameId: string;
  questionId: string;
  answerId: 'A' | 'B' | 'C' | 'D';
  uuid: string;
  timetoken?: string; // Added for timestamp-based ordering
}

/**
 * Event messages published to quiz.{gameId}.events
 */
export interface AnswerReceivedEvent {
  type: 'answer_received';
  gameId: string;
  questionId: string;
  uuid: string;
}

export interface DevCorrectEvent {
  type: 'dev_correct';
  gameId: string;
  questionId: string;
  uuid: string;
}

export interface FirstCorrectEvent {
  type: 'first_correct';
  gameId: string;
  questionId: string;
  winnerUuid: string;
  award: number;
  timetoken?: string;
}

export interface LeaderboardEvent {
  type: 'leaderboard';
  gameId: string;
  entries: Array<{ uuid: string; score: number }>;
}

/**
 * Union type for all event messages
 */
export type EventMessage = FirstCorrectEvent | LeaderboardEvent | { type: string; [k: string]: any };

/**
 * Union type for all message types
 */
export type AllPubNubMessages = QuestionMessage | AnswerMessage | EventMessage;

/**
 * Channel builders for consistent channel naming
 */
export const ch = {
  question: (g: string) => `quiz.question.${g}`,
  answers: (g: string) => `quiz.answers.${g}`,
  events: (g: string) => `quiz.events.${g}`,
  meta: (g: string) => `quiz.meta.${g}`,
  hub: () => `quiz.meta.hub`,
  lobby: () => `quiz.lobby`,
};

/**
 * Parameters for sending an answer
 */
export interface SendAnswerParams {
  questionId: string;
  answerId: 'A' | 'B' | 'C' | 'D';
  uuid: string;
}

/**
 * State returned by usePubNubAnswers
 */
export interface PubNubAnswersState {
  lastEvent?: { 
    type: 'first_correct' | 'leaderboard'; 
    [key: string]: any; 
  };
  leaderboard: Array<{ uuid: string; score: number }>;
}

/**
 * Leaderboard entry type
 */
export type LBEntry = { uuid: string; score: number };

/**
 * Game metadata stored in PubNub Objects
 */
export type GameMeta = {
  status?: 'waiting' | 'in_progress' | 'finished';
  round?: number;
  currentQuestionId?: string;
  leaderboard?: LBEntry[];
  updatedAt?: number;
};

/**
 * Hub metadata for tracking the active game
 */
export type HubMeta = {
  currentGameId?: string;
  hostUuid?: string;
  updatedAt?: number;
  recent?: Array<{ id: string; startedAt: number; hostUuid?: string }>;
};
