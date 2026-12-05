// In-app notification + queued email in one call. Email is sent later by the background job.
const { Notification, EmailJob, User } = require('../models');

async function notifyUser(userId, message, { orderId, email } = {}) {
  await Notification.create({ userId, message, orderId });
  if (email) {
    const user = await User.findById(userId).select('email');
    if (user) await EmailJob.create({ to: user.email, subject: email.subject, text: email.text || message, template: email.template });
  }
}
module.exports = { notifyUser };
