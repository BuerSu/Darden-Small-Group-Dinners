const nodemailer = require('nodemailer');
function emailSettings(env = process.env) {
  if (env.EMAIL_ENABLED !== 'true') return null;
  if (!env.SMTP_HOST || !env.EMAIL_FROM || !env.PUBLIC_APP_URL) throw new Error('Set SMTP_HOST, EMAIL_FROM and PUBLIC_APP_URL to enable email.');
  const port = Number(env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('SMTP_PORT must be 1–65535.');
  const url = new URL(env.PUBLIC_APP_URL);
  if (!['http:', 'https:'].includes(url.protocol) || (env.NODE_ENV === 'production' && url.protocol !== 'https:')) throw new Error('PUBLIC_APP_URL must be HTTPS in production.');
  if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASSWORD)) throw new Error('Set both SMTP_USER and SMTP_PASSWORD.');
  const allowPlaintext = env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1', '::1'].includes(env.SMTP_HOST) && env.SMTP_LOCAL_TEST === 'true';
  return { appUrl: url.origin, from: env.EMAIL_FROM, transport: {
    host: env.SMTP_HOST, port, secure: port === 465, requireTLS: !allowPlaintext && port !== 465,
    ...(allowPlaintext ? { ignoreTLS: true } : {}),
    ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } } : {}),
    tls: { rejectUnauthorized: true }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
    disableFileAccess: true, disableUrlAccess: true
  } };
}
function createSender(settings) {
  const transport = nodemailer.createTransport(settings.transport);
  return async message => {
    const info = await transport.sendMail({ ...message, from: settings.from });
    if (!info.accepted?.length) throw new Error('SMTP did not accept the recipient.');
  };
}
module.exports = { emailSettings, createSender };
