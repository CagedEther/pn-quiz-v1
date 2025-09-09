import PubNub from 'pubnub';

/**
 * Creates and configures a PubNub instance with the provided UUID
 * @param uuid - Unique identifier for the user
 * @returns Configured PubNub instance
 */
export function makePubNub(uuid: string): PubNub {
  const publishKey = import.meta.env.VITE_PUB_KEY || 'pub-c-ae000dbe-232b-4d1a-934c-174f9c9f7439';
  const subscribeKey = import.meta.env.VITE_SUB_KEY || 'sub-c-b4bc397b-3a3b-46d6-8ed0-e28e9aa4f6f3';
  
  if (!import.meta.env.VITE_PUB_KEY || !import.meta.env.VITE_SUB_KEY) {
    console.warn('Using fallback PubNub keys. For production, set VITE_PUB_KEY and VITE_SUB_KEY in your .env file');
  }

  return new PubNub({
    publishKey,
    subscribeKey,
    userId: uuid,
    // Enable SSL for secure connections
    ssl: true,
    // Log connection events for debugging
    logVerbosity: false,
    // Heartbeat configuration for presence; 120 seconds (2 minutes)
    heartbeatInterval: 120,
  });
}

/**
 * Generate a random UUID for users
 */
export function generateUUID(): string {
  return 'xxxx-xxxx-4xxx-yxxx-xxxx'.replace(/[xy]/g, function (c) {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Quiz question message type for PubNub
 */
export interface QuizQuestion {
  type: 'question';
  gameId: string;
  questionId: string;
  text: string;
  choices: Array<{
    id: string;
    text: string;
  }>;
}

/**
 * PubNub message wrapper
 */
export interface PubNubMessage<T = any> {
  message: T;
  channel: string;
  timetoken: string;
  publisher: string;
}