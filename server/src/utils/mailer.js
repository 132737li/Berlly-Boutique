const config = require('../config');
const { deliver } = require('./transport');

const sendMail = (mail) => deliver(mail, { config });

module.exports = { sendMail };
