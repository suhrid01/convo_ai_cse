from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List
from datetime import datetime
from enum import Enum

class SessionStatus(Enum):
    INITIALIZING = "initializing"
    ACTIVE = "active" 
    ENDED = "ended"
    ERROR = "error"

class SessionCreate(BaseModel):
    support_topic: Optional[str] = None
    preferred_language: str = "en"
    user_context: Optional[Dict] = None

class SessionResponse(BaseModel):
    session_id: str
    channel_name: str
    status: SessionStatus
    agora_token: str
    created_at: datetime

class VoiceSession(BaseModel):
    session_id: str
    user_id: str
    channel_name: str
    status: SessionStatus
    created_at: datetime
    ended_at: Optional[datetime] = None
    last_activity: datetime
    conversation_history: List[Dict] = Field(default_factory=list)
    
    def add_interaction(self, user_input: str, ai_response: str):
        """Add user-AI interaction to session history"""
        timestamp = datetime.utcnow().isoformat()
        
        self.conversation_history.extend([
            {
                "timestamp": timestamp,
                "role": "user", 
                "content": user_input
            },
            {
                "timestamp": timestamp,
                "role": "assistant",
                "content": ai_response
            }
        ])
        
        self.last_activity = datetime.utcnow()