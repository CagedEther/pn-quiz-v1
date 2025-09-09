# Welcome to your Lovable project

## Project info

**URL**: https://lovable.dev/projects/1b975cee-3400-430f-bd8f-b6b37ce3aba4

## How can I edit this code?

There are several ways of editing your application.

**Use Lovable**

Simply visit the [Lovable Project](https://lovable.dev/projects/1b975cee-3400-430f-bd8f-b6b37ce3aba4) and start prompting.

Changes made via Lovable will be committed automatically to this repo.

**Use your preferred IDE**

If you want to work locally using your own IDE, you can clone this repo and push changes. Pushed changes will also be reflected in Lovable.

The only requirement is having Node.js & npm installed - [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating)

Follow these steps:

```sh
# Step 1: Clone the repository using the project's Git URL.
git clone <YOUR_GIT_URL>

# Step 2: Navigate to the project directory.
cd <YOUR_PROJECT_NAME>

# Step 3: Install the necessary dependencies.
npm i

# Step 4: Start the development server with auto-reloading and an instant preview.
npm run dev
```

**Edit a file directly in GitHub**

- Navigate to the desired file(s).
- Click the "Edit" button (pencil icon) at the top right of the file view.
- Make your changes and commit the changes.

**Use GitHub Codespaces**

- Navigate to the main page of your repository.
- Click on the "Code" button (green button) near the top right.
- Select the "Codespaces" tab.
- Click on "New codespace" to launch a new Codespace environment.
- Edit files directly within the Codespace and commit and push your changes once you're done.

## What technologies are used for this project?

This project is built with:

- Vite
- TypeScript
- React
- shadcn-ui
- Tailwind CSS

## How can I deploy this project?

Simply open [Lovable](https://lovable.dev/projects/1b975cee-3400-430f-bd8f-b6b37ce3aba4) and click on Share -> Publish.

## Can I connect a custom domain to my Lovable project?

Yes, you can!

To connect a domain, navigate to Project > Settings > Domains and click Connect Domain.

Read more here: [Setting up a custom domain](https://docs.lovable.dev/tips-tricks/custom-domain#step-by-step-guide)

## Client-Referee Mode (No Functions)

### Channel conventions

- Questions: `quiz.question.<gameId>`
- Answers: `quiz.answers.<gameId>`
- Events: `quiz.events.<gameId>`
- Meta: `quiz.meta.<gameId>` (Objects)

### How authority works (no PubNub Functions)

- Exactly one **host tab** runs the referee logic:
    - Subscribes to `quiz.answers.<gameId>`
    - Picks **first correct** using message `timetoken`
    - Publishes `first_correct` and `leaderboard` to `quiz.events.<gameId>`
- All **player tabs**:
    - Publish to `quiz.answers.<gameId>`
    - Subscribe to `quiz.events.<gameId>` and render results
- In dev, correctness uses `DEV_ANSWERS` in the host. Replace with your own mechanism as needed.

### Limitations in client-referee mode

- If the host tab closes, adjudication stops (players can still send answers, but no new awards will be published).
- Scores and locks are **in-memory** per host session (not persisted). For persistence, use PubNub Objects or your own backend.
- Race conditions are minimized by using PubNub `timetoken`, but only if a single host is acting as the referee.

### Recommended hardening (later)

- Promote to PubNub Functions or a backend service for server-side authority.
- Add PAM to restrict:
    - Players: write to `quiz.answers.<gameId>` only.
    - Host: write to `quiz.events.<gameId>` and read from `quiz.answers.<gameId>`.
- Store scoreboard and round state in PubNub Objects (App Context) so late joiners fetch the current state.

### Test checklist

- [ ]  Open **two tabs** with the same `gameId` — mark one as `isHost`.
- [ ]  Publish a question (Step 1).
- [ ]  Click the **correct** answer in Tab A, then in Tab B:
    
    - Only ONE `first_correct` event appears.
    
    - Leaderboard increments the winner's score by +10.
    
- [ ]  Click a **wrong** answer:
    
    - No `first_correct` is emitted.
    
- [ ]  Close the host tab:
    
    - Players can still send answers, but no adjudication occurs (expected).
    
- [ ]  Reopen a host tab:
    
    - Adjudication resumes for new questions.

## Late Join State

### Data Sources
- **Objects** (`quiz.meta.<gameId>`) → leaderboard, currentQuestionId, status
- **History** → last question (from `quiz.question.<gameId>`) and last `leaderboard` event (from `quiz.events.<gameId>`)

### Join Order
1. **Objects** → Current persistent state (leaderboard, current question ID, game status)  
2. **History** → Last question content and fallback leaderboard if Objects unavailable
3. **Live subscribe** → Real-time events going forward

### Client-Referee Caveats
- If host tab closes, adjudication pauses (players can still send answers, but no new awards published)
- State persists only as last written Objects + History 
- New host tabs can resume adjudication by rehydrating from Objects/History

## Active Game Hub (with quiz.question.<gameId>)

### How it works
- Host clicks **Launch New Quiz** → generates a `gameId`, initializes `quiz.meta.<gameId>`, sets `quiz.meta.hub.currentGameId`, broadcasts `{ type: 'active_changed', gameId }` to `quiz.lobby`.
- Players:
  - On load, read `quiz.meta.hub` for `currentGameId`.
  - Also listen to `quiz.lobby` for `active_changed` to switch live.
  - Subscribe to `quiz.question.<gameId>`, publish to `quiz.answers.<gameId>`, listen to `quiz.events.<gameId>`.

### Channel Architecture
- **Questions**: `quiz.question.<gameId>` (hosts publish questions here)
- **Answers**: `quiz.answers.<gameId>` (players publish answers here)  
- **Events**: `quiz.events.<gameId>` (referee publishes first_correct, leaderboard)
- **Per-game meta**: `quiz.meta.<gameId>` (persistent game state via Objects)
- **Global hub meta**: `quiz.meta.hub` (tracks current active game)
- **Lobby broadcast**: `quiz.lobby` (notifies all players of game changes)

### Active Game Lifecycle
1. **Host launches** → Creates game ID, initializes Objects, broadcasts to lobby
2. **Players auto-join** → Receive lobby broadcast, switch to new game automatically
3. **Game progresses** → Questions, answers, scoring work as normal
4. **Late joiners** → Fetch current state from Objects + History
5. **Host can launch new games** → Process repeats, all players switch automatically

### Checklist
- [ ]  Host launches → players immediately join the new `gameId`.
- [ ]  Questions publish on `quiz.question.<gameId>` and render live.
- [ ]  Answers/events use `quiz.answers.<gameId>` / `quiz.events.<gameId>`.
- [ ]  Late joiners fetch current question (history on `quiz.question.<gameId>`) and leaderboard (Objects).
- [ ]  Players automatically switch when host launches new game.
