import { HttpException } from "../exceptions/http.execption.js";
import { type SendOtpEmailInput, type SendOtpEmailResult, type SmtpTransport } from "../mail/mail-client.js";
import { escapeHtml } from "../utils/app.utils.js";

export interface IMailService {
  sendOtpEmail: (input: SendOtpEmailInput) => Promise<SendOtpEmailResult>;
}

export class MailService implements IMailService {
  constructor(private readonly smtpTransport: SmtpTransport) { }

  public async sendOtpEmail({
    to,
    code,
    validForMinutes,
    title = "Verify your email",
    subject = "You Buku Uang verification code",
    message = "Enter this code in Buku Uang to verify your email address.",
  }: SendOtpEmailInput): Promise<SendOtpEmailResult> {
    if (!this.smtpTransport) {
      throw new HttpException(503, "Mail service is unavailable");
    }

    const validity = `${validForMinutes} ${validForMinutes === 1 ? "minute" : "minutes"}`;

    const html = `<!doctype html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${escapeHtml(subject)}</title>
    </head>
    <body style="margin:0; background-color:#F7F3EB; color:#0A0A0A; font-family:Arial,sans-serif;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
        style="background-color:#F7F3EB;">
        <tr>
          <td align="center" style="padding:32px 16px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
              style="max-width:520px; border:2px solid #191919; background-color:#FFFFFF;">
              <tr>
                <td style="padding:12px 24px; background-color:#DD614C; border-bottom:2px solid #191919; font-size:18px; font-weight:bold;">
                  Buku Uang
                </td>
              </tr>
              <tr>
                <td style="padding:24px;">
                  <h1 style="margin:0 0 8px; font-size:26px; line-height:32px;">
                    ${escapeHtml(title)}
                  </h1>
                  <p style="margin:0 0 24px; font-size:16px; line-height:24px;">
                    ${escapeHtml(message)}
                  </p>
                  <p style="margin:0; padding:16px 8px; border:2px solid #191919; background-color:#F7F3EB; text-align:center; font-family:'Courier New',monospace; font-size:32px; line-height:40px; font-weight:bold; letter-spacing:4px;">
                    ${escapeHtml(code)}
                  </p>
                  <p style="margin:16px 0 24px; font-size:14px; line-height:20px;">
                    This code is valid for <strong>${escapeHtml(validity)}</strong>.
                  </p>
                  <p style="margin:0; padding-top:16px; border-top:1px solid #191919; font-size:14px; line-height:20px;">
                    Keep this code private. If you didn’t request it, you can ignore this email.
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>`;

    try {
      const messageOptions = { to, subject, html, signal: AbortSignal.timeout(15_000) };
      const result = await this.smtpTransport.sendMail(messageOptions);
      return {
        messageId: result.messageId,
      }
    } catch (error) {
      throw new HttpException(503, "Mail service is unavailable");
    }
  }
}
