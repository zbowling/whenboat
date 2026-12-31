// The one place the Worker sends email: Cloudflare Email Service through the
// Workers `send_email` binding (env.EMAIL; no API key). Swap the provider
// here and nowhere else. A missing binding or a failed send is reported as
// `false`, never thrown: the sign-up is already stored, and the welcome can
// be resent later (site/scripts/beta-retry-welcomes.mjs).
// Rules: docs/marketing/beta-signup.md.
import type { Message } from "./message.ts";

/** The slice of the `send_email` binding this module uses (Workers API: `{ email, name }` addresses). */
export interface EmailBinding {
  send(message: {
    from: { email: string; name: string };
    to: string;
    subject: string;
    text: string;
    html: string;
    replyTo?: string;
    headers: Record<string, string>;
  }): Promise<{ messageId: string }>;
}

export interface Sender {
  from: string;
  fromName: string;
  replyTo?: string | undefined;
}

/** Sends one message to one person. Never logs the address. */
export async function sendOne(
  binding: EmailBinding | undefined,
  sender: Sender,
  to: string,
  message: Message,
): Promise<boolean> {
  if (!binding) return false;
  try {
    await binding.send({
      from: { email: sender.from, name: sender.fromName },
      to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      ...(sender.replyTo ? { replyTo: sender.replyTo } : {}),
      headers: message.headers,
    });
    return true;
  } catch (e) {
    // Only the provider's error code (e.g. E_SENDER_DOMAIN_NOT_CONFIGURED), never the message or address.
    const code = typeof e === "object" && e !== null && "code" in e ? String(e.code) : "error";
    console.warn(`beta welcome not sent: ${code}`);
    return false;
  }
}
