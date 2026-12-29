import assert from "node:assert/strict";
import { test } from "node:test";
import type { SendMailOptions } from "nodemailer";
import type { SentMessageInfo } from "nodemailer/lib/smtp-transport/index.js";
import { MailService } from "../../../src/services/mail.service.js";
import { stub } from "../helpers.js";

const input = { to: "ayu@example.test", code: "012345", validForMinutes: 5 };

test("OTP email includes the code and expiry and escapes all dynamic HTML", async () => {
  const sent: SendMailOptions[] = [];
  const service = new MailService(stub({
    sendMail: async (message: SendMailOptions) => {
      sent.push(message);
      return stub<SentMessageInfo>({ messageId: "id" });
    },
  }));
  assert.deepEqual(await service.sendOtpEmail(input), { messageId: "id" });
  assert.equal(sent[0]?.to, input.to);
  assert.match(String(sent[0]?.html), /012345/);
  assert.match(String(sent[0]?.html), /5 minutes/);

  await service.sendOtpEmail({
    ...input, title: "<title>", message: "A & B's", code: "<123>", subject: '"OTP"', validForMinutes: 1,
  });
  const html = String(sent[1]?.html);
  assert.match(html, /&lt;title&gt;/);
  assert.match(html, /A &amp; B&#39;s/);
  assert.match(html, /&lt;123&gt;/);
  assert.match(html, /&quot;OTP&quot;/);
  assert.match(html, /1 minute</);
});

test("disabled and failed SMTP both return service unavailable", async () => {
  const error = { status: 503, message: "Mail service is unavailable" };
  await assert.rejects(new MailService(null).sendOtpEmail(input), error);
  const service = new MailService(stub({ sendMail: async () => { throw new Error("SMTP failure"); } }));
  await assert.rejects(service.sendOtpEmail(input), error);
});
