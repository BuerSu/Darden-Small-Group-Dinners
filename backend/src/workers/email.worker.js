const { emailSettings, createSender } = require('../config/email');
const notifications = require('../services/notifications.service');
function startEmailWorker({ env = process.env, logger = console, schedule = setInterval, unschedule = clearInterval } = {}) {
  const settings = emailSettings(env);
  const send = settings ? createSender(settings) : null;
  let scanning = false, delivering = false, stopped = false;
  async function scan() {
    if (scanning || stopped) return;
    scanning = true;
    try { await notifications.scanDinnerChanges(); }
    catch { logger.error('Dinner change scanning failed; it will retry.'); }
    finally { scanning = false; }
  }
  async function deliver() {
    if (!send || delivering || stopped) return;
    delivering = true;
    try {
      for (let i = 0; i < 20 && !stopped; i++) if (!await notifications.deliverNext(send, settings.appUrl)) break;
    } catch { logger.error('Email queue processing failed; it will retry.'); }
    finally { delivering = false; }
  }
  // Independent loops: a slow or failing scan must not strand queued cancellation emails.
  const scanTimer = schedule(scan, 15000), deliveryTimer = schedule(deliver, 15000);
  scanTimer.unref?.(); deliveryTimer.unref?.();
  void scan(); void deliver();
  return () => { stopped = true; unschedule(scanTimer); unschedule(deliveryTimer); };
}
module.exports = { startEmailWorker };
