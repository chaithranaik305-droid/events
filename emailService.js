const nodemailer = require('nodemailer');

// Set up the transporter — reads from .env if configured, else falls back to Ethereal test mode
let transporter;

async function initTransporter() {
  if (transporter) return transporter;

  try {
    // ── Production Gmail (or any SMTP) ──────────────────────────────────────
    // Set EMAIL_HOST, EMAIL_PORT, EMAIL_SECURE, EMAIL_USER, EMAIL_PASS in .env
    if (process.env.EMAIL_USER && process.env.EMAIL_PASS &&
        process.env.EMAIL_USER !== 'your@gmail.com') {

      transporter = nodemailer.createTransport({
        host:   process.env.EMAIL_HOST   || 'smtp.gmail.com',
        port:   parseInt(process.env.EMAIL_PORT || '465', 10),
        secure: process.env.EMAIL_SECURE !== 'false', // true for 465
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS,   // Use a Gmail App Password, not your main password
        },
      });

      // Verify connection on first init
      await transporter.verify();
      console.log('✅ Nodemailer Transport Initialized (SMTP: ' + (process.env.EMAIL_HOST || 'smtp.gmail.com') + ')');
      return transporter;
    }

    // ── Ethereal fallback (test/dev mode — no real emails sent) ─────────────
    const testAccount = await nodemailer.createTestAccount();
    transporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
    console.log('⚠️  Nodemailer using Ethereal test mode (no real emails sent).');
    console.log('   → To send real emails, set EMAIL_USER and EMAIL_PASS in .env');
    return transporter;

  } catch (err) {
    console.error('Error setting up email transport:', err);
    transporter = null;
    throw err;
  }
}

/**
 * Sends a booking confirmation email with ticket link and QR code.
 */
async function sendBookingConfirmation(email, name, eventTitle, eventDate, qrImagePath, ticketUrl) {
  const transp = await initTransporter();

  const ticketLink = ticketUrl || '#';
  const fromAddress = process.env.EMAIL_USER
    ? '"Eventra Booking System" <' + process.env.EMAIL_USER + '>'
    : '"Eventra Booking System" <no-reply@eventra.com>';

  const mailOptions = {
    from: fromAddress,
    to: email,
    subject: '🎟️ Your Ticket for ' + eventTitle + ' — Confirmed!',
    text: 'Hello ' + (name || 'User') + ',\n\nYour ticket for \'' + eventTitle + '\' on ' + eventDate + ' has been successfully booked.\n\nView & download your ticket here:\n' + ticketLink + '\n\nPresent the QR code at the venue entrance for check-in.\n\nThank you for choosing Eventra!',
    html: `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; background: #0f172a; color: #e2e8f0; padding: 0; margin: 0; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1e293b, #0f172a); padding: 32px 40px; text-align: center; border-bottom: 2px solid #6366f1;">
          <h1 style="color: #818cf8; font-size: 2rem; margin: 0 0 4px 0; letter-spacing: 0.05em;">eventra</h1>
          <p style="color: #64748b; margin: 0; font-size: 0.85rem;">Event Planning Hub</p>
        </div>
        <div style="padding: 36px 40px; background: #1e293b;">
          <h2 style="color: #e2e8f0; margin: 0 0 8px 0; font-size: 1.4rem;">🎉 You're going to <span style="color: #818cf8;">${eventTitle}</span>!</h2>
          <p style="color: #94a3b8; margin: 0 0 24px 0;">Hello ${name || 'there'}, your ticket is confirmed and ready.</p>
          <div style="background: rgba(99,102,241,0.1); border: 1px solid rgba(99,102,241,0.3); border-radius: 12px; padding: 24px; margin-bottom: 28px;">
            <table style="width: 100%; border-collapse: collapse;">
              <tr><td style="color: #64748b; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; padding-bottom: 4px;">Event</td></tr>
              <tr><td style="color: #e2e8f0; font-size: 1.1rem; font-weight: bold; padding-bottom: 16px;">${eventTitle}</td></tr>
              <tr><td style="color: #64748b; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; padding-bottom: 4px;">Date</td></tr>
              <tr><td style="color: #e2e8f0; padding-bottom: 16px;">${eventDate}</td></tr>
              <tr><td style="color: #64748b; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; padding-bottom: 4px;">Attendee</td></tr>
              <tr><td style="color: #e2e8f0; padding-bottom: 16px;">${name || email}</td></tr>
            </table>
            ${qrImagePath ? '<div style="text-align: center; margin-top: 16px; padding-top: 16px; border-top: 1px solid rgba(99,102,241,0.2);"><p style="color: #94a3b8; font-size: 0.85rem; margin: 0 0 12px 0;">Your entry QR code — present this at the venue</p><img src="cid:ticket_qr" alt="Ticket QR Code" style="width: 180px; height: 180px; border-radius: 8px; border: 3px solid #6366f1;"/></div>' : ''}
          </div>
          <div style="text-align: center; margin-bottom: 28px;">
            <a href="${ticketLink}" style="display: inline-block; background: linear-gradient(135deg, #6366f1, #4f46e5); color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 1rem; letter-spacing: 0.02em;">
              📲 View &amp; Download Ticket
            </a>
          </div>
          <p style="color: #64748b; font-size: 0.85rem; margin: 0; line-height: 1.6;">You can also download your ticket as a PDF from the link above. Show the QR code at the entrance for quick check-in.</p>
        </div>
        <div style="background: #0f172a; padding: 20px 40px; text-align: center; border-top: 1px solid #1e293b;">
          <p style="color: #475569; font-size: 0.8rem; margin: 0 0 4px 0;">Eventra – Event Planning Hub</p>
          <p style="color: #334155; font-size: 0.75rem; margin: 0;">📞 +91 97807 69887 &nbsp;|&nbsp; +91 74834 31359</p>
        </div>
      </div>
    `
  };

  if (qrImagePath) {
    mailOptions.attachments = [
      { filename: 'ticket-qr.png', path: qrImagePath, cid: 'ticket_qr' }
    ];
  }

  try {
    const info = await transp.sendMail(mailOptions);
    console.log('✉️  Booking email sent to:', email, '| Message ID:', info.messageId);
    const previewUrl = nodemailer.getTestMessageUrl(info);
    if (previewUrl) console.log('Preview URL (Ethereal):', previewUrl);
    return previewUrl || true;
  } catch (error) {
    console.error('Failed to send booking email:', error);
    transporter = null;
    return false;
  }
}

