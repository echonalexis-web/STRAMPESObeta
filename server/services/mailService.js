/**
 * mailService — outbound email.
 *
 * Transport is Gmail SMTP via nodemailer. It is *optional*: until the SMTP
 * env vars are set, every send is a no-op that logs the message (and the
 * important links) to the server console so the "email" flows stay testable
 * end to end.
 *
 * Enable it by setting, in server/.env:
 *   SMTP_HOST=smtp.gmail.com      (or SMTP_SERVICE=gmail)
 *   SMTP_PORT=465
 *   SMTP_SECURE=true
 *   SMTP_USER=you@gmail.com
 *   SMTP_PASS=<16-char Google App Password>   (NOT your normal password)
 *   MAIL_FROM=STRAM PESO <you@gmail.com>
 *
 * Swapping to a different provider later means changing only buildTransporter().
 */

const nodemailer = require("nodemailer");
const dnsPromises = require("dns").promises;

const FROM = process.env.MAIL_FROM || "STRAM PESO <no-reply@strampeso.local>";
const BRAND = "STRAM PESO";
const GREEN = "#16a34a";

const isEmailConfigured = () =>
  Boolean((process.env.SMTP_HOST || process.env.SMTP_SERVICE) && process.env.SMTP_USER && process.env.SMTP_PASS);

const WELL_KNOWN_HOSTS = { gmail: "smtp.gmail.com" };

/**
 * Resolve a literal IPv4 address for `hostname`, or null if that fails.
 * Several hosts (Render included) have no outbound IPv6 route, but
 * nodemailer does its own DNS resolution and can still pick an AAAA record
 * for the hostname, failing with ENETUNREACH — nodemailer's `family` option
 * does not prevent this (it's not read by the underlying smtp-connection
 * resolver). Connecting to a pre-resolved IPv4 literal instead sidesteps
 * nodemailer's resolver entirely; `tls.servername` below keeps TLS
 * certificate validation working against the real hostname.
 */
const resolveIPv4 = async (hostname) => {
  try {
    const addresses = await dnsPromises.resolve4(hostname);
    return addresses[0] || null;
  } catch {
    return null;
  }
};

