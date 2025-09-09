import React from 'react';

type Entry = { uuid: string; score: number };

interface LeaderboardPanelProps {
  title?: string;
  entries: Entry[];
  selfUuid?: string;
  maxItems?: number;
  compact?: boolean;
  className?: string;
}

export default function LeaderboardPanel({
  title = '🏆 Leaderboard',
  entries,
  selfUuid,
  maxItems = 10,
  compact = false,
  className = ''
}: LeaderboardPanelProps) {
  const shown = entries.slice(0, maxItems);

  return (
    <div className={`rounded border border-primary/20 ${compact ? 'p-2' : 'p-3'} bg-primary/5 ${className}`}>
      <div className={`${compact ? 'text-xs' : 'text-sm'} font-semibold text-primary mb-1`}>{title}</div>
      {shown.length === 0 ? (
        <div className={`${compact ? 'text-xs' : 'text-sm'} text-foreground/60`}>No scores yet</div>
      ) : (
        <ol className="space-y-1">
          {shown.map((entry, index) => {
            const isSelf = selfUuid && entry.uuid === selfUuid;
            return (
              <li
                key={`${entry.uuid}-${index}`}
                className={`${compact ? 'text-xs' : 'text-sm'} ${isSelf ? 'font-bold text-primary' : 'text-foreground/70'}`}
              >
                {index + 1}. {isSelf ? 'You' : entry.uuid} — {entry.score}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
