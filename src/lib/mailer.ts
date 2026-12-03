import crypto from "crypto";
import net from "net";
import tls from "tls";
import { getDb } from "./db";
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

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

/**
 * Lightweight zero-dependency SMTP delivery for self-hosted deployments.
 * Supports plain SMTP and implicit TLS (port 465) with AUTH LOGIN.
 */
async function sendViaSmtp(params: {
  host: string;
  port: number;
  user?: string;
  pass?: string;
  from: string;
  to: string;
  subject: string;
  body: string;
}): Promise<string> {
  const messageId = `<ps-${crypto.randomBytes(8).toString("hex")}@${params.host}>`;
  const useTls = params.port === 465;

  return new Promise<string>((resolve, reject) => {
    const socket = useTls
      ? tls.connect({ host: params.host, port: params.port, servername: params.host })
      : net.connect({ host: params.host, port: params.port });

    socket.setTimeout(8000);
    const commands: string[] = [`EHLO potstickers.local`];
    if (params.user) {
      commands.push("AUTH LOGIN");
      commands.push(Buffer.from(params.user).toString("base64"));
      commands.push(Buffer.from(params.pass ?? "").toString("base64"));
    }
    commands.push(`MAIL FROM:<${sanitizeHeaderValue(params.from)}>`);
    commands.push(`RCPT TO:<${sanitizeHeaderValue(params.to)}>`);
    commands.push("DATA");
    const safeBody = params.body.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
    commands.push(
      [
        `From: ${sanitizeHeaderValue(params.from)}`,
        `To: ${sanitizeHeaderValue(params.to)}`,
        `Subject: ${sanitizeHeaderValue(params.subject)}`,
        `Message-ID: ${messageId}`,
        `MIME-Version: 1.0`,
        `Content-Type: text/plain; charset=utf-8`,
        "",
        safeBody,
        ".",
      ].join("\r\n")
    );
    commands.push("QUIT");

    let step = 0;
    let buffer = "";

    socket.on("timeout", () => {
      socket.destroy();
      reject(new Error("SMTP connection timed out"));
    });
    socket.on("error", (err) => reject(err));
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      if (!buffer.endsWith("\r\n")) return;
      const lines = buffer.trim().split("\r\n");
      const lastLine = lines[lines.length - 1] ?? "";
      // Multi-line SMTP response continues if 4th char is '-'
      if (lastLine.length >= 4 && lastLine[3] === "-") return;
      buffer = "";

      const code = Number(lastLine.slice(0, 3));
      if (code >= 400) {
        socket.destroy();
        reject(new Error(`SMTP error ${code}: ${lastLine}`));
        return;
      }

      if (step < commands.length) {
        socket.write(`${commands[step]}\r\n`);
        step += 1;
      } else {
        socket.end();
        resolve(messageId);
      }
    });
  });
}

/**
 * Delivers a dunning email via Resend API or SMTP when configured, and always
 * persists to `email_outbox` for local preview + auditability.
 * Enforces strict idempotency per `(dunning_case_id, step_number)`.
 */
export async function sendDunningEmail(
  params: SendDunningEmailParams
): Promise<SendDunningEmailResult> {
  const db = getDb();

  const existing = db
    .prepare(
      "SELECT * FROM email_outbox WHERE dunning_case_id = ? AND step_number = ?"
    )
    .get(params.dunningCaseId, params.stepNumber) as EmailOutboxItem | undefined;

  if (existing) {
    return { sent: false, duplicate: true, item: existing };
  }

  let provider: "resend" | "smtp" | "local_outbox" = "local_outbox";
  let providerMessageId = `local_${crypto.randomBytes(6).toString("hex")}`;
  const fromEmail = process.env.DUNNING_FROM_EMAIL?.trim() || "billing@potstickers.local";

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const smtpHost = process.env.SMTP_HOST?.trim();

  if (resendKey) {
    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [params.toEmail],
          subject: params.subject,
          text: params.body,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { id?: string };
        provider = "resend";
        providerMessageId = json.id || providerMessageId;
      }
    } catch {
      provider = "local_outbox";
    }
  } else if (smtpHost) {
    try {
      providerMessageId = await sendViaSmtp({
        host: smtpHost,
        port: Number(process.env.SMTP_PORT || 587),
        user: process.env.SMTP_USER?.trim(),
        pass: process.env.SMTP_PASS,
        from: fromEmail,
        to: params.toEmail,
        subject: params.subject,
        body: params.body,
      });
      provider = "smtp";
    } catch {
      provider = "local_outbox";
    }
  }

  const id = `mail_${crypto.randomBytes(8).toString("hex")}`;
  const now = new Date().toISOString();

  try {
    db.prepare(
      `INSERT INTO email_outbox (
        id, project_id, dunning_case_id, event_id, to_email, step_number,
        subject, body, provider, provider_message_id, status, sent_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?)`
    ).run(
      id,
      params.projectId,
      params.dunningCaseId,
      params.eventId,
      params.toEmail,
      params.stepNumber,
      params.subject,
      params.body,
      provider,
      providerMessageId,
      now
    );
  } catch {
    const raced = db
      .prepare(
        "SELECT * FROM email_outbox WHERE dunning_case_id = ? AND step_number = ?"
      )
      .get(params.dunningCaseId, params.stepNumber) as unknown as EmailOutboxItem;
    return { sent: false, duplicate: true, item: raced };
  }

  const item = db
    .prepare("SELECT * FROM email_outbox WHERE id = ?")
    .get(id) as unknown as EmailOutboxItem;
  return { sent: true, duplicate: false, item };
}
