require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('./database');
const cron = require('node-cron');
const emailService = require('./emailService');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const QRcode = require('qrcode');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: process.env.SESSION_SECRET || 'eventra-super-secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, maxAge: 24 * 60 * 60 * 1000 }
}));

const requireAuth = (req, res, next) => {
  if (req.session.userId) next();
  else res.status(401).json({ error: 'Unauthorized' });
};

// AUTH
app.post('/api/register', async (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password || !role)
    return res.status(400).json({ error: 'All fields are required.' });
  if (!['user', 'host', 'admin'].includes(role))
    return res.status(400).json({ error: 'Invalid role specified.' });
  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    const stmt = db.prepare('INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)');
    const info = stmt.run(name, email, hashedPassword, role);
    res.status(201).json({ message: 'Registration successful', userId: info.lastInsertRowid });
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed'))
      res.status(400).json({ error: 'Email already in use.' });
    else res.status(500).json({ error: 'Internal server error.' });
  }
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user) return res.status(401).json({ error: 'Invalid email or password.' });
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(401).json({ error: 'Invalid email or password.' });
    req.session.userId = user.id;
    req.session.role = user.role;
    req.session.name = user.name;
    req.session.email = user.email;
    res.json({ message: 'Login successful', role: user.role, name: user.name });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

app.get('/api/me', (req, res) => {
  if (req.session.userId)
    res.json({ userId: req.session.userId, role: req.session.role, name: req.session.name, email: req.session.email });
  else
    res.status(401).json({ error: 'Not logged in' });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ message: 'Logged out successfully' }));
});

