from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, EmailStr
import uuid
from datetime import datetime

router = APIRouter()

class GuestUserResponse(BaseModel):
    guest_id: str
    access_token: str
    expires_in: int

@router.post("/auth/guest", response_model=GuestUserResponse)
async def create_guest_session():
    """Create temporary guest session for voice support"""
    guest_id = f"guest_{uuid.uuid4().hex[:12]}"
    
    # Create simple access token for guest (in production, use proper JWT)
    access_token = f"guest_token_{uuid.uuid4().hex}"
    
    return GuestUserResponse(
        guest_id=guest_id,
        access_token=access_token,
        expires_in=1800  # 30 minutes for guests
    )

@router.get("/auth/validate")
async def validate_token():
    """Simple token validation endpoint"""
    return {"valid": True, "user_type": "guest"}