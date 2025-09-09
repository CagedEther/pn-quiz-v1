const kv = require('kvstore');
const pubnub = require('pubnub');

// Award points for first correct answer
const AWARD_POINTS = 10;

// DEV ONLY: Fallback answer key when KV is not populated
// TODO: Remove this in production - answers should come from KV store
// Format: { questionId: correctAnswerId }
const DEV_ANSWERS = {
    // Example mappings for development/testing:
    // 'q1': 'answer1',
    // 'question_about_js': 'javascript_is_awesome',
    // Add your question/answer mappings here for development
};

export default (request) => {
    const message = request.message;
    const channel = request.channels[0];
    
    // Input validation - ensure we have a proper answer message
    if (!message || message.type !== 'answer') {
        return request.ok();
    }
    
    const { gameId, questionId, answerId, uuid } = message;
    
    // Validate required fields
    if (!gameId || !questionId || !answerId || !uuid) {
        return request.ok();
    }
    
    // Validate channel format: quiz.answers.{gameId}
    const channelParts = channel.split('.');
    if (channelParts.length !== 3 || channelParts[0] !== 'quiz' || channelParts[1] !== 'answers') {
        return request.ok();
    }
    
    const extractedGameId = channelParts[2];
    if (extractedGameId !== gameId) {
        // GameId in message doesn't match channel
        return request.ok();
    }
    
    // Define KV keys and channels
    const lockKey = `lock:${gameId}:${questionId}`;
    const answersKey = `answer:${questionId}`;
    const scoreboardKey = `scores:${gameId}`;
    const eventsChannel = `quiz.events.${gameId}`;
    
    // Publish answer_received event (optional - maintains existing UX)
    pubnub.publish({
        channel: eventsChannel,
        message: {
            type: 'answer_received',
            gameId,
            questionId,
            uuid,
            answerId,
            timestamp: Date.now()
        }
    });
    
    // Main processing logic with proper error handling
    return Promise.resolve()
        .then(() => {
            // Try to acquire lock for this game+question combination
            return kv.get(lockKey);
        })
        .then((lockData) => {
            if (lockData) {
                // Lock exists - someone already processed this question for first correct answer
                return null; // Signal to skip further processing
            }
            
            // Set lock with TTL (300 seconds = 5 minutes)
            // Lock contains who got the first correct answer
            return kv.set(lockKey, { 
                uuid, 
                timestamp: Date.now(),
                answerId 
            }, 300);
        })
        .then((lockResult) => {
            if (lockResult === null) {
                // Lock was already held, exit early
                return request.ok();
            }
            
            // Get correct answer from KV store
            return kv.get(answersKey);
        })
        .then((correctAnswerData) => {
            let correctAnswer;
            
            if (correctAnswerData && correctAnswerData.answerId) {
                // Production: Answer key from KV store
                correctAnswer = correctAnswerData.answerId;
            } else {
                // Development: Fallback to in-file answer key
                correctAnswer = DEV_ANSWERS[questionId];
            }
            
            if (!correctAnswer) {
                // No answer key found - cannot determine correctness
                // Remove the lock since we can't process this question
                return kv.remove(lockKey).then(() => request.ok());
            }
            
            if (answerId !== correctAnswer) {
                // Wrong answer - remove lock and don't award points
                return kv.remove(lockKey).then(() => request.ok());
            }
            
            // Correct answer! This player gets the points
            // Get current scoreboard
            return kv.get(scoreboardKey);
        })
        .then((scoreboardData) => {
            const scoreboard = scoreboardData || {};
            
            // Award points to this player (first correct answer)
            scoreboard[uuid] = (scoreboard[uuid] || 0) + AWARD_POINTS;
            
            // Save updated scoreboard
            return kv.set(scoreboardKey, scoreboard).then(() => scoreboard);
        })
        .then((scoreboard) => {
            // Publish first_correct event
            pubnub.publish({
                channel: eventsChannel,
                message: {
                    type: 'first_correct',
                    gameId,
                    questionId,
                    uuid,
                    answerId,
                    points: AWARD_POINTS,
                    timestamp: Date.now()
                }
            });
            
            // Create sorted leaderboard (highest scores first)
            const leaderboard = Object.entries(scoreboard)
                .map(([playerId, score]) => ({ 
                    uuid: playerId, 
                    score 
                }))
                .sort((a, b) => b.score - a.score);
            
            // Publish leaderboard event
            pubnub.publish({
                channel: eventsChannel,
                message: {
                    type: 'leaderboard',
                    gameId,
                    leaderboard,
                    timestamp: Date.now()
                }
            });
            
            return request.ok();
        })
        .catch((error) => {
            // Log error for debugging but don't throw - PubNub Functions should be resilient
            console.log('Error in firstCorrect function:', error);
            console.log('Context:', { gameId, questionId, uuid, answerId, channel });
            
            // Clean up lock on error to avoid permanent locks
            return kv.remove(lockKey)
                .then(() => request.ok())
                .catch(() => request.ok()); // Even cleanup can fail, still return ok
        });
};

/* 
 * USAGE INSTRUCTIONS:
 * 
 * 1. In PubNub Admin Console, create a new "On Message" Function
 * 2. Set the channel pattern to: quiz.answers.*  
 * 3. Paste this entire file content into the function editor
 * 4. Configure your answer keys either:
 *    - Production: Store in KV as key "answer:{questionId}" with value { answerId: "correct_answer_id" }
 *    - Development: Update the DEV_ANSWERS object above
 * 5. Save and deploy the function
 * 
 * EXPECTED MESSAGE FORMAT:
 * {
 *   "type": "answer",
 *   "gameId": "game123", 
 *   "questionId": "q1",
 *   "answerId": "answer_a",
 *   "uuid": "player-uuid-123"
 * }
 * 
 * EVENTS PUBLISHED TO quiz.events.{gameId}:
 * - answer_received: Every time an answer is submitted
 * - first_correct: When first correct answer is awarded points  
 * - leaderboard: Updated leaderboard after points are awarded
 * 
 * KV STORE USAGE:
 * - answer:{questionId} -> { answerId: "correct_answer" }
 * - scores:{gameId} -> { [uuid]: totalScore, ... }
 * - lock:{gameId}:{questionId} -> { uuid, timestamp, answerId } (temp, 5min TTL)
 */
