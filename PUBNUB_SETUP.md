# PubNub Setup Guide

This quiz app now includes real-time multiplayer features powered by PubNub! Here's how to set it up:

## 🚀 Quick Start

The app will work immediately using demo keys, but for production use, you'll want your own PubNub keys.

## 🔑 Getting Your PubNub Keys

1. **Sign up for PubNub**: Go to [https://admin.pubnub.com/](https://admin.pubnub.com/)
2. **Create a new app**: Click "Create New App"
3. **Create a keyset**: Click "Create New Keyset"
4. **Copy your keys**: You'll need:
   - **Publish Key**
   - **Subscribe Key**

## ⚙️ Configuration

Create a `.env` file in the project root:

```env
# PubNub Configuration
VITE_PUBNUB_PUBLISH_KEY=your_publish_key_here
VITE_PUBNUB_SUBSCRIBE_KEY=your_subscribe_key_here
```

## 🎮 Features Included

### Real-time Multiplayer
- **Live Player List**: See who's online in real-time
- **Answer Submission Tracking**: See when others submit answers
- **Score Updates**: Real-time leaderboard updates
- **Presence Detection**: Know when players join/leave

### Chat System
- **Real-time Chat**: Talk to other players during the game
- **Message History**: See previous chat messages
- **User Identification**: Each player has a unique ID

### Game Channels
The app uses several PubNub channels:
- `quiz-lobby`: Player joining/leaving notifications
- `quiz-game-room`: Game state and answer submissions
- `quiz-leaderboard`: Score updates and rankings
- `quiz-chat`: Chat messages between players

## 🛠️ Technical Implementation

### Key Files
- `src/lib/pubnub.ts`: PubNub configuration and helper functions
- `src/hooks/usePubNub.ts`: React hook for PubNub integration
- `src/components/MultiplayerQuiz.tsx`: Multiplayer quiz component

### Message Types
The app uses structured messages for different events:
- `player_joined`: When someone joins the game
- `player_left`: When someone leaves
- `answer_submitted`: Real-time answer tracking
- `score_update`: Leaderboard updates
- `chat_message`: Chat functionality

## 🔧 Advanced Configuration

### Security (Optional)
Enable message encryption by adding to your `.env`:
```env
VITE_PUBNUB_CIPHER_KEY=your_secret_cipher_key
```

Then uncomment the cryptoModule section in `src/lib/pubnub.ts`.

### Custom User IDs
By default, users get random IDs. You can customize this in the PubNub configuration.

## 🎯 Next Steps

The multiplayer system is ready to extend with features like:
- **Persistent Leaderboards**: Store high scores
- **Tournament Mode**: Bracket-style competitions
- **Question Voting**: Let players suggest questions
- **Voice Chat**: Add real-time voice communication
- **Game Rooms**: Private rooms for friends

## 🐛 Troubleshooting

**Connection Issues?**
- Check your internet connection
- Verify your PubNub keys are correct
- Look at browser console for errors

**Not seeing other players?**
- Make sure multiple browser tabs/windows are open
- Check that PubNub keys are configured properly
- Try refreshing the page

**Demo Keys Not Working?**
- Demo keys have limitations but should work for testing
- Get your own keys for better reliability

## 📚 Learn More

- [PubNub Documentation](https://www.pubnub.com/docs/)
- [PubNub JavaScript SDK](https://www.pubnub.com/docs/sdks/javascript/)
- [Real-time Gaming Guide](https://www.pubnub.com/solutions/gaming/)
