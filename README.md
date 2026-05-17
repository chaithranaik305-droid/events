# Eventra – Event Planning Hub

A smart, full-stack event management platform connecting hosts, admins, and users.

## 🚀 Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Set up environment variables
cp .env.example .env
# Edit .env and add your API keys

# 3. Start the server
npm start          # production
npm run dev        # development (auto-reload)
```

Open http://localhost:3000

## ⚙️ Environment Variables (.env)

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | Default: 3000 |
| `SESSION_SECRET` | Yes | Long random string for session signing |
| `GEMINI_API_KEY` | Optional | For AI chatbot (free at aistudio.google.com) |
| `ANTHROPIC_API_KEY` | Optional | Fallback AI chatbot |
| `EMAIL_HOST` / `EMAIL_USER` / `EMAIL_PASS` | Optional | SMTP for real emails; defaults to Ethereal test mode |

## 🌐 Deployment

### Render.com (Recommended)
1. Push to GitHub
2. New Web Service → connect repo
3. Build: `npm install`, Start: `npm start`
4. Add environment variables in the dashboard
5. Set `PORT` to the port Render assigns (or leave unset, Render auto-injects it)

### Railway / Fly.io
Same — set env vars, use `npm start`. The `engines` field in package.json ensures Node 18+.

### Heroku
```bash
heroku create
heroku config:set SESSION_SECRET=your-secret GEMINI_API_KEY=your-key
git push heroku main
```

## ✅ Features Fixed (v1.1)

- **QR Scanner**: Admin dashboard scanner now fully functional with camera access, ticket verification API, and scan-notification emails
- **Ticket Email**: Booking confirmation emails now include the full ticket link + QR code image — users can open/download their ticket directly from email
- **Real AI Chatbot**: Supports Gemini (primary), Anthropic Claude (fallback), and a smart keyword fallback — sends full conversation history for context-aware replies
- **Login Page About Section**: Scroll down on the login page to see the full About Eventra section with mission, how it works, and contact details
- **Contact Info**: +91 97807 69887 | +91 74834 31359 | support@eventra.io

## 📞 Contact
- **Phone**: +91 97807 69887 | +91 74834 31359
- **Email**: support@eventra.io
