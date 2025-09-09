# PubNub Real-Time Quiz Application

A multiplayer quiz application built with React, TypeScript, and PubNub for real-time messaging and presence detection. This application supports host and participant roles with live leaderboards, question management, and answer collection.

## 🎯 Key Features

- **Real-time multiplayer quiz gameplay**
- **Host and participant role management**
- **Live leaderboard with scoring system**
- **Question timer and answer collection**
- **Presence tracking** (see who's online)
- **Auto-switching to new games** when host launches
- **Late-join support** with state recovery
- **Modern UI** with dark/light theme support

## ⚠️ Important Limitations

- **Single Quiz Instance**: This application is designed to run **one quiz at a time globally**. The active game state is managed through a global hub, and all players automatically join the currently active game.
- **Client-Side Authority**: The host tab acts as the referee. If the host tab closes, score adjudication stops (though players can still submit answers).
- **In-Memory State**: Scores are stored in-memory per host session. For persistence, consider using PubNub Objects or a backend service.

## 🚀 Quick Start

### Prerequisites

- Node.js (v16 or higher)
- npm or yarn package manager

### Installation

```bash
# Clone the repository
git clone https://github.com/CagedEther/pn-quiz-v1.git
cd pn-quiz-v1

# Install dependencies
npm install

# Start development server
npm run dev
```

### PubNub Configuration

The application uses environment variables for PubNub keys:

1. Create a `.env` file in the project root:

```env
VITE_PUB_KEY=your_pubnub_publish_key_here
VITE_SUB_KEY=your_pubnub_subscribe_key_here
```

2. **Fallback Keys**: If no environment variables are provided, the app uses demo keys defined in `src/lib/pubnub.ts`:
   - Publish Key: `pub-c-ae000dbe-232b-4d1a-934c-174f9c9f7439`
   - Subscribe Key: `sub-c-b4bc397b-3a3b-46d6-8ed0-e28e9aa4f6f3`

3. **Getting PubNub Keys**: 
   - Sign up at [PubNub Admin Portal](https://admin.pubnub.com/)
   - Create a new app and keyset
   - Copy your Publish and Subscribe keys

For detailed PubNub setup instructions, see [PUBNUB_SETUP.md](./PUBNUB_SETUP.md).

## 🏗️ Architecture

### Channel Structure

The application uses a structured channel naming convention:

- **Questions**: `quiz.question.<gameId>` - Host publishes questions
- **Answers**: `quiz.answers.<gameId>` - Players submit answers  
- **Events**: `quiz.events.<gameId>` - Referee publishes results (first_correct, leaderboard)
- **Per-game meta**: `quiz.meta.<gameId>` - Persistent game state via PubNub Objects
- **Global hub meta**: `quiz.meta.hub` - Tracks current active game
- **Lobby broadcast**: `quiz.lobby` - Notifies all players of game changes

### Authority Model (Client-Referee)

- **Host Tab**: Acts as the referee, processes answers, determines winners using message timetokens, publishes leaderboard updates
- **Player Tabs**: Submit answers and listen for results
- **Single Source of Truth**: Only one host should be active per game to avoid conflicts

### Game Flow

1. **Host launches game** → Generates gameId, initializes Objects, broadcasts to lobby
2. **Players auto-join** → Receive lobby broadcast, switch to new game automatically  
3. **Questions published** → Host sends questions, players submit answers
4. **Real-time scoring** → Host processes answers, updates leaderboard
5. **Late joiners supported** → Fetch current state from Objects + History

## 📁 Project Structure

```
src/
├── components/
│   ├── QuizApp.tsx           # Main quiz interface
│   ├── LeaderboardPanel.tsx  # Real-time leaderboard
│   └── ui/                   # shadcn/ui components
├── hooks/
│   ├── usePubNub.ts          # PubNub client management
│   ├── usePresence.ts        # Presence tracking
│   ├── usePubNubAnswers.ts   # Answer collection
│   ├── usePubNubQuestion.ts  # Question management
│   └── useActiveGame.ts      # Active game state
├── lib/
│   ├── pubnub.ts             # PubNub configuration
│   ├── objects.ts            # PubNub Objects API helpers
│   ├── history.ts            # Message history utilities
│   └── hub.ts                # Game hub management
├── pages/
│   ├── Index.tsx             # Player view
│   └── Host.tsx              # Host view
└── types/
    └── pubnub.ts             # TypeScript definitions
```

## 🛠️ Technology Stack

- **Frontend**: React 18, TypeScript
- **Styling**: Tailwind CSS, shadcn/ui components
- **Real-time**: PubNub JavaScript SDK v9.9.0
- **Build Tool**: Vite
- **Router**: React Router DOM v6
- **Forms**: React Hook Form with Zod validation
- **State Management**: React Query for server state

## 🧪 Testing

### Manual Testing Checklist

- [ ] Open two tabs with the same gameId — mark one as host
- [ ] Publish a question from host
- [ ] Submit correct answer in Tab A, then Tab B:
  - Only ONE `first_correct` event appears
  - Leaderboard increments winner's score by +10
- [ ] Submit wrong answer: No `first_correct` emitted
- [ ] Close host tab: Players can still send answers, but no adjudication
- [ ] Reopen host tab: Adjudication resumes for new questions
- [ ] Test late join: Open new player tab mid-game, verify state recovery

### Active Game Hub Testing

- [ ] Host launches → players immediately join the new gameId
- [ ] Questions publish and render live
- [ ] Late joiners fetch current question and leaderboard
- [ ] Players automatically switch when host launches new game

## 🚀 Deployment

### Build for Production

```bash
npm run build
```

### Deploy to Vercel

The project includes a `vercel.json` configuration file. Simply connect your repository to Vercel and deploy.

### Environment Variables for Production

Make sure to set your environment variables in your deployment platform:
- `VITE_PUB_KEY`: Your PubNub Publish Key
- `VITE_SUB_KEY`: Your PubNub Subscribe Key

## 🔒 Security Considerations

### Current Implementation
- Demo keys are embedded in code (for development only)
- No PAM (PubNub Access Manager) restrictions
- Client-side authority model

### Recommended for Production
- **PubNub Functions**: Move referee logic to server-side
- **PAM Setup**: Restrict channel permissions:
  - Players: write to `quiz.answers.<gameId>` only
  - Host: write to `quiz.events.<gameId>` and read from `quiz.answers.<gameId>`
- **Environment Variables**: Never commit production keys to version control
- **Message Encryption**: Enable cipher key for sensitive data

## 🤝 Contributing

This project was originally scaffolded with [Lovable](https://lovable.dev/projects/1b975cee-3400-430f-bd8f-b6b37ce3aba4) but is now maintained independently.

### Development Guidelines

1. Follow TypeScript best practices
2. Use the existing hook patterns for PubNub integration
3. Test with multiple browser tabs/windows
4. Ensure proper cleanup of PubNub subscriptions
5. Follow the established channel naming conventions

### Key Files to Understand

- `src/lib/pubnub.ts`: PubNub client configuration
- `src/hooks/usePresence.ts`: Presence management (complex but crucial)
- `src/hooks/usePubNubAnswers.ts`: Answer collection and scoring logic
- `src/lib/objects.ts`: PubNub Objects integration for persistence

## 📄 License

This project is open source and available under the [MIT License](LICENSE).

## 🆘 Support

For PubNub-specific questions, refer to:
- [PubNub Documentation](https://www.pubnub.com/docs/)
- [PubNub JavaScript SDK](https://www.pubnub.com/docs/sdks/javascript/)

For project-specific issues, please open an issue in this repository.