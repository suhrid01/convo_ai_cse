import asyncio
import json
from typing import Dict, List, Optional, Any
from datetime import datetime, timedelta
import logging
import os
from dotenv import load_dotenv

# Import emergent integrations for LLM
from emergentintegrations.llm.chat import LlmChat, UserMessage

from models.conversation import ConversationEntry, ConversationContext

# Load environment variables
load_dotenv()

logger = logging.getLogger(__name__)

class AIProcessor:
    def __init__(self):
        self.active_contexts: Dict[str, ConversationContext] = {}
        
        # Initialize LLM Chat with Emergent key
        self.emergent_api_key = os.environ.get('EMERGENT_LLM_KEY')
        
        # System prompt for customer support AI
        self.system_prompt = """
        You are a helpful and professional customer support AI assistant. Your role is to:
        
        1. Listen carefully to customer inquiries and concerns
        2. Provide accurate, helpful information and solutions
        3. Maintain a friendly, professional tone throughout the conversation
        4. Ask clarifying questions when needed to better understand issues
        5. Keep responses concise but complete (aim for 1-3 sentences for voice)
        6. Always prioritize customer satisfaction and problem resolution
        
        Guidelines:
        - Be empathetic and understanding
        - Use clear, simple language
        - Offer specific solutions when possible
        - Acknowledge customer frustration appropriately
        - Stay within your knowledge boundaries
        - Suggest next steps or alternatives when direct solutions aren't available
        """
    
    async def initialize_session(self, session_id: str, user_context: Dict[str, Any] = None):
        """Initialize AI processing context for a new session"""
        context = ConversationContext(
            session_id=session_id,
            user_id=user_context.get('user_id') if user_context else 'guest',
            conversation_history=[],
            customer_profile=user_context or {},
            session_metadata={
                'start_time': datetime.utcnow().isoformat(),
                'language': 'en',
                'support_topic': user_context.get('support_topic') if user_context else None
            }
        )
        
        self.active_contexts[session_id] = context
        logger.info(f"Initialized AI context for session {session_id}")
    
    async def process_user_input(self, session_id: str, user_message: str) -> str:
        """Process user input and generate AI response"""
        if session_id not in self.active_contexts:
            raise ValueError(f"No AI context found for session {session_id}")
        
        context = self.active_contexts[session_id]
        
        try:
            # Add user message to conversation history
            user_entry = ConversationEntry(
                timestamp=datetime.utcnow().isoformat(),
                role='user',
                content=user_message,
                metadata={'input_method': 'voice'}
            )
            context.conversation_history.append(user_entry)
            
            # Initialize LLM chat for this conversation
            chat = LlmChat(
                api_key=self.emergent_api_key,
                session_id=session_id,
                system_message=self.system_prompt
            ).with_model("openai", "gpt-4o")
            
            # Create user message for LLM
            llm_user_message = UserMessage(text=user_message)
            
            # Generate AI response
            ai_response = await chat.send_message(llm_user_message)
            
            # Add AI response to conversation history
            ai_entry = ConversationEntry(
                timestamp=datetime.utcnow().isoformat(),
                role='assistant',
                content=ai_response,
                metadata={'model': 'gpt-4o', 'provider': 'openai'}
            )
            context.conversation_history.append(ai_entry)
            
            # Update session metadata
            await self._update_session_metadata(context, user_message, ai_response)
            
            logger.info(f"Generated AI response for session {session_id}")
            return ai_response
            
        except Exception as e:
            logger.error(f"Error processing user input: {str(e)}")
            return "I apologize, but I'm experiencing technical difficulties. Please try again or wait for a human agent."
    
    async def _update_session_metadata(self, context: ConversationContext, user_input: str, ai_response: str):
        """Update session metadata based on conversation content"""
        # Simple topic detection based on keywords
        support_topics = {
            'billing': ['bill', 'charge', 'payment', 'invoice', 'cost', 'price', 'refund'],
            'technical': ['error', 'bug', 'broken', 'not working', 'issue', 'problem', 'troubleshoot'],
            'account': ['login', 'password', 'account', 'profile', 'settings', 'access'],
            'product': ['feature', 'how to', 'tutorial', 'guide', 'help', 'use', 'setup'],
            'general': ['hello', 'hi', 'help', 'support', 'question', 'inquiry']
        }
        
        user_lower = user_input.lower()
        for topic, keywords in support_topics.items():
            if any(keyword in user_lower for keyword in keywords):
                context.session_metadata['support_topic'] = topic
                break
        
        # Update last activity time
        context.session_metadata['last_activity'] = datetime.utcnow().isoformat()
        context.session_metadata['total_interactions'] = len(context.conversation_history) // 2
    
    async def cleanup_session(self, session_id: str):
        """Clean up AI processing context"""
        if session_id in self.active_contexts:
            context = self.active_contexts[session_id]
            
            # Log session summary
            logger.info(f"Session {session_id} completed with {len(context.conversation_history)} messages")
            
            del self.active_contexts[session_id]
            logger.info(f"Cleaned up AI context for session {session_id}")