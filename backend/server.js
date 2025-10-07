const express = require('express');
const cors = require('cors');
const WebSocket = require('ws');
const http = require('http');
const fetch = require('node-fetch');
const { RtcTokenBuilder, RtcRole } = require('agora-access-token');
const { v4: uuidv4 } = require('uuid');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Middleware
app.use(cors({
  origin: process.env.CORS_ORIGINS?.split(',') || '*',
  credentials: true
}));
app.use(express.json());

// Configuration
const config = {
  agora: {
    appId: process.env.AGORA_APP_ID,
    appCertificate: process.env.AGORA_APP_CERTIFICATE,
    customerId: process.env.AGORA_CUSTOMER_ID,
    customerSecret: process.env.AGORA_CUSTOMER_SECRET,
    baseUrl: 'https://api.agora.io'
  },
  openai: {
    apiKey: process.env.OPENAI_API_KEY,
    model: 'gpt-4o-mini'
  },
  elevenlabs: {
    apiKey: process.env.ELEVENLABS_API_KEY,
    voiceId: process.env.ELEVENLABS_VOICE_ID || 'pNInz6obpgDQGcFmaJgB' // Default voice ID
  },
  heygen: {
    apiKey: process.env.HEYGEN_API_KEY,
    avatarId: process.env.HEYGEN_AVATAR_ID
  }
};

// Store active sessions
const activeSessions = new Map();
const activeAgents = new Map();

// Helper: Generate Base64 auth for Agora API
function getAgoraAuthHeader() {
  const credentials = `${config.agora.customerId}:${config.agora.customerSecret}`;
  return `Basic ${Buffer.from(credentials).toString('base64')}`;
}

// Helper: Generate RTC Token
function generateRtcToken(channelName, uid, role = RtcRole.PUBLISHER, expirationTime = 3600) {
  const currentTime = Math.floor(Date.now() / 1000);
  const privilegeExpiredTime = currentTime + expirationTime;
  
  return RtcTokenBuilder.buildTokenWithUid(
    config.agora.appId,
    config.agora.appCertificate,
    channelName,
    uid,
    role,
    privilegeExpiredTime
  );
}

// API Routes
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'healthy', 
    service: 'agora-voice-support',
    timestamp: new Date().toISOString()
  });
});

// Create guest session
app.post('/api/auth/guest', (req, res) => {
  const guestId = `guest_${uuidv4().slice(0, 12)}`;
  const accessToken = `guest_token_${uuidv4()}`;
  
  res.json({
    guest_id: guestId,
    access_token: accessToken,
    expires_in: 1800
  });
});

// Create voice session and start Agora AI agent
app.post('/api/sessions/create', async (req, res) => {
  try {
    const { support_topic, preferred_language = 'en-US', user_context = {} } = req.body;
    
    // Generate session details
    const sessionId = `session_${uuidv4().slice(0, 12)}`;
    const channelName = `support_${sessionId}`;
    const userUid = Math.floor(Math.random() * 1000000);
    const agentUid = 0; // Agent uses UID 0
    
    // Generate RTC tokens
    const userToken = generateRtcToken(channelName, userUid, RtcRole.PUBLISHER);
    const agentToken = generateRtcToken(channelName, agentUid, RtcRole.PUBLISHER);
    
    console.log(`🚀 Creating session: ${sessionId}, Channel: ${channelName}`);
    
    // Start Agora Conversational AI Agent
    const agentResponse = await startAgoraAgent(channelName, agentToken, support_topic, preferred_language);
    
    if (!agentResponse.success) {
      throw new Error(`Failed to start AI agent: ${agentResponse.error}`);
    }
    
    // Store session info
    const sessionData = {
      sessionId,
      channelName,
      userUid,
      agentUid,
      userToken,
      agentToken,
      agentTaskId: agentResponse.taskId,
      status: 'active',
      createdAt: new Date().toISOString(),
      supportTopic: support_topic,
      language: preferred_language,
      userContext
    };
    
    activeSessions.set(sessionId, sessionData);
    
    res.json({
      session_id: sessionId,
      channel_name: channelName,
      user_uid: userUid,
      user_token: userToken,
      agora_app_id: config.agora.appId,
      agent_task_id: agentResponse.taskId,
      status: 'active',
      created_at: sessionData.createdAt
    });
    
  } catch (error) {
    console.error('❌ Failed to create session:', error.message);
    res.status(500).json({
      error: 'Failed to create voice session',
      details: error.message
    });
  }
});

// End voice session
app.post('/api/sessions/:sessionId/end', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const session = activeSessions.get(sessionId);
    
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }
    
    console.log(`🛑 Ending session: ${sessionId}`);
    
    // Stop Agora AI Agent
    if (session.agentTaskId) {
      await stopAgoraAgent(session.agentTaskId);
    }
    
    // Update session status
    session.status = 'ended';
    session.endedAt = new Date().toISOString();
    
    // Remove from active sessions
    activeSessions.delete(sessionId);
    
    res.json({ 
      success: true, 
      message: 'Session ended successfully',
      session_id: sessionId
    });
    
  } catch (error) {
    console.error('❌ Failed to end session:', error.message);
    res.status(500).json({
      error: 'Failed to end session',
      details: error.message
    });
  }
});

// Get session status
app.get('/api/sessions/:sessionId/status', (req, res) => {
  const { sessionId } = req.params;
  const session = activeSessions.get(sessionId);
  
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }
  
  res.json({
    session_id: sessionId,
    status: session.status,
    channel_name: session.channelName,
    created_at: session.createdAt,
    support_topic: session.supportTopic,
    language: session.language
  });
});