let _transporter = null;
let _building = null;
const buildTransporter = () => {
  if (_transporter) return Promise.resolve(_transporter);
  if (!isEmailConfigured()) return Promise.resolve(null);
  if (_building) return _building;

  _building = (async () => {
    const hostname = process.env.SMTP_HOST || WELL_KNOWN_HOSTS[process.env.SMTP_SERVICE] || "smtp.gmail.com";
    const port = Number(process.env.SMTP_PORT) || 465;
    const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465;
    const ipv4 = await resolveIPv4(hostname);

    _transporter = nodemailer.createTransport({
      host: ipv4 || hostname,
      port,
      secure,
      tls: { servername: hostname },
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      // A blocked/black-holed network path leaves the socket open with no
      // response, so without these the call hangs well past any caller's
      // own timeout instead of failing fast.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    return _transporter;
  })();

  return _building;
};

// Replaces every occurrence of each secret string (a one-time link) so it never
// reaches the console fallback.
const hideSecrets = (text, secrets) =>
  (secrets || []).reduce((out, secret) => (secret ? String(out).split(secret).join("[link hidden]") : out), String(text ?? ""));

const logToConsole = ({ to, subject, text, reason = "no mail provider configured" }) => {
  const line = "─".repeat(64);
  console.log(
    `\n${line}\n📧  EMAIL NOT SENT (${reason})\n` +
      `    From:    ${FROM}\n` +
      `    To:      ${to}\n` +
      `    Subject: ${subject}\n${line}\n${text}\n${line}\n`
  );
};

// Minimal, inline-styled HTML shell — email clients ignore <style> blocks and
// external CSS, so everything is on the element.
const renderEmail = ({ heading, paragraphs = [], button, footnote, alert }) => {
  // Optional red warning band across the top of the card (e.g. account
  // suspended/banned). `alert` is a server-known string, never user input.
  const alertBanner = alert
    ? `<tr><td style="background:#b42318;color:#ffffff;border-radius:16px 16px 0 0;padding:14px 28px;font-weight:800;font-size:14px;letter-spacing:.08em;text-transform:uppercase;">
         &#9888;&#65039; ${alert}
       </td></tr>`
    : "";
  const cardRadius = alert ? "0 0 16px 16px" : "16px";
  const body = paragraphs
    .map((p) => `<p style="margin:0 0 14px;color:#334155;font-size:15px;line-height:1.6;">${p}</p>`)
    .join("");
  const cta = button
    ? `<p style="margin:24px 0;">
         <a href="${button.url}" style="background:${GREEN};color:#ffffff;text-decoration:none;
            padding:12px 22px;border-radius:10px;font-weight:700;font-size:15px;display:inline-block;">
           ${button.label}
         </a>
       </p>
       <p style="margin:0 0 14px;color:#64748b;font-size:13px;line-height:1.6;word-break:break-all;">
         If the button doesn't work, paste this link into your browser:<br>${button.url}
       </p>`
    : "";
  const foot = footnote
    ? `<p style="margin:18px 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">${footnote}</p>`
    : "";

  return `<!doctype html>
<html><body style="margin:0;background:#f0fdf4;padding:24px;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;">
    <tr><td style="padding:8px 4px 16px;font-weight:800;font-size:18px;color:${GREEN};letter-spacing:.02em;">${BRAND}</td></tr>
    ${alertBanner}
    <tr><td style="background:#ffffff;border:1px solid ${alert ? "#fecaca" : "#dcfce7"};border-radius:${cardRadius};padding:28px;">
      <h1 style="margin:0 0 16px;font-size:19px;color:#0f172a;">${heading}</h1>
      ${body}${cta}${foot}
    </td></tr>
    <tr><td style="padding:16px 4px;color:#94a3b8;font-size:12px;">
      Public Employment Service Office — Lalawigan ng Marinduque
    </td></tr>
  </table>
</body></html>`;
};

/**
 * Send one email. Falls back to a console log when no transport is configured
 * or when the transport throws, so callers never need a try/catch of their own.
 * @returns {Promise<{delivered:boolean, channel:string}>}
 */
const sendMail = async ({ to, subject, text, html, redact = [] }) => {
  // An email-less (username-only) account has no address; never hand an empty
  // recipient to the transport or the console fallback.
  if (!to || !String(to).trim()) return { delivered: false, channel: "skipped" };
  const transporter = await buildTransporter();
  // `redact`: secret strings (a one-time link) that must not appear in any log line.
  // Backstop: any token=/code= query value is masked even if a sender forgot
  // to list its link in `redact`.
  const logText = hideSecrets(text, redact).replace(/([?&](?:token|code)=)[^&\s]+/gi, "$1[hidden]");
  if (!transporter) {
    logToConsole({ to, subject, text: logText });
    return { delivered: false, channel: "console" };
  }
  try {
    await transporter.sendMail({ from: FROM, to, subject, text, html });
    return { delivered: true, channel: "smtp" };
  } catch (err) {
    logToConsole({ to, subject, text: logText, reason: `SMTP send failed: ${hideSecrets(err.message, redact)}` });
    return { delivered: false, channel: "error" };
  }
};

/* ------------------------------------------------------------------ */
/* Password reset                                                      */
/* ------------------------------------------------------------------ */

const sendPasswordResetEmail = async ({ to, name, resetUrl, expiresMinutes = 30 }) => {
  const subject = "Reset your STRAM PESO password";
  const text =
    `Hi ${name || "there"},\n\n` +
    `We received a request to reset the password for this account.\n` +
    `Open the link below to choose a new password. It expires in ${expiresMinutes} minutes.\n\n` +
    `${resetUrl}\n\n` +
    `If you didn't request this, you can ignore this email — your password stays the same.`;
  const html = renderEmail({
    heading: "Reset your password",
    paragraphs: [
      `Hi ${name || "there"},`,
      `We received a request to reset the password for this account. Choose a new password using the button below — the link expires in <strong>${expiresMinutes} minutes</strong>.`,
    ],
    button: { url: resetUrl, label: "Choose a new password" },
    footnote: "If you didn't request this, you can ignore this email — your password stays the same.",
  });
  return sendMail({ to, subject, text, html, redact: [resetUrl] });
};

/**
 * Security notice sent to the account's own address after the password changes
 * (via reset or an in-account change).
 */
const sendPasswordChangedEmail = async ({ to, name }) => {
  const subject = "Your STRAM PESO password was changed";
  const text =
    `Hi ${name || "there"},\n\n` +
    `The password for your STRAM PESO account was just changed.\n\n` +
    `If this was you, no action is needed. If it wasn't, reset your password immediately ` +
    `and contact the PESO office.`;
  const html = renderEmail({
    heading: "Your password was changed",
    paragraphs: [
      `Hi ${name || "there"},`,
      `The password for your ${BRAND} account was just changed.`,
      `If this was you, no action is needed. <strong>If it wasn't</strong>, reset your password immediately and contact the PESO office.`,
    ],
  });
  return sendMail({ to, subject, text, html });
};

/**
 * Security notice sent after a Google-only account (no prior local password)
 * adds one from Settings → Security. Distinct from sendPasswordChangedEmail
 * ("changed") because nothing is being replaced here — flagging the
 * distinction matters because this email is also the first clue for the
 * account's real owner if someone else added a password without their
 * knowledge after hijacking a live Google session.
 */
const sendPasswordAddedEmail = async ({ to, name }) => {
  const subject = "A password was added to your STRAM PESO account";
  const text =
    `Hi ${name || "there"},\n\n` +
    `A password was just added to your STRAM PESO account, which previously only signed in ` +
    `through Google. You can now sign in with either your email and this password, or ` +
    `"Continue with Google".\n\n` +
    `If this was you, no action is needed. If it wasn't, reset your password immediately ` +
    `and contact the PESO office.`;
  const html = renderEmail({
    heading: "A password was added to your account",
    paragraphs: [
      `Hi ${name || "there"},`,
      `A password was just added to your ${BRAND} account, which previously only signed in through Google. You can now sign in with either your email and this password, or "Continue with Google".`,
      `If this was you, no action is needed. <strong>If it wasn't</strong>, reset your password immediately and contact the PESO office.`,
    ],
  });
  return sendMail({ to, subject, text, html });
};

/* ------------------------------------------------------------------ */
/* Email verification (registration)                                  */
/* ------------------------------------------------------------------ */

const sendEmailVerification = async ({ to, name, verifyUrl, expiresHours = 24 }) => {
  const subject = "Verify your STRAM PESO email address";
  const text =
    `Hi ${name || "there"},\n\n` +
    `Thanks for registering with STRAM PESO. Open the link below to verify this email address. ` +
    `It expires in ${expiresHours} hours.\n\n` +
    `${verifyUrl}\n\n` +
    `If you didn't create this account, you can ignore this email.`;
  const html = renderEmail({
    heading: "Verify your email address",
    paragraphs: [
      `Hi ${name || "there"},`,
      `Thanks for registering with ${BRAND}. Confirm this is your email address using the button below — the link expires in <strong>${expiresHours} hours</strong>.`,
    ],
    button: { url: verifyUrl, label: "Verify my email" },
    footnote: "If you didn't create this account, you can ignore this email.",
  });
  return sendMail({ to, subject, text, html, redact: [verifyUrl] });
};

/* ------------------------------------------------------------------ */
/* Six-digit code to add an email (username-only accounts)              */
/* ------------------------------------------------------------------ */

/** Sent to the address being added. The code is shown, never logged. */
const sendEmailCode = async ({ to, name, code, expiresMinutes = 10 }) => {
  const subject = "Your STRAM PESO verification code";
  const text =
    `Hi ${name || "there"},\n\n` +
    `Your STRAM PESO verification code is: ${code}\n\n` +
    `It expires in ${expiresMinutes} minutes. Enter it in the app to add this email address to your account.\n\n` +
    `If you did not request this, ignore this email. Nobody can use this code without your account password.`;
  const html = renderEmail({
    heading: "Your verification code",
    paragraphs: [
      `Hi ${name || "there"},`,
      `Use this code to add this email address to your ${BRAND} account. It expires in <strong>${expiresMinutes} minutes</strong>.`,
      `<span style="display:inline-block;font-size:28px;font-weight:800;letter-spacing:.3em;color:#0f172a;">${code}</span>`,
    ],
    footnote: "If you did not request this, ignore this email.",
  });
  return sendMail({ to, subject, text, html, redact: [String(code)] });
};

/** Username reminder, sent only to a verified email on file. */
const sendUsernameReminder = async ({ to, name, username }) => {
  const subject = "Your STRAM PESO username";
  const text =
    `Hi ${name || "there"},\n\n` +
    `You asked for the username on your STRAM PESO account. It is: ${username}\n\n` +
    `If you did not ask for this, you can ignore this email. Your password was not changed.`;
  const html = renderEmail({
    heading: "Your username",
    paragraphs: [
      `Hi ${name || "there"},`,
      `The username on your ${BRAND} account is:`,
      `<strong style="font-size:20px;">${username}</strong>`,
    ],
    footnote: "If you did not ask for this, ignore this email. Your password was not changed.",
  });
  return sendMail({ to, subject, text, html });
};

/* ------------------------------------------------------------------ */
/* Email change                                                        */
/* ------------------------------------------------------------------ */

/** Verification link — sent to the NEW address. */
const sendEmailChangeVerification = async ({ to, name, verifyUrl, expiresMinutes = 30 }) => {
  const subject = "Confirm your new STRAM PESO email address";
  const text =
    `Hi ${name || "there"},\n\n` +
    `You asked to change the email address on your STRAM PESO account to this one.\n` +
    `Open the link below to confirm. It expires in ${expiresMinutes} minutes.\n\n` +
    `${verifyUrl}\n\n` +
    `If you didn't request this, you can ignore this email.`;
  const html = renderEmail({
    heading: "Confirm your new email address",
    paragraphs: [
      `Hi ${name || "there"},`,
      `You asked to change the email address on your ${BRAND} account to this one. Confirm using the button below — the link expires in <strong>${expiresMinutes} minutes</strong>.`,
    ],
    button: { url: verifyUrl, label: "Confirm this email address" },
    footnote: "If you didn't request this, you can ignore this email.",
  });
  return sendMail({ to, subject, text, html, redact: [verifyUrl] });
};

/**
 * Security notice — sent to the OLD (current) address when an email change is
 * requested, and again when it completes.
 */
const sendEmailChangeAlert = async ({ to, name, newEmail, completed = false }) => {
  const subject = completed
    ? "Your STRAM PESO email address was changed"
    : "An email change was requested on your STRAM PESO account";
  const text = completed
    ? `Hi ${name || "there"},\n\n` +
      `The email address on your STRAM PESO account was changed to ${newEmail}. ` +
      `You'll sign in with the new address from now on.\n\n` +
      `If this wasn't you, contact the PESO office immediately.`
    : `Hi ${name || "there"},\n\n` +
      `Someone requested changing the email address on your STRAM PESO account to ${newEmail}. ` +
      `The change only takes effect after that new address is confirmed.\n\n` +
      `If this wasn't you, change your password now and contact the PESO office.`;
  const html = renderEmail({
    heading: completed ? "Your email address was changed" : "An email change was requested",
    paragraphs: completed
      ? [
          `Hi ${name || "there"},`,
          `The email address on your ${BRAND} account was changed to <strong>${newEmail}</strong>. You'll sign in with the new address from now on.`,
          `If this wasn't you, contact the PESO office immediately.`,
        ]
      : [
          `Hi ${name || "there"},`,
          `Someone requested changing the email address on your ${BRAND} account to <strong>${newEmail}</strong>. The change only takes effect after that new address is confirmed.`,
          `If this wasn't you, change your password now and contact the PESO office.`,
        ],
  });
  return sendMail({ to, subject, text, html });
};

/* ------------------------------------------------------------------ */
/* Account recovery: recovery email                                    */
/* ------------------------------------------------------------------ */

const sendRecoveryEmailVerification = async ({ to, name, verifyUrl, expiresMinutes = 30 }) => {
  const subject = "Confirm your STRAM PESO recovery email";
  const text =
    `Hi ${name || "there"},\n\n` +
    `You added this address as the recovery email for your STRAM PESO account. ` +
    `Open the link below to confirm it. It expires in ${expiresMinutes} minutes.\n\n` +
    `${verifyUrl}\n\n` +
    `A recovery email is a second way to reset your password if you ever lose access to ` +
    `your regular sign-in email. If you didn't request this, you can ignore it.`;
  const html = renderEmail({
    heading: "Confirm your recovery email",
    paragraphs: [
      `Hi ${name || "there"},`,
      `You added this address as the recovery email for your ${BRAND} account. Confirm it using the button below — the link expires in <strong>${expiresMinutes} minutes</strong>.`,
      `A recovery email is a second way to reset your password if you ever lose access to your regular sign-in email.`,
    ],
    button: { url: verifyUrl, label: "Confirm this recovery email" },
    footnote: "If you didn't request this, you can ignore this email.",
  });
  return sendMail({ to, subject, text, html, redact: [verifyUrl] });
};

/**
 * Security notice — always sent to the account's PRIMARY address (never
 * the recovery address itself) whenever the recovery email is added,
 * replaced, or removed. Catches a hijacked session quietly pointing
 * recovery at an attacker-controlled inbox — the one place this can't be
 * silently steered away from is the owner's own primary mail.
 */
const sendRecoveryEmailAlert = async ({ to, name, recoveryEmail, action }) => {
  const actionText = { added: "added", replaced: "changed", removed: "removed" }[action] || "changed";
  const subject = `A recovery email was ${actionText} on your STRAM PESO account`;
  const text =
    `Hi ${name || "there"},\n\n` +
    `The recovery email on your STRAM PESO account was ${actionText}` +
    `${recoveryEmail ? ` to ${recoveryEmail}` : ""}.\n\n` +
    `If this was you, no action is needed. If it wasn't, change your password now and contact the PESO office.`;
  const html = renderEmail({
    heading: `A recovery email was ${actionText}`,
    paragraphs: [
      `Hi ${name || "there"},`,
      `The recovery email on your ${BRAND} account was ${actionText}${recoveryEmail ? ` to <strong>${recoveryEmail}</strong>` : ""}.`,
      `If this was you, no action is needed. <strong>If it wasn't</strong>, change your password now and contact the PESO office.`,
    ],
  });
  return sendMail({ to, subject, text, html });
};

/* ------------------------------------------------------------------ */
/* Account recovery: backup codes                                      */
/* ------------------------------------------------------------------ */

const sendBackupCodesGeneratedEmail = async ({ to, name, count = 10 }) => {
  const subject = "New backup codes were generated for your STRAM PESO account";
  const text =
    `Hi ${name || "there"},\n\n` +
    `${count} new backup codes were just generated for your STRAM PESO account. Any backup codes ` +
    `generated before this are no longer valid.\n\n` +
    `If this was you, no action is needed. If it wasn't, change your password now and contact the PESO office.`;
  const html = renderEmail({
    heading: "New backup codes were generated",
    paragraphs: [
      `Hi ${name || "there"},`,
      `${count} new backup codes were just generated for your ${BRAND} account. Any backup codes generated before this are no longer valid.`,
      `If this was you, no action is needed. <strong>If it wasn't</strong>, change your password now and contact the PESO office.`,
    ],
  });
  return sendMail({ to, subject, text, html });
};

/**
 * Sent the moment a backup code is redeemed — this is the single
 * highest-signal event for catching someone else recovering the account,
 * since it's the one recovery path that needs neither the password nor a
 * live Google session.
 */
const sendBackupCodeRedeemedEmail = async ({ to, name }) => {
  const subject = "A backup code was used on your STRAM PESO account";
  const text =
    `Hi ${name || "there"},\n\n` +
    `A backup code was just used to start recovering your STRAM PESO account. Every other device ` +
    `signed in has been signed out.\n\n` +
    `If this was you, continue setting your new password. If it wasn't, contact the PESO office immediately.`;
  const html = renderEmail({
    heading: "A backup code was used",
    paragraphs: [
      `Hi ${name || "there"},`,
      `A backup code was just used to start recovering your ${BRAND} account. Every other device signed in has been signed out.`,
      `If this was you, continue setting your new password. <strong>If it wasn't</strong>, contact the PESO office immediately.`,
    ],
  });
  return sendMail({ to, subject, text, html });
};

module.exports = {
  isEmailConfigured,
  sendMail,
  // Exported so emailOutboxService can render a queued notification email
  // (arbitrary heading/paragraphs/button/footnote) with the same shell as
  // every template below, instead of this file needing a template per
  // notification type.
  renderEmail,
  sendPasswordResetEmail,
  sendPasswordChangedEmail,
  sendPasswordAddedEmail,
  sendEmailVerification,
  sendEmailCode,
  sendUsernameReminder,
  sendEmailChangeVerification,
  sendEmailChangeAlert,
  sendRecoveryEmailVerification,
  sendRecoveryEmailAlert,
  sendBackupCodesGeneratedEmail,
  sendBackupCodeRedeemedEmail,
};
