import React, { useState, useEffect, useRef, useCallback } from "react";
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

  return (
    <div style={{ 
      minHeight: '100vh', 
      background: 'linear-gradient(135deg, #f0f4ff 0%, #e0e7ff 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '20px',
      fontFamily: 'Arial, sans-serif'
    }}>
      <div style={{
        maxWidth: '900px',
        width: '100%',
        backgroundColor: 'white',
        borderRadius: '16px',
        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
        overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{
          background: 'linear-gradient(135deg, #3b82f6 0%, #6366f1 100%)',
          color: 'white',
          padding: '24px'
        }}>
          <h1 style={{ 
            fontSize: '24px', 
            fontWeight: 'bold', 
            margin: '0 0 8px 0' 
          }} data-testid="app-title">
            🎤 Agora AI Voice Support
          </h1>
          <p style={{ 
            margin: 0, 
            opacity: 0.9,
            fontSize: '14px'
          }}>
            Real-time voice conversation with AI-powered support agent
          </p>
        </div>

        <div style={{ display: 'flex', height: '400px' }}>
          {/* Avatar Section */}
          <div style={{
            width: '50%',
            backgroundColor: '#f9fafb',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px'
          }}>
            <div style={{ textAlign: 'center', marginBottom: '24px' }}>
              <h2 style={{ 
                fontSize: '18px', 
                fontWeight: '600', 
                color: '#374151',
                margin: '0 0 16px 0'
              }}>
                AI Agent
              </h2>
              
              {/* Avatar */}
              <div style={{
                width: '120px',
                height: '120px',
                background: 'linear-gradient(135deg, #60a5fa 0%, #6366f1 100%)',
                borderRadius: '12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px',
                boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                position: 'relative'
              }}>
                <div style={{ fontSize: '48px' }}>🤖</div>
                
                {/* Agent status indicator */}
                {agentConnected && (
                  <div style={{
                    position: 'absolute',
                    top: '-4px',
                    right: '-4px',
                    width: '16px',
                    height: '16px',
                    backgroundColor: '#10b981',
                    borderRadius: '50%',
                    border: '2px solid white'
                  }}></div>
                )}
              </div>

              {/* Connection Status */}
              <div style={{ marginBottom: '20px' }}>
                {isConnected ? (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    color: '#059669',
                    marginBottom: '8px'
                  }}>
                    <div style={{
                      width: '8px',
                      height: '8px',
                      backgroundColor: '#10b981',
                      borderRadius: '50%'
                    }}></div>
                    <span style={{ fontWeight: '500', fontSize: '14px' }} data-testid="connection-status">
                      Connected
                    </span>
                  </div>
                ) : (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    color: '#6b7280',
                    marginBottom: '8px'
                  }}>
                    <div style={{
                      width: '8px',
                      height: '8px',
                      backgroundColor: '#9ca3af',
                      borderRadius: '50%'
                    }}></div>
                    <span style={{ fontSize: '14px' }} data-testid="connection-status">
                      Disconnected
                    </span>
                  </div>
                )}

                {/* Agent Status */}
                {isConnected && (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '12px'
                  }}>
                    {agentConnected ? (
                      <span style={{ color: '#059669', fontWeight: '500' }}>
                        🤖 AI Agent Active
                      </span>
                    ) : (
                      <span style={{ color: '#d97706' }}>
                        🤖 AI Agent Connecting...
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Voice Controls */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {/* Main Connection Button */}
                {connectionStatus === 'connecting' ? (
                  <button
                    disabled
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '12px 24px',
                      backgroundColor: '#3b82f6',
                      color: 'white',
                      border: 'none',
                      borderRadius: '8px',
                      fontWeight: '500',
                      opacity: 0.5,
                      cursor: 'not-allowed',
                      fontSize: '14px'
                    }}
                    data-testid="connecting-button"
                  >
                    <div style={{
                      width: '16px',
                      height: '16px',
                      border: '2px solid white',
                      borderTop: '2px solid transparent',
                      borderRadius: '50%',
                      animation: 'spin 1s linear infinite'
                    }}></div>
                    Connecting...
                  </button>
                ) : isConnected ? (
                  <button
                    onClick={endVoiceSession}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '12px 24px',
                      backgroundColor: '#dc2626',
                      color: 'white',
                      border: 'none',
                      borderRadius: '8px',
                      fontWeight: '500',
                      cursor: 'pointer',
                      fontSize: '14px'
                    }}
                    data-testid="end-conversation-button"
                  >
                    📞 End Conversation
                  </button>
                ) : (
                  <button
                    onClick={startVoiceSession}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '12px 24px',
                      backgroundColor: '#059669',
                      color: 'white',
                      border: 'none',
                      borderRadius: '8px',
                      fontWeight: '500',
                      cursor: 'pointer',
                      fontSize: '14px'
                    }}
                    data-testid="start-conversation-button"
                  >
                    📞 Start Voice Support
                  </button>
                )}
                
                {/* Audio Controls */}
                {isConnected && (
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                    <button
                      onClick={toggleMicrophone}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '8px 12px',
                        backgroundColor: isAudioEnabled ? '#f3f4f6' : '#dc2626',
                        color: isAudioEnabled ? '#374151' : 'white',
                        border: 'none',
                        borderRadius: '6px',
                        fontWeight: '500',
                        cursor: 'pointer',
                        fontSize: '12px'
                      }}
                      data-testid="microphone-toggle"
                    >
                      {isAudioEnabled ? '🎤 Mute' : '🔇 Unmute'}
                    </button>

                    <button
                      onClick={toggleSpeaker}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '8px 12px',
                        backgroundColor: isSpeakerEnabled ? '#f3f4f6' : '#dc2626',
                        color: isSpeakerEnabled ? '#374151' : 'white',
                        border: 'none',
                        borderRadius: '6px',
                        fontWeight: '500',
                        cursor: 'pointer',
                        fontSize: '12px'
                      }}
                      data-testid="speaker-toggle"
                    >
                      {isSpeakerEnabled ? '🔊 Speaker' : '🔇 Speaker'}
                    </button>
                  </div>
                )}
              </div>

              {error && (
                <div style={{
                  marginTop: '16px',
                  padding: '12px',
                  backgroundColor: '#fef2f2',
                  border: '1px solid #fecaca',
                  borderRadius: '6px',
                  color: '#dc2626',
                  fontSize: '12px',
                  textAlign: 'center'
                }} data-testid="error-message">
                  {error}
                </div>
              )}
            </div>
          </div>

          {/* Status and Info Section */}
          <div style={{ width: '50%', backgroundColor: 'white', display: 'flex', flexDirection: 'column' }}>
            <div style={{
              padding: '16px',
              backgroundColor: '#f9fafb',
              borderBottom: '1px solid #e5e7eb'
            }}>
              <h2 style={{
                fontSize: '18px',
                fontWeight: '600',
                color: '#374151',
                margin: '0 0 4px 0',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}>
                💬 Voice Session Status
              </h2>
              <p style={{
                fontSize: '12px',
                color: '#6b7280',
                margin: 0
              }}>
                Real-time voice communication with AI
              </p>
            </div>

            {/* Session Info */}
            <div style={{ flex: 1, padding: '24px' }}>
              {sessionData ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div style={{
                    backgroundColor: '#f9fafb',
                    padding: '16px',
                    borderRadius: '8px'
                  }}>
                    <h3 style={{
                      fontSize: '14px',
                      fontWeight: '600',
                      color: '#374151',
                      margin: '0 0 12px 0'
                    }}>
                      Session Details
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#6b7280' }}>Session ID:</span>
                        <span style={{ fontFamily: 'monospace', fontSize: '11px' }}>
                          {sessionData.session_id.slice(0, 12)}...
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#6b7280' }}>Channel:</span>
                        <span style={{ fontFamily: 'monospace', fontSize: '11px' }}>
                          {sessionData.channel_name}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#6b7280' }}>User UID:</span>
                        <span style={{ fontFamily: 'monospace', fontSize: '11px' }}>
                          {sessionData.user_uid}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div style={{
                    backgroundColor: '#eff6ff',
                    padding: '16px',
                    borderRadius: '8px'
                  }}>
                    <h3 style={{
                      fontSize: '14px',
                      fontWeight: '600',
                      color: '#1d4ed8',
                      margin: '0 0 8px 0'
                    }}>
                      Voice Features
                    </h3>
                    <ul style={{
                      margin: 0,
                      padding: '0 0 0 16px',
                      fontSize: '12px',
                      color: '#1e40af'
                    }}>
                      <li>Real-time voice conversation</li>
                      <li>AI-powered responses</li>
                      <li>Professional voice synthesis</li>
                      <li>Low-latency communication</li>
                    </ul>
                  </div>

                  <div style={{
                    backgroundColor: '#f0fdf4',
                    padding: '16px',
                    borderRadius: '8px'
                  }}>
                    <h3 style={{
                      fontSize: '14px',
                      fontWeight: '600',
                      color: '#166534',
                      margin: '0 0 8px 0'
                    }}>
                      How to Use
                    </h3>
                    <ol style={{
                      margin: 0,
                      padding: '0 0 0 16px',
                      fontSize: '12px',
                      color: '#15803d'
                    }}>
                      <li>Ensure your microphone is working</li>
                      <li>Wait for AI agent to connect</li>
                      <li>Start speaking naturally</li>
                      <li>Listen to AI responses</li>
                    </ol>
                  </div>
                </div>
              ) : (
                <div style={{
                  textAlign: 'center',
                  color: '#6b7280',
                  paddingTop: '40px'
                }}>
                  <div style={{ fontSize: '48px', marginBottom: '16px' }}>📞</div>
                  <h3 style={{
                    fontSize: '16px',
                    fontWeight: '500',
                    color: '#374151',
                    margin: '0 0 8px 0'
                  }}>
                    Ready to Start
                  </h3>
                  <p style={{
                    fontSize: '12px',
                    margin: 0
                  }}>
                    Click "Start Voice Support" to begin your conversation with our AI agent
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={{
          backgroundColor: '#f9fafb',
          padding: '16px 24px',
          textAlign: 'center',
          fontSize: '12px',
          color: '#6b7280',
          borderTop: '1px solid #e5e7eb'
        }}>
          <p style={{ margin: '0 0 4px 0' }}>
            Powered by Agora WebRTC • AI Voice Agent • Secure & Private
          </p>
          {sessionData && (
            <p style={{
              margin: 0,
              fontSize: '10px',
              color: '#9ca3af'
            }}>
              Session started at {new Date(sessionData.created_at).toLocaleTimeString()}
            </p>
          )}
        </div>
      </div>

      {/* Simple CSS Animation */}
      <style jsx>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};

export default VoiceSupport;