// TICKET
app.post('/api/book-ticket', async (req, res) => {
  const { userEmail, userName, eventTitle, eventDate, eventId, eventLocation } = req.body;
  if (!userEmail || !eventTitle || !eventDate || !eventId)
    return res.status(400).json({ error: 'Missing required fields' });
  try {
    const ticketId = 'TKT-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substr(2, 4).toUpperCase();
    db.prepare('INSERT INTO tickets (id, user_email, user_name, event_id, event_title, event_date, event_location) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(ticketId, userEmail, userName || '', eventId, eventTitle, eventDate, eventLocation || '');

    // FIX: Use request host instead of hardcoded localhost
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const host = req.headers['x-forwarded-host'] || req.get('host') || `localhost:${PORT}`;
    const qrData = `${protocol}://${host}/ticket/${ticketId}`;

    const qrDir = path.join(__dirname, 'public', 'qrcodes');
    if (!fs.existsSync(qrDir)) fs.mkdirSync(qrDir, { recursive: true });
    const filePath = path.join(qrDir, `qr_${ticketId}.png`);
    await QRcode.toFile(filePath, qrData);

    const ticketViewUrl = `${protocol}://${host}/ticket/${ticketId}`;
    const previewUrl = await emailService.sendBookingConfirmation(userEmail, userName, eventTitle, eventDate, filePath, ticketViewUrl);
    db.prepare('INSERT INTO reminders (user_email, user_name, event_title, event_date, notified) VALUES (?, ?, ?, ?, 0)')
      .run(userEmail, userName || '', eventTitle, eventDate);

    res.status(200).json({ message: 'Ticket booking processed.', emailPreviewUrl: previewUrl, qrUrl: `/qrcodes/qr_${ticketId}.png`, ticketId });
  } catch (error) {
    console.error('Error booking ticket:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// VERIFY TICKET (for QR scanner)
app.get('/api/verify-ticket/:id', (req, res) => {
  try {
    const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(req.params.id);
    if (!ticket) return res.status(404).json({ valid: false, error: 'Ticket not found' });
    res.json({ valid: true, ticket });
  } catch (err) {
    console.error('Verify ticket error:', err);
    res.status(500).json({ valid: false, error: 'Server error' });
  }
});

app.post('/api/notify-scan', async (req, res) => {
  const { userEmail, userName, eventTitle, eventDate, eventLocation } = req.body;
  if (!userEmail) return res.status(400).json({ error: 'Missing email' });
  try {
    const previewUrl = await emailService.sendScanNotification(userEmail, userName, eventTitle, eventDate, eventLocation);
    res.status(200).json({ message: 'Notification sent', previewUrl });
  } catch (error) {
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

app.get('/ticket/:id', (req, res) => {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(req.params.id);
  if (!ticket) return res.status(404).send('<h1>Ticket Not Found</h1>');
  res.send(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Your Eventra Ticket</title><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>body{font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:white;display:flex;justify-content:center;align-items:center;min-height:100vh;margin:0}.ticket-card{background:rgba(255,255,255,.05);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:40px;text-align:center;max-width:450px;width:90%;box-shadow:0 10px 30px rgba(0,0,0,.5)}.qr-code{width:220px;height:220px;border-radius:12px;margin:25px 0;border:4px solid white}.btn{display:inline-block;padding:12px 24px;background:#6366F1;color:white;text-decoration:none;border-radius:8px;font-weight:bold;margin-top:15px}.details{text-align:left;background:rgba(0,0,0,.2);padding:15px;border-radius:8px;margin-top:20px}.details p{margin:8px 0;font-size:.95rem}</style></head><body><div class="ticket-card"><h2 style="color:#818cf8;margin-top:0">Eventra Pass</h2><p style="color:#cbd5e1;font-size:.9rem;margin-bottom:20px">Present this at the entrance</p><img class="qr-code" src="/qrcodes/qr_${ticket.id}.png" alt="QR Code"/><div class="details"><p><strong style="color:#94a3b8">Ticket ID:</strong> ${ticket.id}</p><p><strong style="color:#94a3b8">Event:</strong> ${ticket.event_title}</p><p><strong style="color:#94a3b8">Attendee:</strong> ${ticket.user_name || ticket.user_email}</p><p><strong style="color:#94a3b8">Date:</strong> ${ticket.event_date}</p><p><strong style="color:#94a3b8">Location:</strong> ${ticket.event_location || 'Online'}</p></div><a class="btn" href="/ticket/${ticket.id}/download">Download PDF</a><div style="margin-top:15px"><a href="/" style="color:#94a3b8;font-size:.85rem;text-decoration:underline">Back to Home</a></div></div></body></html>`);
});

app.get('/ticket/:id/download', (req, res) => {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(req.params.id);
  if (!ticket) return res.status(404).send('Ticket Not Found');

  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  res.setHeader('Content-disposition', `attachment; filename="Eventra_Ticket_${req.params.id}.pdf"`);
  res.setHeader('Content-type', 'application/pdf');
  doc.pipe(res);

  doc.rect(0, 0, doc.page.width, doc.page.height).fill('#0f172a');
  doc.fillColor('#818cf8').font('Helvetica-Bold').fontSize(30).text('Eventra Official Ticket', { align: 'center' });
  doc.moveDown(2);
  const boxTop = 150;
  doc.roundedRect(50, boxTop, doc.page.width - 100, 300, 10).lineWidth(2).stroke('#6366F1');
  doc.fillColor('white').fontSize(16).font('Helvetica-Bold').text(`Event: ${ticket.event_title}`, 70, boxTop + 30);
  doc.font('Helvetica').fontSize(14).fillColor('#cbd5e1');
  doc.text(`Ticket ID: ${ticket.id}`, 70, boxTop + 60);
  doc.text(`Attendee: ${ticket.user_name || ticket.user_email}`, 70, boxTop + 90);
  doc.text(`Date: ${ticket.event_date}`, 70, boxTop + 120);
  doc.text(`Location: ${ticket.event_location || 'Online'}`, 70, boxTop + 150);
  const qrPath = path.join(__dirname, 'public', 'qrcodes', `qr_${ticket.id}.png`);
  if (fs.existsSync(qrPath)) {
    const qrSize = 160;
    doc.image(qrPath, doc.page.width - 70 - qrSize, boxTop + 30, { width: qrSize, height: qrSize });
  }
  doc.moveDown(12);
  doc.fontSize(12).fillColor('#64748b').text('Please present this QR code at the entrance.', 0, boxTop + 320, { align: 'center' });
  doc.text('For support, contact support@eventra.com', { align: 'center' });
  doc.end();
});

// CRON
cron.schedule('0 * * * *', () => {
  try {
    const reminders = db.prepare('SELECT * FROM reminders WHERE notified = 0').all();
    reminders.forEach(reminder => {
      const diffHours = (new Date(reminder.event_date).getTime() - Date.now()) / (1000 * 60 * 60);
      if (diffHours > 0 && diffHours <= 24) {
        emailService.sendEventReminder(reminder.user_email, reminder.user_name, reminder.event_title, reminder.event_date);
        db.prepare('UPDATE reminders SET notified = 1 WHERE id = ?').run(reminder.id);
      }
    });
  } catch (err) { console.error('Cron error:', err); }
});

// CHAT
app.post('/api/chat', async (req, res) => {
  try {
    const { message, history } = req.body;
    if (!message) return res.status(400).json({ error: 'Message is required' });

    const systemPrompt = `You are the Eventra Chatbooth 🤖, the friendly AI assistant for Eventra – Event Planning Hub.
Eventra is a smart platform that connects event hosts, administrators, and users in one system.
You help users with: discovering and booking events, ticket issues, refunds (contact event host or support@eventra.io), payments (Google Pay & PhonePe supported), hosting events (register as 'Host'), and general platform questions.
Contact: +91 97807 69887 | +91 74834 31359 | support@eventra.io
Be warm, concise, and helpful. Keep replies under 3 sentences unless more detail is needed.`;

    // Try Gemini first
    if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here') {
      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

      // Build conversation history for Gemini
      const historyParts = (history || []).map(h => ({
        role: h.role === 'user' ? 'user' : 'model',
        parts: [{ text: h.content }]
      }));

      const chat = model.startChat({
        history: historyParts,
        systemInstruction: { role: 'system', parts: [{ text: systemPrompt }] }
      });
      const result = await chat.sendMessage(message);
      return res.json({ reply: result.response.text() });
    }

    // Try Anthropic API as real fallback
    if (process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY !== 'your_anthropic_api_key_here') {
      const messages = [];
      (history || []).forEach(h => messages.push({ role: h.role, content: h.content }));
      messages.push({ role: 'user', content: message });

      const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': process.env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model: 'claude-haiku-4-5-20251001',
          max_tokens: 400,
          system: systemPrompt,
          messages
        })
      });
      const anthropicData = await anthropicRes.json();
      if (anthropicData.content && anthropicData.content[0]) {
        return res.json({ reply: anthropicData.content[0].text });
      }
    }

    // Smart keyword fallback (no API keys configured)
    const lc = message.toLowerCase();
    let reply = "I'm the Eventra Chatbooth! How can I help you today? Ask me about events, tickets, hosting, or payments.";
    if (/\b(hello|hi|hey)\b/i.test(lc)) reply = "Hello! 👋 Welcome to Eventra. I can help you find events, manage tickets, or get started as a host. What do you need?";
    else if (/\b(ticket|booking|book|attend)\b/i.test(lc)) reply = "Your booked tickets appear in your dashboard under 'My Tickets'. Each ticket has a QR code — just show it at the entrance! 🎟️";
    else if (/\b(event|find|browse|discover)\b/i.test(lc)) reply = "Browse upcoming events in the 'Curations' section of your dashboard. You can filter by location and date!";
    else if (/\b(refund|cancel|return)\b/i.test(lc)) reply = "For cancellations or refunds, please contact the event host directly or reach us at support@eventra.io 📧";
    else if (/\b(payment|pay|gpay|phonepe|cost|price|fee)\b/i.test(lc)) reply = "We support Google Pay and PhonePe 💳. All transactions are secure and encrypted!";
    else if (/\b(host|create|organize|propose|submit)\b/i.test(lc)) reply = "Want to host an event? Register with the 'Host' role to start submitting event proposals. An admin will review and approve them! 🎪";
    else if (/\b(scan|qr|check.?in|verify)\b/i.test(lc)) reply = "Ticket scanning is available in the Admin dashboard under 'Scan Tickets'. Just point the camera at the QR code! 📷";
    else if (/\b(contact|phone|support|help|email)\b/i.test(lc)) reply = "📞 +91 97807 69887 | +91 74834 31359\n📧 support@eventra.io\nWe're happy to help!";
    else if (/\b(admin|approve|approval)\b/i.test(lc)) reply = "All events go through admin review before publishing to ensure quality. Approved events appear live on the platform! ✅";

    return res.json({ reply });
  } catch (error) {
    console.error('Chat error:', error);
    res.status(500).json({ error: 'Failed to generate response' });
  }
});

app.listen(PORT, () => {
  console.log(`✅ Eventra running at http://localhost:${PORT}`);
});
