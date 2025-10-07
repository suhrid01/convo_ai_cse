from fastapi import FastAPI, APIRouter
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path
from dotenv import load_dotenv

# Load environment variables
ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Starting Voice Customer Support AI Backend")
    yield
    # Shutdown
    logger.info("Shutting down Voice Customer Support AI Backend")

# Create FastAPI app
app = FastAPI(
    title="Voice Customer Support AI",
    description="Real-time voice-interactive customer support system with AI agent",
    version="1.0.0",
    lifespan=lifespan
)

# Create API router with /api prefix
api_router = APIRouter(prefix="/api")

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Basic health check
@api_router.get("/")
async def root():
    return {
        "message": "Voice Customer Support AI Backend", 
        "status": "running",
        "version": "1.0.0"
    }

@api_router.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "service": "voice-support-ai",
        "timestamp": "2024-01-01T00:00:00Z"
    }

# Import and include route modules
try:
    from routes.auth import router as auth_router
    from routes.sessions import router as sessions_router
    
    api_router.include_router(auth_router, tags=["authentication"])
    api_router.include_router(sessions_router, tags=["sessions"])
    
    logger.info("Successfully loaded all route modules")
except ImportError as e:
    logger.error(f"Failed to import routes: {str(e)}")

# Include API router
app.include_router(api_router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)