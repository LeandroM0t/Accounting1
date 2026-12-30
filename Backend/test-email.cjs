require("dotenv").config();
const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 587,
  secure: false,
  requireTLS: true,
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

transporter
  .sendMail({
    from: `"Finora" <${process.env.GMAIL_USER}>`,
    to: process.env.GMAIL_USER,
    subject: "Test from my app",
    text: "It works!",
  })
  .then(() => console.log("Email sent!"))
  .catch((err) => console.error("Failed:", err.message));