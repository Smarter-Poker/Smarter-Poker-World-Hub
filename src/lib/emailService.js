/**
 * ═══════════════════════════════════════════════════════════════════════════
 * EMAIL SERVICE — Resend Integration for Support Tickets
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { Resend } from 'resend';
import { resendApiKey, resendFrom } from './email/resendAccount.mjs';

const resend = new Resend(resendApiKey());

// [2026-12-10] Everything a player typed is escaped before it goes into the
// staff email. subject, description and the display name used to be placed in
// the HTML as typed, so a ticket could carry its own markup (a fake sign-in
// link, a tracking image) into the support inbox. Priority is one of three
// words or it is 'medium'.
const TICKET_PRIORITIES = ['low', 'medium', 'high'];
export function ticketPriority(value) {
    const word = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return TICKET_PRIORITIES.includes(word) ? word : 'medium';
}
export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#x27;');
}

/**
 * Send support ticket notification email
 */
export async function sendTicketNotification({
    ticketId,
    userId,
    userEmail,
    userName,
    subject,
    description,
    priority: rawPriority,
    conversationId
}) {
    const priority = ticketPriority(rawPriority);
    try {
        const { data, error } = await resend.emails.send({
            from: resendFrom('Live Help <support@smarter.poker>'),
            to: ['support@smarter.poker'], // Your support team email
            replyTo: userEmail,
            subject: `[${priority.toUpperCase()}] Support Ticket #${ticketId.slice(0, 8)}`,
            html: `
                <!DOCTYPE html>
                <html>
                <head>
                    <style>
                        body { font-family: 'Inter', Arial, sans-serif; background: #0a0e1a; color: #ffffff; padding: 20px; }
                        .container { max-width: 600px; margin: 0 auto; background: linear-gradient(180deg, rgba(0, 20, 45, 0.98), rgba(0, 10, 30, 0.99)); border: 1px solid rgba(0, 212, 255, 0.3); border-radius: 12px; padding: 30px; }
                        .header { border-bottom: 2px solid #00d4ff; padding-bottom: 20px; margin-bottom: 20px; }
                        .header h1 { color: #00d4ff; margin: 0; font-size: 24px; }
                        .priority { display: inline-block; padding: 4px 12px; border-radius: 12px; font-size: 12px; font-weight: 600; text-transform: uppercase; }
                        .priority.high { background: #ff4444; color: white; }
                        .priority.medium { background: #ffa500; color: white; }
                        .priority.low { background: #00ff88; color: black; }
                        .field { margin-bottom: 15px; }
                        .label { color: rgba(255, 255, 255, 0.6); font-size: 12px; text-transform: uppercase; margin-bottom: 5px; }
                        .value { color: #ffffff; font-size: 14px; }
                        .description { background: rgba(0, 212, 255, 0.1); border: 1px solid rgba(0, 212, 255, 0.2); border-radius: 8px; padding: 15px; margin-top: 20px; }
                        .footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid rgba(0, 212, 255, 0.2); font-size: 12px; color: rgba(255, 255, 255, 0.6); }
                        a { color: #00d4ff; text-decoration: none; }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <div class="header">
                            <h1>🎫 New Support Ticket</h1>
                            <span class="priority ${priority}">${priority}</span>
                        </div>
                        
                        <div class="field">
                            <div class="label">Ticket ID</div>
                            <div class="value"><code>${escapeHtml(ticketId)}</code></div>
                        </div>
                        
                        <div class="field">
                            <div class="label">User</div>
                            <div class="value">${escapeHtml(userName)} (${escapeHtml(userEmail)})</div>
                        </div>
                        
                        <div class="field">
                            <div class="label">User ID</div>
                            <div class="value"><code>${escapeHtml(userId)}</code></div>
                        </div>
                        
                        <div class="field">
                            <div class="label">Subject</div>
                            <div class="value"><strong>${escapeHtml(subject)}</strong></div>
                        </div>
                        
                        <div class="description">
                            <div class="label">Description</div>
                            <div class="value">${escapeHtml(description).replace(/\n/g, '<br>')}</div>
                        </div>
                        
                        <div class="footer">
                            <p>
                                <!-- AEO phase 3 (2026-09-18): these were links to
                                     /admin/support-tickets/<id> and /admin/live-help/<id>.
                                     Neither route exists: pages/admin holds seven health and
                                     tooling pages and no ticket or conversation surface, so
                                     both answered 404 on every support email ever sent. The
                                     identifiers are kept as text, which is what staff can
                                     actually search on; make them links again in the change
                                     that builds those pages. -->
                                Ticket <strong>${escapeHtml(ticketId)}</strong>${conversationId ? ` &middot; Conversation <strong>${escapeHtml(conversationId)}</strong>` : ''}
                            </p>
                            <p>This ticket was created via the Live Help system at ${new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' })} CST</p>
                        </div>
                    </div>
                </body>
                </html>
            `,
        });

        if (error) {
            console.warn('[EmailService] Failed to send ticket notification:', error);
            throw error;
        }

        console.debug('[EmailService] Ticket notification sent:', data);
        return data;

    } catch (error) {
        console.warn('[EmailService] Error sending email:', error);
        throw error;
    }
}

