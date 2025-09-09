import type PubNub from 'pubnub';
import { ch } from '@/types/pubnub';
import type { HubMeta } from '@/types/pubnub';

/**
 * Get hub metadata from PubNub Objects
 */
export async function getHubMeta(pubnub: PubNub): Promise<HubMeta | undefined> {
  try {
    const res = await pubnub.objects.getChannelMetadata({ 
      channel: ch.hub(),
      include: {
        customFields: true
      }
    });
    return (res?.data?.custom as HubMeta) || undefined;
  } catch (e) {
    console.warn('getHubMeta error:', e);
    return undefined;
  }
}

/**
 * Set hub metadata in PubNub Objects
 */
export async function setHubMeta(pubnub: PubNub, partial: Partial<HubMeta>): Promise<void> {
  try {
    const existing = await getHubMeta(pubnub);
    const merged: HubMeta = { 
      ...(existing || {}), 
      ...partial, 
      updatedAt: Date.now() 
    };
    
    await pubnub.objects.setChannelMetadata({
      channel: ch.hub(),
      data: { 
        name: 'hub', 
        custom: merged 
      }
    });
  } catch (e) {
    console.warn('setHubMeta error:', e);
    throw e; // Re-throw to allow calling code to handle
  }
}

