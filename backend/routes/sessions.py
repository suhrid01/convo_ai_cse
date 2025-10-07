from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from typing import Dict, Optional
import json
import asyncio
import logging
import uuid
from datetime import datetime

from services.ai_processor import AIProcessor
from services.audio_processor import AudioProcessor
from models.session import SessionCreate, SessionResponse, SessionStatus, VoiceSession

router = APIRouter()
logger = logging.getLogger(__name__)

# Global service instances
ai_processor = AIProcessor()
audio_processor = AudioProcessor()

class CreateSessionRequest(BaseModel):
    support_topic: Optional[str] = None
    preferred_language: str = "en"
    user_context: Optional[Dict] = None

class SessionWebSocketManager:
    def __init__(self):
        self.active_connections: Dict[str, WebSocket] = {}
        self.active_sessions: Dict[str, VoiceSession] = {}
    
    async def connect(self, websocket: WebSocket, session_id: str):
        await websocket.accept()
        self.active_connections[session_id] = websocket
        logger.info(f"WebSocket connected for session {session_id}")
    
    def disconnect(self, session_id: str):
        if session_id in self.active_connections:
            del self.active_connections[session_id]
        if session_id in self.active_sessions:
            del self.active_sessions[session_id]
        logger.info(f"WebSocket disconnected for session {session_id}")
    
    async def send_message(self, session_id: str, message: dict):
        if session_id in self.active_connections:
            try:
                await self.active_connections[session_id].send_text(json.dumps(message))
            except Exception as e:
                logger.error(f"Failed to send message: {str(e)}")
                self.disconnect(session_id)

websocket_manager = SessionWebSocketManager()

@router.post("/sessions/create", response_model=SessionResponse)
async def create_voice_session(request: CreateSessionRequest):
    """Create a new voice support session"""
    try:
        # Generate session ID
        session_id = f"session_{uuid.uuid4().hex[:12]}"
        channel_name = f"support_{session_id}"
        
        # Initialize AI processor
        user_context = {
            "user_id": "guest",
            "is_guest": True,
            "support_topic": request.support_topic,
            "language": request.preferred_language,
            **(request.user_context or {})
        }
        
        await ai_processor.initialize_session(session_id, user_context)
        
        # Initialize audio processor
        await audio_processor.initialize_session(session_id)
        
        # Create session record
        session = VoiceSession(
            session_id=session_id,
            user_id="guest",
            channel_name=channel_name,
            status=SessionStatus.ACTIVE,
            created_at=datetime.utcnow(),
            last_activity=datetime.utcnow()
        )
        
        websocket_manager.active_sessions[session_id] = session
        
        # For demo purposes, we'll use a mock token
        mock_token = f"mock_agora_token_{uuid.uuid4().hex[:16]}"
        
        return SessionResponse(
            session_id=session_id,
            channel_name=channel_name,
            status=SessionStatus.ACTIVE,
            agora_token=mock_token,
            created_at=session.created_at
        )
        
    except Exception as e:
        logger.error(f"Failed to create session: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Session creation failed: {str(e)}")

@router.post("/sessions/{session_id}/end")
async def end_voice_session(session_id: str):
    """End an active voice session"""
    try:
        # Stop audio processor
        await audio_processor.cleanup_session(session_id)
        
        # Cleanup AI processor
        await ai_processor.cleanup_session(session_id)
        
        # Update session status
        if session_id in websocket_manager.active_sessions:
            session = websocket_manager.active_sessions[session_id]
            session.status = SessionStatus.ENDED
            session.ended_at = datetime.utcnow()
        
        # Notify via WebSocket if connected
        await websocket_manager.send_message(session_id, {
            "type": "session_ended",
            "session_id": session_id
        })
        
        # Cleanup WebSocket connection
        websocket_manager.disconnect(session_id)
        
        return {"success": True, "message": "Session ended successfully"}
        
    except Exception as e:
        logger.error(f"Failed to end session: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to end session: {str(e)}")

@router.get("/sessions/{session_id}/status")
async def get_session_status(session_id: str):
    """Get current session status"""
    try:
        if session_id in websocket_manager.active_sessions:
            session = websocket_manager.active_sessions[session_id]
            return {
                "session_id": session_id,
                "status": session.status.value,
                "created_at": session.created_at.isoformat(),
                "conversation_length": len(session.conversation_history),
                "channel_name": session.channel_name
            }
        else:
            raise HTTPException(status_code=404, detail="Session not found")
        
    except Exception as e:
        logger.error(f"Failed to get session status: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@router.websocket("/sessions/{session_id}/ws")
async def websocket_endpoint(websocket: WebSocket, session_id: str):
    """WebSocket endpoint for real-time voice communication"""
    await websocket_manager.connect(websocket, session_id)
    
    try:
        # Send initial greeting
        await websocket_manager.send_message(session_id, {
            "type": "connected",
            "message": "Welcome to voice support! How can I help you today?"
        })
        
        # Start AI conversation with greeting
        if session_id in websocket_manager.active_sessions:
            greeting_response = await ai_processor.process_user_input(
                session_id, 
                "User has connected to voice support"
            )
            
            await websocket_manager.send_message(session_id, {
                "type": "ai_response",
                "message": greeting_response,
                "timestamp": datetime.utcnow().isoformat()
            })
        
        while True:
            # Receive messages from client
            data = await websocket.receive_text()
            message_data = json.loads(data)
            
            if message_data.get("type") == "user_message":
                user_input = message_data.get("message", "")
                
                if user_input.strip():
                    # Process through AI
                    ai_response = await ai_processor.process_user_input(
                        session_id, user_input
                    )
                    
                    # Update session conversation history
                    if session_id in websocket_manager.active_sessions:
                        session = websocket_manager.active_sessions[session_id]
                        session.add_interaction(user_input, ai_response)
                    
                    # Send AI response back
                    await websocket_manager.send_message(session_id, {
                        "type": "ai_response",
                        "message": ai_response,
                        "timestamp": datetime.utcnow().isoformat()
                    })
            
            elif message_data.get("type") == "audio_data":
                # Handle audio data (placeholder for future voice processing)
                await websocket_manager.send_message(session_id, {
                    "type": "audio_received",
                    "status": "processing"
                })
            
    except WebSocketDisconnect:
        websocket_manager.disconnect(session_id)
    except Exception as e:
        logger.error(f"WebSocket error for session {session_id}: {str(e)}")
        websocket_manager.disconnect(session_id)