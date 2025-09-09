#!/usr/bin/env node

/**
 * PubNub Connection Test Script
 * 
 * This script tests both publish and subscribe functionality
 * Replace the keys below with your actual PubNub keys
 */

import PubNub from 'pubnub';

// 🔑 REPLACE THESE WITH YOUR ACTUAL PUBNUB KEYS
// For quick testing, you can use these demo keys:
// const PUBLISH_KEY = 'demo-36637f3e-66fd-44ed-aed5-01f93fda24b5';
// const SUBSCRIBE_KEY = 'demo-36637f3e-66fd-44ed-aed5-01f93fda24b5';

const PUBLISH_KEY = 'pub-c-ae000dbe-232b-4d1a-934c-174f9c9f7439';
const SUBSCRIBE_KEY = 'sub-c-b4bc397b-3a3b-46d6-8ed0-e28e9aa4f6f3';


// Test configuration
const TEST_CHANNEL = 'pubnub-test-channel';
const USER_ID = 'test-user-' + Math.random().toString(36).substr(2, 9);

console.log('🚀 Starting PubNub Connection Test...');
console.log('📋 Configuration:');
console.log(`   Channel: ${TEST_CHANNEL}`);
console.log(`   User ID: ${USER_ID}`);
console.log(`   Publish Key: ${PUBLISH_KEY.substr(0, 10)}...`);
console.log(`   Subscribe Key: ${SUBSCRIBE_KEY.substr(0, 10)}...`);
console.log('');

// Initialize PubNub
const pubnub = new PubNub({
  publishKey: PUBLISH_KEY,
  subscribeKey: SUBSCRIBE_KEY,
  userId: USER_ID,
  ssl: true,
  logVerbosity: false
});

let messageReceived = false;
let connectionEstablished = false;

// Set up listeners
pubnub.addListener({
  status: function(statusEvent) {
    console.log('📡 Status Event:', statusEvent.category);
    
    if (statusEvent.category === 'PNConnectedCategory') {
      console.log('✅ Successfully connected to PubNub!');
      connectionEstablished = true;
      
      // Wait a moment, then send a test message
      setTimeout(() => {
        sendTestMessage();
      }, 1000);
    } else if (statusEvent.category === 'PNNetworkDownCategory') {
      console.log('❌ Network connection is down');
    } else if (statusEvent.category === 'PNNetworkIssuesCategory') {
      console.log('⚠️  Network issues detected');
    } else if (statusEvent.category === 'PNReconnectedCategory') {
      console.log('🔄 Reconnected to PubNub');
    } else if (statusEvent.category === 'PNAccessDeniedCategory') {
      console.log('🚫 Access denied - check your keys and permissions');
    }
  },
  
  message: function(messageEvent) {
    console.log('📨 Message received!');
    console.log('   Channel:', messageEvent.channel);
    console.log('   Message:', messageEvent.message);
    console.log('   Publisher:', messageEvent.publisher);
    console.log('   Timetoken:', messageEvent.timetoken);
    
    messageReceived = true;
    
    // Test completed successfully
    setTimeout(() => {
      console.log('');
      console.log('🎉 Test completed successfully!');
      console.log('✅ Subscribe: Working');
      console.log('✅ Publish: Working');
      console.log('✅ Connection: Stable');
      cleanup();
    }, 1000);
  },
  
  presence: function(presenceEvent) {
    console.log('👥 Presence event:', presenceEvent.action);
  }
});

// Subscribe to test channel
console.log('🔌 Subscribing to test channel...');
pubnub.subscribe({
  channels: [TEST_CHANNEL]
});

// Function to send test message
function sendTestMessage() {
  console.log('📤 Sending test message...');
  
  const testMessage = {
    type: 'test',
    message: 'Hello from PubNub test script!',
    timestamp: new Date().toISOString(),
    sender: USER_ID
  };
  
  pubnub.publish({
    channel: TEST_CHANNEL,
    message: testMessage
  }, function(status, response) {
    if (status.error) {
      console.log('❌ Publish failed:', status);
      console.log('   Error details:', status.errorData);
      
      // Check for common issues
      if (status.statusCode === 403) {
        console.log('');
        console.log('🔧 Troubleshooting suggestions:');
        console.log('   1. Check if your Publish key is correct');
        console.log('   2. Verify your keyset has Publish permissions enabled');
        console.log('   3. If Access Manager is enabled, grant publish permissions');
      }
      
      cleanup();
    } else {
      console.log('✅ Message published successfully!');
      console.log('   Timetoken:', response.timetoken);
      
      // Wait for the message to be received
      setTimeout(() => {
        if (!messageReceived) {
          console.log('⚠️  Message was published but not received');
          console.log('   This might indicate a subscription issue');
          cleanup();
        }
      }, 5000);
    }
  });
}

// Cleanup function
function cleanup() {
  console.log('');
  console.log('🧹 Cleaning up...');
  pubnub.unsubscribe({
    channels: [TEST_CHANNEL]
  });
  
  setTimeout(() => {
    console.log('🏁 Test script finished');
    process.exit(0);
  }, 1000);
}

// Handle script termination
process.on('SIGINT', function() {
  console.log('\n🛑 Test interrupted by user');
  cleanup();
});

// Timeout after 30 seconds
setTimeout(() => {
  if (!connectionEstablished) {
    console.log('⏰ Connection timeout - check your keys and network');
  } else if (!messageReceived) {
    console.log('⏰ Message timeout - publish may have failed');
  }
  cleanup();
}, 30000);