/**
 * Send ticket status update email to user
 */
export async function sendTicketStatusUpdate({
    userEmail,
    userName,
    ticketId,
    subject,
    status,
    responseMessage
}) {
    try {
        const { data, error } = await resend.emails.send({
            from: resendFrom('Live Help <support@smarter.poker>'),
            to: [userEmail],
            subject: `Support Ticket Update: ${subject}`,
            html: `
                <!DOCTYPE html>
                <html>
                <head>
                    <style>
                        body { font-family: 'Inter', Arial, sans-serif; background: #0a0e1a; color: #ffffff; padding: 20px; }
                        .container { max-width: 600px; margin: 0 auto; background: linear-gradient(180deg, rgba(0, 20, 45, 0.98), rgba(0, 10, 30, 0.99)); border: 1px solid rgba(0, 212, 255, 0.3); border-radius: 12px; padding: 30px; }
                        .header { border-bottom: 2px solid #00d4ff; padding-bottom: 20px; margin-bottom: 20px; }
                        .header h1 { color: #00d4ff; margin: 0; font-size: 24px; }
                        .status { display: inline-block; padding: 4px 12px; border-radius: 12px; font-size: 12px; font-weight: 600; text-transform: uppercase; background: #00ff88; color: black; }
                        .message { background: rgba(0, 212, 255, 0.1); border: 1px solid rgba(0, 212, 255, 0.2); border-radius: 8px; padding: 15px; margin-top: 20px; }
                        .footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid rgba(0, 212, 255, 0.2); font-size: 12px; color: rgba(255, 255, 255, 0.6); }
                        a { color: #00d4ff; text-decoration: none; }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <div class="header">
                            <h1>📬 Support Ticket Update</h1>
                            <span class="status">${escapeHtml(status)}</span>
                        </div>
                        
                        <p>Hi ${escapeHtml(userName)},</p>
                        <p>Your Support Ticket Has Been Updated:</p>
                        
                        <p><strong>Subject:</strong> ${escapeHtml(subject)}</p>
                        <p><strong>Ticket ID:</strong> <code>${escapeHtml(String(ticketId).slice(0, 8))}</code></p>
                        
                        ${responseMessage ? `
                            <div class="message">
                                <p><strong>Response From Support Team:</strong></p>
                                <p>${escapeHtml(responseMessage).replace(/\n/g, '<br>')}</p>
                            </div>
                        ` : ''}
                        
                        <div class="footer">
                            <p><a href="https://smarter.poker/hub/help">View Your Tickets</a></p>
                            <p>Thank You For Using Smarter.Poker Live Help!</p>
                        </div>
                    </div>
                </body>
                </html>
            `,
        });

        if (error) {
            console.warn('[EmailService] Failed to send status update:', error);
            throw error;
        }

        console.debug('[EmailService] Status update sent:', data);
        return data;

    } catch (error) {
        console.warn('[EmailService] Error sending email:', error);
        throw error;
    }
}
