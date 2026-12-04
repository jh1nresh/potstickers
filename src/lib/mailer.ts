import crypto from "crypto";
import net from "net";
import tls from "tls";
import { getDb, stmt } from "./db";
import type { EmailOutboxItem } from "./types";

export interface SendDunningEmailParams {
  projectId: string;
  dunningCaseId: string;
  eventId: string;
  toEmail: string;
  stepNumber: 1 | 2 | 3;
  subject: string;
  body: string;
}

export interface SendDunningEmailResult {
  sent: boolean;
  duplicate: boolean;
  item: EmailOutboxItem;
}

const cleanHeader = (v: string): string => v.replace(/[\r\n]+/g, " ").trim();

async function sendViaSmtp(p: {
  host: string;
  port: number;
  user?: string;
  pass?: string;
  from: string;
  to: string;
  subject: string;
  body: string;
}): Promise<string> {
  const messageId = `<ps-${crypto.randomBytes(8).toString("hex")}@${p.host}>`;
  return new Promise<string>((resolve, reject) => {
    const socket = p.port === 465 ? tls.connect({ host: p.host, port: p.port, servername: p.host }) : net.connect({ host: p.host, port: p.port });
    socket.setTimeout(8000);
    const cmds = ["EHLO potstickers.local"];
    if (p.user) cmds.push("AUTH LOGIN", Buffer.from(p.user).toString("base64"), Buffer.from(p.pass ?? "").toString("base64"));
    const safeBody = p.body.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
    cmds.push(
      `MAIL FROM:<${cleanHeader(p.from)}>`,
      `RCPT TO:<${cleanHeader(p.to)}>`,
      "DATA",
      `From: ${cleanHeader(p.from)}\r\nTo: ${cleanHeader(p.to)}\r\nSubject: ${cleanHeader(p.subject)}\r\nMessage-ID: ${messageId}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${safeBody}\r\n.`,
      "QUIT"
    );
    let step = 0;
    let buf = "";
    socket.on("timeout", () => { socket.destroy(); reject(new Error("SMTP connection timed out")); });
    socket.on("error", reject);
    socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      if (!buf.endsWith("\r\n")) return;
      const last = buf.trim().split("\r\n").at(-1) ?? "";
      if (last.length >= 4 && last[3] === "-") return;
      buf = "";
      if (Number(last.slice(0, 3)) >= 400) {
        socket.destroy();
        reject(new Error(`SMTP error: ${last}`));
        return;
      }
      if (step < cmds.length) socket.write(`${cmds[step++]}\r\n`);
      else { socket.end(); resolve(messageId); }
    });
  });
}

/**
 * Atomic idempotent dunning email delivery keyed by UNIQUE(dunning_case_id, step_number).
 * Claims the outbox slot FIRST via INSERT OR IGNORE so concurrent callers never double-send externally.
 */
export async function sendDunningEmail(params: SendDunningEmailParams): Promise<SendDunningEmailResult> {
  const db = getDb();
  const id = `mail_${crypto.randomBytes(8).toString("hex")}`;
  const now = new Date().toISOString();
  let provider: "resend" | "smtp" | "local_outbox" = "local_outbox";
  let providerMessageId = `local_${crypto.randomBytes(6).toString("hex")}`;

  const claim = stmt(
    db,
    `INSERT OR IGNORE INTO email_outbox (id, project_id, dunning_case_id, event_id, to_email, step_number, subject, body, provider, provider_message_id, status, sent_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'local_outbox', ?, 'sent', ?)`
  ).run(
    id, params.projectId, params.dunningCaseId, params.eventId, params.toEmail,
    params.stepNumber, params.subject, params.body, providerMessageId, now
  );

  if (claim.changes === 0) {
    const existing = stmt(db, "SELECT * FROM email_outbox WHERE dunning_case_id = ? AND step_number = ?").get(
      params.dunningCaseId,
      params.stepNumber
    ) as unknown as EmailOutboxItem;
    return { sent: false, duplicate: true, item: existing };
  }

  const fromEmail = process.env.DUNNING_FROM_EMAIL?.trim() || "billing@potstickers.local";
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const smtpHost = process.env.SMTP_HOST?.trim();

  if (resendKey) {
    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: fromEmail, to: [params.toEmail], subject: params.subject, text: params.body }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { id?: string };
        provider = "resend";
        providerMessageId = json.id || providerMessageId;
      }
    } catch { /* fallback to local_outbox */ }
  } else if (smtpHost) {
    try {
      providerMessageId = await sendViaSmtp({
        host: smtpHost, port: Number(process.env.SMTP_PORT || 587),
        user: process.env.SMTP_USER?.trim(), pass: process.env.SMTP_PASS,
        from: fromEmail, to: params.toEmail, subject: params.subject, body: params.body,
      });
      provider = "smtp";
    } catch { /* fallback to local_outbox */ }
  }

  if (provider !== "local_outbox") {
    stmt(db, "UPDATE email_outbox SET provider = ?, provider_message_id = ? WHERE id = ?").run(
      provider,
      providerMessageId,
      id
    );
  }

  return {
    sent: true,
    duplicate: false,
    item: {
      id, project_id: params.projectId, dunning_case_id: params.dunningCaseId, event_id: params.eventId,
      to_email: params.toEmail, step_number: params.stepNumber, subject: params.subject, body: params.body,
      provider, provider_message_id: providerMessageId, status: "sent", sent_at: now,
    },
  };
}
