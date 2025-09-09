import type { PubNub } from 'pubnub';

/**
 * Fetches the last message from a channel
 */
export async function fetchLastMessage(
  pubnub: PubNub,
  channel: string
): Promise<{ message: any; timetoken: string } | null> {
  try {
    const response = await pubnub.fetchMessages({
      channels: [channel],
      count: 1
    });

    const channelMessages = response.channels[channel];
    if (channelMessages && channelMessages.length > 0) {
      const lastMessage = channelMessages[0];
      return {
        message: lastMessage.message,
        timetoken: lastMessage.timetoken
      };
    }

    return null;
  } catch (error) {
    console.warn(`Failed to fetch last message from ${channel}:`, error);
    return null;
  }
}

/**
 * Fetches the last message of a specific type from a channel
 */
export async function fetchLastEventOfType(
  pubnub: PubNub,
  channel: string,
  type: string,
  limit = 20
): Promise<{ message: any; timetoken: string } | null> {
  try {
    const response = await pubnub.fetchMessages({
      channels: [channel],
      count: limit
    });

    const channelMessages = response.channels[channel];
    if (channelMessages && channelMessages.length > 0) {
      // Scan newest → oldest for message.type === type
      for (const message of channelMessages) {
        if (message.message?.type === type) {
          return {
            message: message.message,
            timetoken: message.timetoken
          };
        }
      }
    }

    return null;
  } catch (error) {
    console.warn(`Failed to fetch last event of type ${type} from ${channel}:`, error);
    return null;
  }
}
