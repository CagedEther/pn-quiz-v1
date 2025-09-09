import { useParams } from "react-router-dom";
import QuizApp from "@/components/QuizApp";

const Host = () => {
  // Read URL parameters for game ID
  const { gameId: urlGameId } = useParams<{ gameId?: string }>();
  const urlParams = new URLSearchParams(window.location.search);
  const queryGameId = urlParams.get('game');
  
  // Priority: URL param -> query param -> default
  const gameId = urlGameId || queryGameId || 'demo-game';

  // Host is always true for this route
  return <QuizApp gameId={gameId} isHost={true} />;
};

export default Host;