/**
 * Sends a 1-day reminder email.
 */
async function sendEventReminder(email, name, eventTitle, eventDate) {
  const transp = await initTransporter();

  const fromAddress = process.env.EMAIL_USER
    ? '"Eventra Reminders" <' + process.env.EMAIL_USER + '>'
    : '"Eventra Reminders" <no-reply@eventra.com>';

  const mailOptions = {
    from: fromAddress,
    to: email,
    subject: 'REMINDER: ' + eventTitle + ' is tomorrow!',
    text: 'Hello ' + (name || 'User') + ',\n\nThis is a friendly reminder that your event \'' + eventTitle + '\' is happening tomorrow (' + eventDate + ').\nWe look forward to seeing you.',
    html: '<div style="font-family: sans-serif; padding: 20px; border-left: 5px solid #3b82f6;"><h2>Hello ' + (name || 'User') + ',</h2><p>This is a friendly reminder that your event <strong>' + eventTitle + '</strong> is happening tomorrow (<strong>' + eventDate + '</strong>).</p><p>Don\'t forget to have your ticket ready!</p><br/><p>See you there!</p></div>'
  };

  try {
    const info = await transp.sendMail(mailOptions);
    console.log('✉️  Reminder email sent:', info.messageId);
    return true;
  } catch (error) {
    console.error('Failed to send reminder email:', error);
    transporter = null;
    return false;
  }
}

/**
 * Sends a scan/check-in notification email.
 */
async function sendScanNotification(email, name, eventTitle, eventDate, eventLocation) {
  const transp = await initTransporter();

  const fromAddress = process.env.EMAIL_USER
    ? '"Eventra Security" <' + process.env.EMAIL_USER + '>'
    : '"Eventra Security" <no-reply@eventra.com>';

  const mailOptions = {
    from: fromAddress,
    to: email,
    subject: 'Ticket Verified: ' + eventTitle,
    text: 'Hello ' + (name || 'User') + ',\n\nYour ticket for \'' + eventTitle + '\' has just been successfully verified at the entrance.\n\nEnjoy the event!',
    html: '<div style="font-family: sans-serif; padding: 20px;"><h2>Hello ' + (name || 'User') + ',</h2><p>Your ticket for <strong>' + eventTitle + '</strong> has just been successfully verified at the entrance.</p><p><strong>Location:</strong> ' + (eventLocation || 'Online') + '</p><p><strong>Time:</strong> ' + new Date().toLocaleString() + '</p><br/><p>We hope you have a fantastic time!</p><hr /><p><em>Thank you for choosing Eventra!</em></p></div>'
  };

  try {
    const info = await transp.sendMail(mailOptions);
    console.log('✉️  Scan notification email sent:', info.messageId);
    const previewUrl = nodemailer.getTestMessageUrl(info);
    if (previewUrl) console.log('Preview URL (Ethereal):', previewUrl);
    return previewUrl || true;
  } catch (error) {
    console.error('Failed to send scan notification email:', error);
    transporter = null;
    return false;
  }
}

module.exports = {
  sendBookingConfirmation,
  sendEventReminder,
  sendScanNotification
};
