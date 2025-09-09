import QuizApp from "@/components/QuizApp";

const Index = () => {
  // Read URL parameters to determine host status and game ID
  const urlParams = new URLSearchParams(window.location.search);
  const isHost = urlParams.get('isHost') === 'true' || urlParams.get('host') === 'true';
  const gameId = urlParams.get('gameId') || urlParams.get('game') || 'demo-game';

  return <QuizApp gameId={gameId} isHost={isHost} />;
};

export default Index;
