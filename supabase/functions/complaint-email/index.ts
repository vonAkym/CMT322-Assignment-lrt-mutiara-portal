// Supabase Edge Function: emails the ticket number to the person who just sent a complaint.
// The Report page calls it after the complaint is saved, with { ticketNo, email }. It answers { sent: true }, or
// { sent: false, reason } where reason is 'invalid', 'refused' (see claim_complaint_email), 'not_set_up' or 'failed'.
//
// Secrets (Supabase dashboard, Edge Functions, Secrets; never in this repository):
//   GMAIL_USER          the project Gmail address
//   GMAIL_APP_PASSWORD  an app password of that account
// Deployed with "Verify JWT" off, because visitors without an account use it too. What protects it is the database
// function claim_complaint_email: only a complaint sent in the last 15 minutes, once each, with hourly and daily limits.
import { createClient } from '@supabase/supabase-js';
import nodemailer from 'nodemailer';
import { complaintEmail, isEmail } from './message.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

// The key that may call claim_complaint_email. Supabase gives it to every function by itself.
function secretKey() {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  return (keys && JSON.parse(keys).default) || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return answer({ sent: false, reason: 'invalid' }, 405);

  const body = await req.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  const ticketNo = typeof body?.ticketNo === 'string' ? body.ticketNo : '';
  if (!isEmail(email) || !ticketNo || ticketNo.length > 40) return answer({ sent: false, reason: 'invalid' }, 400);

  const user = Deno.env.get('GMAIL_USER');
  // Google shows app passwords in groups of four; the spaces are not part of the password.
  const pass = Deno.env.get('GMAIL_APP_PASSWORD')?.replace(/\s/g, '');
  if (!user || !pass) return answer({ sent: false, reason: 'not_set_up' });

  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), { auth: { persistSession: false } });
    const { data: ticket, error } = await db.rpc('claim_complaint_email', { p_ticket_no: ticketNo, p_email: email });
    if (error) throw error;
    if (!ticket) return answer({ sent: false, reason: 'refused' });

    const mail = nodemailer.createTransport({
      host: Deno.env.get('SMTP_HOST') ?? 'smtp.gmail.com',
      port: Number(Deno.env.get('SMTP_PORT') ?? 465), // Supabase blocks 25 and 587
      secure: true,
      auth: { user, pass },
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    });
    await mail.sendMail({
      from: { name: 'MutiaraInfo', address: user },
      to: { name: '', address: email },
      ...complaintEmail({ ticketNo: ticket.ticket_no, category: ticket.category, createdAt: ticket.created_at }),
    });
    return answer({ sent: true });
  } catch (e) {
    // Only the error's code and message: never the visitor's address or the password.
    const err = e as { code?: string; responseCode?: number; message?: string };
    console.error('complaint-email failed', err.code, err.responseCode, String(err.message).replaceAll(email, '[address]'));
    return answer({ sent: false, reason: 'failed' });
  }
});