// Start Agora Conversational AI Agent
async function startAgoraAgent(channelName, token, supportTopic = 'general', language = 'en-US') {
  try {
    const agentName = `agent_${uuidv4().slice(0, 8)}`;
    
    // Construct system message based on support topic
    const systemMessage = getSystemMessage(supportTopic);
    
    const url = `${config.agora.baseUrl}/api/conversational-ai-agent/v2/projects/${config.agora.appId}/join`;
    
    const requestData = {
      name: agentName,
      properties: {
        channel: channelName,
        token: token,
        agent_rtc_uid: "0",
        remote_rtc_uids: ["*"],
        enable_string_uid: false,
        idle_timeout: 300, // 5 minutes
        llm: {
          url: "https://api.openai.com/v1/chat/completions",
          api_key: config.openai.apiKey,
          system_messages: [
            {
              role: "system",
              content: systemMessage
            }
          ],
          greeting_message: getGreetingMessage(supportTopic),
          failure_message: "I apologize, but I'm having trouble understanding. Could you please rephrase your question?",
          max_history: 10,
          params: {
            model: config.openai.model,
            temperature: 0.7,
            max_tokens: 200
          }
        },
        asr: {
          language: language
        },
        tts: {
          vendor: "elevenlabs",
          params: {
            api_key: config.elevenlabs.apiKey,
            voice_id: config.elevenlabs.voiceId,
            model: "eleven_turbo_v2_5",
            voice_settings: {
              stability: 0.5,
              similarity_boost: 0.8,
              style: 0.2
            }
          }
        }
      }
    };
    
    console.log('🤖 Starting Agora AI Agent with config:', {
      channel: channelName,
      agentName,
      supportTopic,
      language
    });
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': getAgoraAuthHeader(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(requestData)
    });
    
    const result = await response.json();
    
    if (!response.ok) {
      console.error('❌ Agora API Error:', result);
      return {
        success: false,
        error: result.message || 'Failed to start agent',
        details: result
      };
    }
    
    console.log('✅ Agora AI Agent started successfully:', result);
    
    return {
      success: true,
      taskId: result.id,
      agentName,
      details: result
    };
    
  } catch (error) {
    console.error('❌ Error starting Agora agent:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

// Stop Agora Conversational AI Agent
async function stopAgoraAgent(taskId) {
  try {
    const url = `${config.agora.baseUrl}/api/conversational-ai-agent/v2/projects/${config.agora.appId}/stop`;
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': getAgoraAuthHeader(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        id: taskId
      })
    });
    
    const result = await response.json();
    
    if (!response.ok) {
      console.error('❌ Failed to stop agent:', result);
      return { success: false, error: result.message };
    }
    
    console.log('✅ Agora AI Agent stopped successfully:', result);
    return { success: true, details: result };
    
  } catch (error) {
    console.error('❌ Error stopping agent:', error);
    return { success: false, error: error.message };
  }
}

// Get system message based on support topic
function getSystemMessage(topic) {
  const messages = {
    general: `You are a helpful and professional customer support AI assistant. 
      Provide concise, friendly responses to customer inquiries. 
      Keep responses under 50 words for voice conversations.
      Always be polite, empathetic, and solution-oriented.`,
    
    billing: `You are a billing support specialist. Help customers with payment issues, 
      billing questions, refunds, and account charges. 
      Keep responses brief and ask for specific details when needed.`,
    
    technical: `You are a technical support expert. Help customers troubleshoot issues, 
      provide step-by-step solutions, and guide them through technical problems. 
      Be clear and concise in your instructions.`,
    
    account: `You are an account specialist. Help customers with login issues, 
      password resets, profile settings, and account management. 
      Prioritize security while being helpful.`
  };
  
  return messages[topic] || messages.general;
}

// Get greeting message based on support topic
function getGreetingMessage(topic) {
  const greetings = {
    general: "Hello! I'm your AI customer support assistant. How can I help you today?",
    billing: "Hi! I'm here to help you with any billing or payment questions. What can I assist you with?",
    technical: "Hello! I'm your technical support specialist. What technical issue can I help you resolve?",
    account: "Hi there! I'm here to help with your account. What do you need assistance with?"
  };
  
  return greetings[topic] || greetings.general;
}

// WebSocket handling for real-time updates
wss.on('connection', (ws, req) => {
  console.log('📡 WebSocket client connected');
  
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      console.log('📨 WebSocket message received:', data);
      
      // Handle different message types
      switch (data.type) {
        case 'session_status':
          // Send session status updates
          break;
        case 'agent_status':
          // Send agent status updates
          break;
        default:
          console.log('Unknown message type:', data.type);
      }
    } catch (error) {
      console.error('❌ WebSocket message error:', error);
    }
  });
  
  ws.on('close', () => {
    console.log('📡 WebSocket client disconnected');
  });
  
  ws.on('error', (error) => {
    console.error('❌ WebSocket error:', error);
  });
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('❌ Server error:', error);
  res.status(500).json({
    error: 'Internal server error',
    message: error.message
  });
});

// Start server
const PORT = process.env.PORT || 8001;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Agora Voice Support Server running on port ${PORT}`);
  console.log('🔧 Configuration status:');
  console.log(`   - Agora App ID: ${config.agora.appId ? '✅ Set' : '❌ Missing'}`);
  console.log(`   - OpenAI API Key: ${config.openai.apiKey ? '✅ Set' : '❌ Missing'}`);
  console.log(`   - ElevenLabs Key: ${config.elevenlabs.apiKey ? '✅ Set' : '❌ Missing'}`);
  console.log(`   - HeyGen Key: ${config.heygen.apiKey ? '✅ Set' : '❌ Missing'}`);
});

module.exports = app;