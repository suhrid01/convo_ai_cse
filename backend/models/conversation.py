from pydantic import BaseModel, Field
from typing import Dict, List, Optional, Any
from datetime import datetime

class ConversationEntry(BaseModel):
    timestamp: str
    role: str  # 'user' or 'assistant'
    content: str
    metadata: Dict[str, Any] = Field(default_factory=dict)

class ConversationContext(BaseModel):
    session_id: str
    user_id: str
    conversation_history: List[ConversationEntry] = Field(default_factory=list)
    customer_profile: Dict[str, Any] = Field(default_factory=dict)
    session_metadata: Dict[str, Any] = Field(default_factory=dict)