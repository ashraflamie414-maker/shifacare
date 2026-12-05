// Background jobs (advanced feature 2): queued emails and the daily sales report.
//  - Long-running server: node-cron runs them (see scheduler.start).
//  - Vercel: a daily Vercel Cron calls GET /api/v1/jobs/daily (Hobby plans allow one run per day).
//  - Admins can also run them by hand from the API.
const nodemailer = require('nodemailer');
const config = require('../config');
const { EmailJob, Order, Product, Report, User } = require('../models');

let transport;
function mailer() {
  if (!config.smtp.host) return null;
  transport ??= nodemailer.createTransport({
    host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined
  });
  return transport;
}

// Sends queued emails. Without SMTP settings they are marked "logged" (kept in the database, not delivered).
async function processEmailQueue(limit = 25) {
  const jobs = await EmailJob.find({ status: 'queued', attempts: { $lt: 3 } }).sort({ createdAt: 1 }).limit(limit);
  const out = { processed: 0, sent: 0, logged: 0, failed: 0 };
  const smtp = mailer();
  for (const job of jobs) {
    out.processed += 1;
    job.attempts += 1;
    try {
      if (smtp) {
        await smtp.sendMail({ from: config.smtp.from, to: job.to, subject: job.subject, text: job.text });
        job.status = 'sent';
        job.sentAt = new Date();
        out.sent += 1;
      } else {
        job.status = 'logged';
        out.logged += 1;
      }
    } catch (e) {
      job.error = String(e.message).slice(0, 200);
      job.status = job.attempts >= 3 ? 'failed' : 'queued';
      if (job.status === 'failed') out.failed += 1;
    }
    await job.save();
  }
  return out;
}

// Sales report for one day (default: yesterday, Cairo time is approximated with UTC day boundaries).
async function generateDailyReport(day) {
  const end = day ? new Date(`${day}T23:59:59.999Z`) : new Date(new Date().setUTCHours(0, 0, 0, 0) - 1);
  const start = new Date(end);
  start.setUTCHours(0, 0, 0, 0);
  const [agg] = await Order.aggregate([
    { $match: { createdAt: { $gte: start, $lte: end } } },
    { $group: {
      _id: null, orders: { $sum: 1 },
      sales: { $sum: { $cond: [{ $ne: ['$status', 'cancelled'] }, '$totalAmount', 0] } },
      cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } }
    } }
  ]);
  const lowStock = await Product.find({ isActive: true, stockQuantity: { $lte: 5 } }).sort({ stockQuantity: 1 }).limit(20).select('name stockQuantity seq');
  const data = {
    date: start.toISOString().slice(0, 10), orders: agg?.orders || 0, sales: agg?.sales || 0, cancelled: agg?.cancelled || 0,
    lowStock: lowStock.map((p) => ({ id: p.seq, name: p.name, stockQuantity: p.stockQuantity }))
  };
  const report = await Report.findOneAndUpdate({ type: 'daily-sales', periodStart: start }, { periodEnd: end, data }, { upsert: true, new: true });
  const admins = config.reportRecipient ? [{ email: config.reportRecipient }] : await User.find({ role: 'admin', isActive: true }).select('email');
  const text = `Shifacare daily report for ${data.date}\nOrders: ${data.orders}\nSales: ${data.sales} EGP\nCancelled: ${data.cancelled}\nLow stock: ${data.lowStock.map((p) => `${p.name} (${p.stockQuantity})`).join(', ') || 'none'}`;
  await Promise.all(admins.map((a) => EmailJob.create({ to: a.email, subject: `Daily report ${data.date}`, text, template: 'daily-report' })));
  return report;
}

async function runDaily() {
  const report = await generateDailyReport();
  const emails = await processEmailQueue(100);
  return { report: report.data, emails };
}

let timers = [];
function startScheduler() {
  const cron = require('node-cron');
  timers.push(cron.schedule('* * * * *', () => processEmailQueue().catch((e) => console.error('[jobs] email', e.message))));
  timers.push(cron.schedule('0 6 * * *', () => runDaily().catch((e) => console.error('[jobs] daily', e.message)), { timezone: config.timezone }));
  console.log('[jobs] scheduler started: email queue every minute, daily report 06:00', config.timezone);
}
const stopScheduler = () => { timers.forEach((t) => t.stop()); timers = []; };

module.exports = { processEmailQueue, generateDailyReport, runDaily, startScheduler, stopScheduler };
