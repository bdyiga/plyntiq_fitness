export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/**
 * Local development only: prints messages (including sign-in links) to the
 * Wrangler console. Never used when ENVIRONMENT is "production".
 */
export class ConsoleMailer implements Mailer {
  async send({ to, subject, text }: MailMessage) {
    console.info(`[dev-mail] to=${to} subject=${subject}\n${text}`);
  }
}

/** Collects messages in memory so tests can read sign-in and deletion links. */
export class MemoryMailer implements Mailer {
  readonly sent: MailMessage[] = [];
  async send(message: MailMessage) {
    this.sent.push(message);
  }
}

/**
 * Sends through Resend's HTTP API (https://resend.com). Needs the
 * RESEND_API_KEY secret and MAIL_FROM, an address on a domain verified in
 * Resend. Only the status is logged on failure: never the address or the link.
 */
export class ResendMailer implements Mailer {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {}

  async send({ to, subject, text }: MailMessage) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ from: this.from, to: [to], subject, text }),
    });
    if (!res.ok) {
      console.error(`[mail] Resend rejected a message: HTTP ${res.status}`);
      throw new Error("Email could not be sent");
    }
  }
}

/** Fails closed when no provider is configured: better than silently dropping sign-in emails. */
class UnconfiguredMailer implements Mailer {
  async send(): Promise<void> {
    throw new Error("Email delivery is not configured for this environment");
  }
}

export function mailerFor(env: Pick<Env, "ENVIRONMENT" | "RESEND_API_KEY" | "MAIL_FROM">): Mailer {
  if (env.RESEND_API_KEY && env.MAIL_FROM) return new ResendMailer(env.RESEND_API_KEY, env.MAIL_FROM);
  return env.ENVIRONMENT === "production" ? new UnconfiguredMailer() : new ConsoleMailer();
}
