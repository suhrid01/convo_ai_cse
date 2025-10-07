# 🔧 Agora Voice AI Setup Guide

## Required API Credentials

To make this Agora Conversational AI Agent work with real voice communication, you need to provide the following credentials in `/app/backend/.env`:

### 1. 🎯 Agora Credentials
Get these from [Agora Console](https://console.agora.io/):

```bash
AGORA_APP_ID=your_agora_app_id_here
AGORA_CUSTOMER_ID=your_agora_customer_id_here  
AGORA_CUSTOMER_SECRET=your_agora_customer_secret_here
AGORA_APP_CERTIFICATE=your_agora_app_certificate_here
```

**Steps to get Agora credentials:**
1. Go to https://console.agora.io/
2. Create an account and new project
3. Enable "Conversational AI" service
4. Get App ID from project settings
5. Get Customer ID and Secret from account settings
6. Generate App Certificate in project settings

### 2. 🤖 OpenAI API Key
Get from [OpenAI Platform](https://platform.openai.com/):

```bash
OPENAI_API_KEY=your_openai_api_key_here
```

### 3. 🎤 ElevenLabs TTS
Get from [ElevenLabs](https://elevenlabs.io/):

```bash
ELEVENLABS_API_KEY=your_elevenlabs_api_key_here
ELEVENLABS_VOICE_ID=your_elevenlabs_voice_id_here
```

**Popular ElevenLabs Voice IDs:**
- `pNInz6obpgDQGcFmaJgB` - Adam (Male, Professional)
- `21m00Tcm4TlvDq8ikWAM` - Rachel (Female, Professional)
- `AZnzlk1XvdvUeBnXmlld` - Domi (Female, Strong)
- `EXAVITQu4vr4xnSDxMaL` - Bella (Female, Soft)

### 4. 🎭 HeyGen Avatar (Optional)
Get from [HeyGen](https://www.heygen.com/):

```bash
HEYGEN_API_KEY=your_heygen_api_key_here
HEYGEN_AVATAR_ID=your_heygen_avatar_id_here
```

## 🚀 How to Apply Credentials

1. **Edit the .env file:**
   ```bash
   nano /app/backend/.env
   ```

2. **Replace placeholder values with your actual credentials**

3. **Restart the backend:**
   ```bash
   sudo supervisorctl restart nodejs-backend
   ```

4. **Check the logs:**
   ```bash
   sudo supervisorctl tail -f nodejs-backend
   ```

## 🧪 Testing

1. **Test API endpoint:**
   ```bash
   curl http://localhost:8001/api/health
   ```

2. **Create a test session:**
   ```bash
   curl -X POST http://localhost:8001/api/sessions/create \
     -H "Content-Type: application/json" \
     -d '{"support_topic": "general"}'
   ```

## 🎯 Expected Flow

1. **User clicks "Start Voice Support"**
2. **Backend creates Agora channel and starts AI agent**
3. **Frontend joins the same channel via WebRTC**
4. **User and AI agent have real-time voice conversation**
5. **AI uses OpenAI for responses, ElevenLabs for voice**

## ⚠️ Troubleshooting

- **"Missing credentials" error:** Check .env file and restart backend
- **"Agent failed to start":** Verify Agora Conversational AI is enabled
- **"No audio":** Check browser microphone permissions
- **"Connection failed":** Verify all API keys are valid

## 💡 Tips

- Use **gpt-4o-mini** for faster responses
- Choose **professional voices** for customer support
- Enable **low-latency mode** in Agora settings
- Test with **different browsers** for compatibility

---
*Once configured, your AI voice agent will provide real-time voice support with professional TTS and intelligent responses!*