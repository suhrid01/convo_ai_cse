import React, { useState, useEffect, useRef } from "react";
import { Mic, MicOff, Phone, PhoneOff, MessageSquare } from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8001';

const VoiceSupport = () => {
  const [isConnected, setIsConnected] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [sessionId, setSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [connectionStatus, setConnectionStatus] = useState('idle'); // idle, connecting, connected, error
  const [inputText, setInputText] = useState('');
  const [error, setError] = useState('');
  
  const websocketRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  // Initialize guest session on component mount
  useEffect(() => {
    initializeGuestSession();
    
    return () => {
      if (websocketRef.current) {
        websocketRef.current.close();
      }
    };
  }, []);

  const initializeGuestSession = async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/auth/guest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Failed to create guest session: ${response.status}`);
      }

      const data = await response.json();
      console.log('Guest session created:', data);
    } catch (error) {
      console.error('Failed to initialize guest session:', error);
      setError('Failed to initialize session. Please refresh the page.');
    }
  };

  const startVoiceSession = async () => {
    try {
      setConnectionStatus('connecting');
      setError('');

      // Create voice session
      const response = await fetch(`${BACKEND_URL}/api/sessions/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          support_topic: 'general',
          preferred_language: 'en',
          user_context: {
            platform: 'web',
            browser: navigator.userAgent,
          }
        }),
      });

      if (!response.ok) {
        throw new Error(`Failed to create session: ${response.status}`);
      }

      const sessionData = await response.json();
      setSessionId(sessionData.session_id);

      // Connect to WebSocket
      await connectWebSocket(sessionData.session_id);

      setConnectionStatus('connected');
      setIsConnected(true);

    } catch (error) {
      console.error('Failed to start voice session:', error);
      setError(`Failed to start session: ${error.message}`);
      setConnectionStatus('error');
    }
  };

  const connectWebSocket = (sessionId) => {
    return new Promise((resolve, reject) => {
      const wsUrl = `ws://localhost:8001/api/sessions/${sessionId}/ws`;
      const ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        console.log('WebSocket connected');
        websocketRef.current = ws;
        resolve();
      };

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        console.log('WebSocket message received:', data);

        if (data.type === 'connected') {
          setMessages(prev => [...prev, {
            type: 'system',
            message: data.message,
            timestamp: new Date().toISOString()
          }]);
        } else if (data.type === 'ai_response') {
          setMessages(prev => [...prev, {
            type: 'ai',
            message: data.message,
            timestamp: data.timestamp
          }]);
        }
      };

      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
        setError('Connection error occurred');
        reject(error);
      };

      ws.onclose = () => {
        console.log('WebSocket closed');
        setIsConnected(false);
        setConnectionStatus('idle');
        websocketRef.current = null;
      };
    });
  };

  const endVoiceSession = async () => {
    try {
      setConnectionStatus('connecting');

      if (websocketRef.current) {
        websocketRef.current.close();
      }

      if (sessionId) {
        await fetch(`${BACKEND_URL}/api/sessions/${sessionId}/end`, {
          method: 'POST',
        });
      }

      setIsConnected(false);
      setIsRecording(false);
      setSessionId(null);
      setMessages([]);
      setConnectionStatus('idle');

    } catch (error) {
      console.error('Failed to end session:', error);
      setError(`Failed to end session: ${error.message}`);
    }
  };

  const toggleRecording = async () => {
    if (!isRecording) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorderRef.current = new MediaRecorder(stream);
        audioChunksRef.current = [];

        mediaRecorderRef.current.ondataavailable = (event) => {
          audioChunksRef.current.push(event.data);
        };

        mediaRecorderRef.current.onstop = () => {
          const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
          // For now, we'll just log the audio blob
          // In a real implementation, you'd send this to the backend for processing
          console.log('Audio recorded:', audioBlob);
          
          // Stop all tracks to release the microphone
          stream.getTracks().forEach(track => track.stop());
        };

        mediaRecorderRef.current.start();
        setIsRecording(true);
      } catch (error) {
        console.error('Failed to start recording:', error);
        setError('Failed to access microphone. Please check permissions.');
      }
    } else {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
    }
  };

  const sendTextMessage = () => {
    if (!inputText.trim() || !websocketRef.current) return;

    const message = {
      type: 'user_message',
      message: inputText.trim()
    };

    // Add user message to display
    setMessages(prev => [...prev, {
      type: 'user',
      message: inputText.trim(),
      timestamp: new Date().toISOString()
    }]);

    // Send to backend via WebSocket
    websocketRef.current.send(JSON.stringify(message));
    setInputText('');
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendTextMessage();
    }
  };

  const renderConnectionButton = () => {
    if (connectionStatus === 'connecting') {
      return (
        <button
          disabled
          className="flex items-center gap-3 px-8 py-4 bg-blue-500 text-white rounded-lg font-medium opacity-50 cursor-not-allowed"
          data-testid="connecting-button"
        >
          <div className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full"></div>
          Connecting...
        </button>
      );
    }

    if (isConnected) {
      return (
        <button
          onClick={endVoiceSession}
          className="flex items-center gap-3 px-8 py-4 bg-red-500 hover:bg-red-600 text-white rounded-lg font-medium transition-colors"
          data-testid="end-conversation-button"
        >
          <PhoneOff size={20} />
          End Conversation
        </button>
      );
    }

    return (
      <button
        onClick={startVoiceSession}
        className="flex items-center gap-3 px-8 py-4 bg-green-500 hover:bg-green-600 text-white rounded-lg font-medium transition-colors"
        data-testid="start-conversation-button"
      >
        <Phone size={20} />
        Start Voice Support
      </button>
    );
  };

  const formatTimestamp = (timestamp) => {
    return new Date(timestamp).toLocaleTimeString([], { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="max-w-4xl w-full bg-white rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white p-6">
          <h1 className="text-2xl font-bold mb-2" data-testid="app-title">
            AI Customer Support Agent
          </h1>
          <p className="text-blue-100">
            Get instant help from our AI-powered voice assistant
          </p>
        </div>

        <div className="flex h-96">
          {/* Avatar Section */}
          <div className="w-1/2 bg-gray-100 flex flex-col items-center justify-center p-6">
            <div className="text-center mb-6">
              <h2 className="text-xl font-semibold text-gray-800 mb-2">Avatar</h2>
              
              {/* Avatar Placeholder - Professional AI Agent */}
              <div className="w-48 h-48 bg-gradient-to-br from-blue-400 to-indigo-500 rounded-lg flex items-center justify-center mb-4 shadow-lg">
                <div className="text-white text-6xl">
                  👨‍💼
                </div>
              </div>

              {/* Connection Status */}
              <div className="mb-4">
                {isConnected ? (
                  <div className="flex items-center justify-center gap-2 text-green-600">
                    <div className="w-3 h-3 bg-green-500 rounded-full animate-pulse"></div>
                    <span className="font-medium" data-testid="connection-status">Connected</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-2 text-gray-500">
                    <div className="w-3 h-3 bg-gray-400 rounded-full"></div>
                    <span data-testid="connection-status">Disconnected</span>
                  </div>
                )}
              </div>

              {/* Voice Controls */}
              <div className="flex flex-col gap-3">
                {renderConnectionButton()}
                
                {isConnected && (
                  <button
                    onClick={toggleRecording}
                    className={`flex items-center gap-3 px-6 py-3 rounded-lg font-medium transition-colors ${
                      isRecording 
                        ? 'bg-red-500 hover:bg-red-600 text-white' 
                        : 'bg-gray-200 hover:bg-gray-300 text-gray-700'
                    }`}
                    data-testid="microphone-toggle"
                  >
                    {isRecording ? <MicOff size={20} /> : <Mic size={20} />}
                    {isRecording ? 'Stop Recording' : 'Start Recording'}
                  </button>
                )}
              </div>

              {error && (
                <div className="mt-4 p-3 bg-red-100 border border-red-300 text-red-700 rounded-lg text-sm" data-testid="error-message">
                  {error}
                </div>
              )}
            </div>
          </div>

          {/* Transcript Section */}
          <div className="w-1/2 bg-white flex flex-col">
            <div className="p-4 bg-gray-50 border-b">
              <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
                <MessageSquare size={20} />
                Transcript
              </h2>
              <p className="text-sm text-gray-600 mt-1">Real-time conversation transcript</p>
            </div>

            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3" data-testid="transcript-area">
              {messages.length === 0 ? (
                <div className="text-center text-gray-500 py-8">
                  <MessageSquare size={48} className="mx-auto mb-2 text-gray-300" />
                  <p>Start a conversation to see the transcript here</p>
                </div>
              ) : (
                messages.map((msg, index) => (
                  <div
                    key={index}
                    className={`flex ${msg.type === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-xs px-4 py-2 rounded-lg ${
                        msg.type === 'user'
                          ? 'bg-blue-500 text-white'
                          : msg.type === 'ai'
                          ? 'bg-gray-200 text-gray-800'
                          : 'bg-yellow-100 text-yellow-800'
                      }`}
                      data-testid={`message-${msg.type}`}
                    >
                      <p className="text-sm">{msg.message}</p>
                      <p className={`text-xs mt-1 ${
                        msg.type === 'user' ? 'text-blue-100' : 'text-gray-500'
                      }`}>
                        {formatTimestamp(msg.timestamp)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Text Input Area */}
            {isConnected && (
              <div className="p-4 border-t bg-gray-50">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyPress={handleKeyPress}
                    placeholder="Type your message..."
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    data-testid="message-input"
                  />
                  <button
                    onClick={sendTextMessage}
                    disabled={!inputText.trim()}
                    className="px-4 py-2 bg-blue-500 hover:bg-blue-600 disabled:bg-gray-300 text-white rounded-lg transition-colors"
                    data-testid="send-message-button"
                  >
                    Send
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="bg-gray-50 px-6 py-4 text-center text-sm text-gray-600">
          <p>Powered by AI • Real-time Voice Support • Secure & Private</p>
        </div>
      </div>
    </div>
  );
};

export default VoiceSupport;