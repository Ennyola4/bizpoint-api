import "dotenv/config";
import { sendEmail } from "../services/email.service.js";

async function testEmail() {
  try {
    await sendEmail({
      to: "ennyola45@gmail.com",
      subject: "BizPoint Email Test",
      html: `
        <h2>BizPoint Email Test</h2>
        <p>Your email service is working successfully.</p>
      `,
    });

    console.log("Test email sent successfully!");
  } catch (error) {
    console.error("Test email failed:", error);
  }
}

testEmail();