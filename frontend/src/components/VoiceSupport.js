import React, { useState, useEffect, useRef, useCallback } from "react";
import { Mic, MicOff, Phone, PhoneOff, MessageSquare, Volume2, VolumeX } from "lucide-react";
import AgoraRTC from "agora-rtc-sdk-ng";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8001';

const VoiceSupport = () => {
  // State management
  const [isConnected, setIsConnected] = useState(false);
  const [isJoined, setIsJoined] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('idle'); // idle, connecting, connected, error
  const [sessionData, setSessionData] = useState(null);
  const [error, setError] = useState('');
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [isSpeakerEnabled, setIsSpeakerEnabled] = useState(true);
  const [remoteUsers, setRemoteUsers] = useState([]);
  const [agentConnected, setAgentConnected] = useState(false);
  
  // Refs
  const agoraClientRef = useRef(null);
  const localAudioTrackRef = useRef(null);
  const remoteAudioTracksRef = useRef(new Map());

  // Initialize Agora client
  useEffect(() => {
    const initializeAgora = async () => {
      try {
        // Create Agora client
        const client = AgoraRTC.createClient({ 
          mode: "rtc", 
          codec: "vp8" 
        });
        
        agoraClientRef.current = client;
        
        // Set up event listeners
        client.on("user-published", handleUserPublished);
        client.on("user-unpublished", handleUserUnpublished);
        client.on("user-joined", handleUserJoined);
        client.on("user-left", handleUserLeft);
        client.on("connection-state-changed", handleConnectionStateChanged);
        
        console.log("✅ Agora client initialized");
        
      } catch (error) {
        console.error("❌ Failed to initialize Agora:", error);
        setError("Failed to initialize voice system");
      }
    };

    initializeAgora();

    // Cleanup on unmount
    return () => {
      if (agoraClientRef.current) {
        leaveChannel();
      }
    };
  }, []);

  // Handle user published (remote user starts sending audio/video)
  const handleUserPublished = useCallback(async (user, mediaType) => {
    console.log("👤 Remote user published:", user.uid, mediaType);
    
    if (mediaType === "audio") {
      try {
        // Subscribe to remote audio
        await agoraClientRef.current.subscribe(user, mediaType);
        
        // Store and play remote audio track
        const remoteAudioTrack = user.audioTrack;
        remoteAudioTracksRef.current.set(user.uid, remoteAudioTrack);
        
        if (isSpeakerEnabled && remoteAudioTrack) {
          remoteAudioTrack.play();
        }
        
        // Check if this is the AI agent (UID 0)
        if (user.uid === 0 || user.uid === "0") {
          setAgentConnected(true);
          console.log("🤖 AI Agent connected to channel");
        }
        
        setRemoteUsers(prev => [...prev.filter(u => u.uid !== user.uid), user]);
        
      } catch (error) {
        console.error("❌ Failed to subscribe to remote user:", error);
      }
    }
  }, [isSpeakerEnabled]);

  // Handle user unpublished
  const handleUserUnpublished = useCallback((user, mediaType) => {
    console.log("👤 Remote user unpublished:", user.uid, mediaType);
    
    if (mediaType === "audio") {
      const remoteAudioTrack = remoteAudioTracksRef.current.get(user.uid);
      if (remoteAudioTrack) {
        remoteAudioTrack.stop();
        remoteAudioTracksRef.current.delete(user.uid);
      }
    }
  }, []);

  // Handle user joined
  const handleUserJoined = useCallback((user) => {
    console.log("👤 User joined channel:", user.uid);
  }, []);

  // Handle user left
  const handleUserLeft = useCallback((user) => {
    console.log("👤 User left channel:", user.uid);
    
    // Clean up remote tracks
    const remoteAudioTrack = remoteAudioTracksRef.current.get(user.uid);
    if (remoteAudioTrack) {
      remoteAudioTrack.stop();
      remoteAudioTracksRef.current.delete(user.uid);
    }
    
    // Check if AI agent left
    if (user.uid === 0 || user.uid === "0") {
      setAgentConnected(false);
      console.log("🤖 AI Agent disconnected from channel");
    }
    
    setRemoteUsers(prev => prev.filter(u => u.uid !== user.uid));
  }, []);

  // Handle connection state changes
  const handleConnectionStateChanged = useCallback((newState, reason) => {
    console.log("🔄 Connection state changed:", newState, reason);
    
    switch (newState) {
      case "CONNECTED":
        setIsConnected(true);
        setConnectionStatus('connected');
        break;
      case "DISCONNECTED":
        setIsConnected(false);
        setConnectionStatus('idle');
        setAgentConnected(false);
        break;
      case "CONNECTING":
        setConnectionStatus('connecting');
        break;
      case "RECONNECTING":
        setConnectionStatus('connecting');
        break;
      default:
        break;
    }
  }, []);

  // Start voice session
  const startVoiceSession = async () => {
    try {
      setConnectionStatus('connecting');
      setError('');

      // Create guest session
      const guestResponse = await fetch(`${BACKEND_URL}/api/auth/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });

      if (!guestResponse.ok) {
        throw new Error('Failed to create guest session');
      }

      // Create voice session and start AI agent
      const sessionResponse = await fetch(`${BACKEND_URL}/api/sessions/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          support_topic: 'general',
          preferred_language: 'en-US',
          user_context: {
            platform: 'web',
            browser: navigator.userAgent,
          }
        }),
      });

      if (!sessionResponse.ok) {
        const errorData = await sessionResponse.json();
        throw new Error(errorData.details || 'Failed to create session');
      }

      const sessionInfo = await sessionResponse.json();
      setSessionData(sessionInfo);

      console.log("🚀 Session created:", sessionInfo);

      // Join Agora channel
      await joinAgoraChannel(sessionInfo);

    } catch (error) {
      console.error('❌ Failed to start voice session:', error);
      setError(`Failed to start session: ${error.message}`);
      setConnectionStatus('error');
    }
  };

  // Join Agora channel
  const joinAgoraChannel = async (sessionInfo) => {
    try {
      const client = agoraClientRef.current;
      
      if (!client) {
        throw new Error('Agora client not initialized');
      }

      console.log("🔗 Joining Agora channel:", {
        appId: sessionInfo.agora_app_id,
        channel: sessionInfo.channel_name,
        uid: sessionInfo.user_uid,
        token: sessionInfo.user_token ? "Present" : "Missing"
      });

      // Join the channel
      await client.join(
        sessionInfo.agora_app_id,
        sessionInfo.channel_name,
        sessionInfo.user_token,
        sessionInfo.user_uid
      );

      console.log("✅ Successfully joined Agora channel");
      setIsJoined(true);

      // Create and publish local audio track
      await enableAudio();

    } catch (error) {
      console.error("❌ Failed to join Agora channel:", error);
      throw new Error(`Channel join failed: ${error.message}`);
    }
  };

  // Enable audio (microphone)
  const enableAudio = async () => {
    try {
      if (!localAudioTrackRef.current) {
        const audioTrack = await AgoraRTC.createMicrophoneAudioTrack({
          encoderConfig: "music_standard",
        });
        
        localAudioTrackRef.current = audioTrack;
      }

      // Publish audio track
      if (agoraClientRef.current && isJoined) {
        await agoraClientRef.current.publish([localAudioTrackRef.current]);
        console.log("🎤 Audio track published");
      }

      setIsAudioEnabled(true);

    } catch (error) {
      console.error("❌ Failed to enable audio:", error);
      setError("Failed to access microphone. Please check permissions.");
    }
  };

  // Disable audio
  const disableAudio = async () => {
    try {
      if (localAudioTrackRef.current && agoraClientRef.current) {
        await agoraClientRef.current.unpublish([localAudioTrackRef.current]);
        localAudioTrackRef.current.setEnabled(false);
        console.log("🔇 Audio track unpublished");
      }
      setIsAudioEnabled(false);
    } catch (error) {
      console.error("❌ Failed to disable audio:", error);
    }
  };

  // Toggle microphone
  const toggleMicrophone = async () => {
    if (isAudioEnabled) {
      await disableAudio();
    } else {
      await enableAudio();
    }
  };

  // Toggle speaker
  const toggleSpeaker = () => {
    setIsSpeakerEnabled(prev => {
      const newState = !prev;
      
      // Apply to all remote audio tracks
      remoteAudioTracksRef.current.forEach((track) => {
        if (newState) {
          track.play();
        } else {
          track.stop();
        }
      });
      
      return newState;
    });
  };

  // Leave channel
  const leaveChannel = async () => {
    try {
      // Stop and clean up local audio track
      if (localAudioTrackRef.current) {
        localAudioTrackRef.current.stop();
        localAudioTrackRef.current.close();
        localAudioTrackRef.current = null;
      }

      // Stop all remote audio tracks
      remoteAudioTracksRef.current.forEach((track) => {
        track.stop();
      });
      remoteAudioTracksRef.current.clear();

      // Leave the channel
      if (agoraClientRef.current) {
        await agoraClientRef.current.leave();
      }

      console.log("✅ Left Agora channel");
      setIsJoined(false);
      setRemoteUsers([]);

    } catch (error) {
      console.error("❌ Failed to leave channel:", error);
    }
  };

  // End voice session
  const endVoiceSession = async () => {
    try {
      setConnectionStatus('connecting');

      // Leave Agora channel
      await leaveChannel();

      // End session on backend (stops AI agent)
      if (sessionData) {
        await fetch(`${BACKEND_URL}/api/sessions/${sessionData.session_id}/end`, {
          method: 'POST',
        });
      }

      // Reset state
      setIsConnected(false);
      setAgentConnected(false);
      setSessionData(null);
      setError('');
      setConnectionStatus('idle');
      setIsAudioEnabled(true);
      setIsSpeakerEnabled(true);

      console.log("✅ Voice session ended");

    } catch (error) {
      console.error('❌ Failed to end session:', error);
      setError(`Failed to end session: ${error.message}`);
    }
  };

  // Render connection button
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

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="max-w-4xl w-full bg-white rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white p-6">
          <h1 className="text-2xl font-bold mb-2" data-testid="app-title">
            Agora AI Voice Support
          </h1>
          <p className="text-blue-100">
            Real-time voice conversation with AI-powered support agent
          </p>
        </div>

        <div className="flex h-96">
          {/* Avatar Section */}
          <div className="w-1/2 bg-gray-100 flex flex-col items-center justify-center p-6">
            <div className="text-center mb-6">
              <h2 className="text-xl font-semibold text-gray-800 mb-2">AI Agent</h2>
              
              {/* Avatar */}
              <div className="w-48 h-48 bg-gradient-to-br from-blue-400 to-indigo-500 rounded-lg flex items-center justify-center mb-4 shadow-lg relative">
                <div className="text-white text-6xl">
                  🤖
                </div>
                
                {/* Agent status indicator */}
                {agentConnected && (
                  <div className="absolute -top-2 -right-2 w-6 h-6 bg-green-500 rounded-full border-2 border-white animate-pulse">
                    <div className="w-full h-full bg-green-400 rounded-full animate-ping"></div>
                  </div>
                )}
              </div>

              {/* Connection Status */}
              <div className="mb-4">
                {isConnected ? (
                  <div className="flex items-center justify-center gap-2 text-green-600 mb-2">
                    <div className="w-3 h-3 bg-green-500 rounded-full animate-pulse"></div>
                    <span className="font-medium" data-testid="connection-status">Connected</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-2 text-gray-500 mb-2">
                    <div className="w-3 h-3 bg-gray-400 rounded-full"></div>
                    <span data-testid="connection-status">Disconnected</span>
                  </div>
                )}

                {/* Agent Status */}
                {isConnected && (
                  <div className="flex items-center justify-center gap-2 text-sm">
                    {agentConnected ? (
                      <span className="text-green-600 font-medium">🤖 AI Agent Active</span>
                    ) : (
                      <span className="text-yellow-600">🤖 AI Agent Connecting...</span>
                    )}
                  </div>
                )}
              </div>

              {/* Voice Controls */}
              <div className="flex flex-col gap-3">
                {renderConnectionButton()}
                
                {isConnected && (
                  <div className="flex gap-2 justify-center">
                    <button
                      onClick={toggleMicrophone}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                        isAudioEnabled 
                          ? 'bg-gray-200 hover:bg-gray-300 text-gray-700' 
                          : 'bg-red-500 hover:bg-red-600 text-white'
                      }`}
                      data-testid="microphone-toggle"
                    >
                      {isAudioEnabled ? <Mic size={16} /> : <MicOff size={16} />}
                      {isAudioEnabled ? 'Mute' : 'Unmute'}
                    </button>

                    <button
                      onClick={toggleSpeaker}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                        isSpeakerEnabled 
                          ? 'bg-gray-200 hover:bg-gray-300 text-gray-700' 
                          : 'bg-red-500 hover:bg-red-600 text-white'
                      }`}
                      data-testid="speaker-toggle"
                    >
                      {isSpeakerEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
                      Speaker
                    </button>
                  </div>
                )}
              </div>

              {error && (
                <div className="mt-4 p-3 bg-red-100 border border-red-300 text-red-700 rounded-lg text-sm" data-testid="error-message">
                  {error}
                </div>
              )}
            </div>
          </div>

          {/* Status and Info Section */}
          <div className="w-1/2 bg-white flex flex-col">
            <div className="p-4 bg-gray-50 border-b">
              <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
                <MessageSquare size={20} />
                Voice Session Status
              </h2>
              <p className="text-sm text-gray-600 mt-1">Real-time voice communication with AI</p>
            </div>

            {/* Session Info */}
            <div className="flex-1 p-6 space-y-4">
              {sessionData ? (
                <div className="space-y-3">
                  <div className="bg-gray-50 p-4 rounded-lg">
                    <h3 className="font-semibold text-gray-800 mb-2">Session Details</h3>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-gray-600">Session ID:</span>
                        <span className="font-mono">{sessionData.session_id.slice(0, 12)}...</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-600">Channel:</span>
                        <span className="font-mono">{sessionData.channel_name}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-600">User UID:</span>
                        <span className="font-mono">{sessionData.user_uid}</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-blue-50 p-4 rounded-lg">
                    <h3 className="font-semibold text-blue-800 mb-2">Voice Features</h3>
                    <ul className="space-y-1 text-sm text-blue-700">
                      <li>• Real-time voice conversation</li>
                      <li>• AI-powered responses</li>
                      <li>• Professional voice synthesis</li>
                      <li>• Low-latency communication</li>
                    </ul>
                  </div>

                  <div className="bg-green-50 p-4 rounded-lg">
                    <h3 className="font-semibold text-green-800 mb-2">How to Use</h3>
                    <ol className="space-y-1 text-sm text-green-700">
                      <li>1. Ensure your microphone is working</li>
                      <li>2. Wait for AI agent to connect</li>
                      <li>3. Start speaking naturally</li>
                      <li>4. Listen to AI responses</li>
                    </ol>
                  </div>
                </div>
              ) : (
                <div className="text-center text-gray-500 py-8">
                  <Phone size={48} className="mx-auto mb-4 text-gray-300" />
                  <h3 className="text-lg font-medium text-gray-700 mb-2">Ready to Start</h3>
                  <p className="text-sm">Click "Start Voice Support" to begin your conversation with our AI agent</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-gray-50 px-6 py-4 text-center text-sm text-gray-600">
          <p>Powered by Agora WebRTC • AI Voice Agent • Secure & Private</p>
          {sessionData && (
            <p className="mt-1 text-xs text-gray-500">
              Session started at {new Date(sessionData.created_at).toLocaleTimeString()}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default VoiceSupport;