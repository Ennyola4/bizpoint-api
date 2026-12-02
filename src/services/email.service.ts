
import { resend, EMAIL_FROM } from "../config/email.js";

interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
}

export async function sendEmail({
  to,
  subject,
  html,
}: SendEmailInput) {
  const { data, error } = await resend.emails.send({
    from: EMAIL_FROM,
    to,
    subject,
    html,
  });

  if (error) {
    console.error("Email sending failed:", error);
    throw new Error("Unable to send email");
  }

  return data;
}
