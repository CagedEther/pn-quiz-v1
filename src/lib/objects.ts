import type PubNub from 'pubnub';
import { ch } from '@/types/pubnub';
import type { GameMeta } from '@/types/pubnub';

/**
 * Returns the metadata channel name for a game
 */
export function metaChannel(gameId: string): string {
  return ch.meta(gameId);
}

/**
 * Gets game metadata from PubNub Objects (Channel Metadata)
 */
export async function getGameMeta(
  pubnub: PubNub, 
  gameId: string
): Promise<GameMeta | undefined> {
  try {
    const response = await pubnub.objects.getChannelMetadata({
      channel: ch.meta(gameId),
      include: {
        customFields: true
      }
    });
    
    return response?.data?.custom as GameMeta | undefined;
  } catch (error) {
    // Channel metadata doesn't exist or other error (404 = empty)
    console.warn('Failed to get game metadata:', error);
    return undefined;
  }
}

/**
 * Sets/updates game metadata in PubNub Objects (Channel Metadata)
 */
export async function setGameMeta(
  pubnub: PubNub,
  gameId: string,
  partial: Partial<GameMeta>
): Promise<void> {
  try {
    // Read current metadata first
    const current = await getGameMeta(pubnub, gameId);
    
    // Shallow merge with existing data
    const merged: GameMeta = {
      ...current,
      ...partial,
      updatedAt: Date.now()
    };
    
    await pubnub.objects.setChannelMetadata({
      channel: ch.meta(gameId),
      data: {
        name: gameId,
        custom: merged
      },
      include: {
        customFields: true
      }
    });
  } catch (error) {
    console.warn('Failed to set game metadata:', error);
    // Don't throw - just log the error
  }
}
