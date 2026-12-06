import nodemailer from "nodemailer";

const PERSONAL_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.uk",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "aol.com",
  "icloud.com",
]);

export interface EmailIntegrationStatus {
  configured: boolean;
  missingEnvVars: string[];
  senderAddress: string | null;
  reason?: string;
}

export function getEmailIntegrationStatus(): EmailIntegrationStatus {
  const missingEnvVars: string[] = [];
  if (!process.env.SMTP_HOST?.trim()) missingEnvVars.push("SMTP_HOST");
  if (!process.env.SMTP_USER?.trim()) missingEnvVars.push("SMTP_USER");
  if (!process.env.SMTP_PASS?.trim()) missingEnvVars.push("SMTP_PASS");
  const rawFrom = process.env.EMAIL_FROM?.trim();
  if (!rawFrom) missingEnvVars.push("EMAIL_FROM");

  if (missingEnvVars.length > 0) {
    return {
      configured: false,
      missingEnvVars,
      senderAddress: null,
      reason: `Email delivery is disabled until ${missingEnvVars.join(", ")} are configured.`,
    };
  }

  const emailMatch = rawFrom!.match(/<([^>]+)>/) || [null, rawFrom!];
  const address = (emailMatch[1] || "").trim().toLowerCase();
  const domain = address.split("@")[1] || "";

  if (!address.includes("@") || !domain || PERSONAL_EMAIL_DOMAINS.has(domain)) {
    return {
      configured: false,
      missingEnvVars: [],
      senderAddress: null,
      reason:
        "EMAIL_FROM must be a verified Entrehub custom-domain address (personal webmail senders are disabled).",
    };
  }

  return {
    configured: true,
    missingEnvVars: [],
    senderAddress: rawFrom!,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatIcsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

export function buildIcsInvite({
  uid,
  title,
  description,
  location,
  startTime,
  endTime,
}: {
  uid: string;
  title: string;
  description: string;
  location: string;
  startTime: Date;
  endTime: Date;
}): string {
  const now = formatIcsDate(new Date());
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ENTREHUB SERVICES LTD//Events//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}@entrehubng.com`,
    `DTSTAMP:${now}`,
    `DTSTART:${formatIcsDate(startTime)}`,
    `DTEND:${formatIcsDate(endTime)}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(location)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

export function formatDateInTimeZone(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone,
      timeZoneName: "short",
    }).format(date);
  } catch {
    return date.toUTCString();
  }
}

export type EmailDeliveryResult = {
  status: "SENT" | "SKIPPED_UNCONFIGURED" | "FAILED";
  messageId?: string;
  error?: string;
};

export async function sendWebinarConfirmation({
  webinarId,
  registrationId,
  email,
  firstName,
  lastName,
  webinarTitle,
  scheduledAt,
  endsAt,
  eventTimezone = "Africa/Lagos",
  meetingLink,
  location,
  format = "ONLINE",
  calendarLinks,
}: {
  webinarId?: string;
  registrationId?: string;
  email: string;
  firstName: string;
  lastName?: string;
  webinarTitle?: string;
  scheduledAt?: Date;
  endsAt?: Date;
  eventTimezone?: string;
  meetingLink?: string | null;
  location?: string | null;
  format?: string;
  calendarLinks: { google: string; outlook: string };
}): Promise<EmailDeliveryResult> {
  const integration = getEmailIntegrationStatus();
  if (!integration.configured || !integration.senderAddress) {
    console.info("Webinar confirmation email skipped", {
      webinarId,
      registrationId,
      status: "SKIPPED_UNCONFIGURED",
    });
    return { status: "SKIPPED_UNCONFIGURED", error: integration.reason };
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || "587", 10),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  const safeFirstName = escapeHtml(firstName);
  const safeFullName = escapeHtml(
    [firstName, lastName].filter(Boolean).join(" ")
  );
  const safeTitle = webinarTitle ? escapeHtml(webinarTitle) : "Entrehub Event";
  const formattedSchedule = scheduledAt
    ? formatDateInTimeZone(scheduledAt, eventTimezone)
    : null;
  const safeMeetingLink = meetingLink ? escapeHtml(meetingLink) : null;
  const safeLocation = location ? escapeHtml(location) : null;

  const icsContent =
    scheduledAt && webinarTitle
      ? buildIcsInvite({
          uid: registrationId || webinarId || "entrehub-event",
          title: webinarTitle,
          description: meetingLink
            ? `Join via Google Meet: ${meetingLink}`
            : `ENTREHUB SERVICES LTD event (${location || "Online"})`,
          location: meetingLink || location || "Online",
          startTime: scheduledAt,
          endTime: endsAt || new Date(scheduledAt.getTime() + 60 * 60 * 1000),
        })
      : null;

  const venueHtml = safeMeetingLink
    ? `<p><strong>Venue:</strong> Google Meet</p>
       <div style="margin: 16px 0;">
         <a href="${safeMeetingLink}" style="background: #1e3a8a; color: white; padding: 10px 20px; text-decoration: none; border-radius: 6px; display: inline-block;">Join Google Meet</a>
       </div>`
    : format === "IN_PERSON" && safeLocation
      ? `<p><strong>Location:</strong> ${safeLocation}</p>`
      : `<p>Your Google Meet link will be shared once confirmed.</p>`;

  const eventsFrom =
    process.env.EVENTS_EMAIL_FROM?.trim() || "ENTREHUB SERVICES LTD <events@entrehubng.com>";

  const mailOptions = {
    from: eventsFrom,
    replyTo: "events@entrehubng.com",
    to: email,
    subject: `Registration Confirmed (Free): ${webinarTitle || "Entrehub Event"}`,
    html: `
      <div style="font-family: sans-serif; line-height: 1.6; color: #1e293b;">
        <h2>Hi ${safeFirstName},</h2>
        <p>Your registration is confirmed for <strong>${safeTitle}</strong> (Free admission).</p>
        ${
          formattedSchedule
            ? `<p><strong>Date &amp; Time:</strong> ${escapeHtml(formattedSchedule)} (${escapeHtml(eventTimezone)})</p>`
            : ""
        }
        <p><strong>Registered as:</strong> ${safeFullName}</p>
        ${venueHtml}
        <p>Add this event to your calendar:</p>
        <div style="margin: 20px 0;">
          <a href="${calendarLinks.google}" style="background: #2563eb; color: white; padding: 10px 20px; text-decoration: none; border-radius: 6px; margin-right: 10px; display: inline-block;">Add to Google Calendar</a>
          <a href="${calendarLinks.outlook}" style="background: #0f172a; color: white; padding: 10px 20px; text-decoration: none; border-radius: 6px; display: inline-block;">Add to Outlook</a>
        </div>
        <p>Best regards,<br>ENTREHUB SERVICES LTD</p>
      </div>
    `,
    ...(icsContent
      ? {
          attachments: [
            {
              filename: "entrehub-event.ics",
              content: icsContent,
              contentType: "text/calendar; method=PUBLISH; charset=UTF-8",
            },
          ],
        }
      : {}),
  };

  try {
    await transporter.sendMail(mailOptions);
    console.info("Webinar confirmation email sent", {
      webinarId,
      registrationId,
      status: "SENT",
    });
    return { status: "SENT" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email send failed";
    console.error("Webinar confirmation email failed", {
      webinarId,
      registrationId,
      status: "FAILED",
      error: message,
    });
    return { status: "FAILED", error: message };
  }
}

function createSmtpTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || "587", 10),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

export async function sendAuditScorecardEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<EmailDeliveryResult> {
  const integration = getEmailIntegrationStatus();
  if (!integration.configured || !integration.senderAddress) {
    return { status: "SKIPPED_UNCONFIGURED", error: integration.reason };
  }

  // Prefer Resend REST API when using Resend so we capture the exact Resend email ID for webhook tracking
  const isResend =
    process.env.SMTP_HOST?.trim().toLowerCase() === "smtp.resend.com" &&
    Boolean(process.env.SMTP_PASS?.trim().startsWith("re_"));

  if (isResend) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.SMTP_PASS!.trim()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: integration.senderAddress,
          to: [to],
          reply_to: "info@entrehubng.com",
          subject,
          html,
          text,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!res.ok) {
        return {
          status: "FAILED",
          error: data.message || `Resend API error (${res.status})`,
        };
      }
      return { status: "SENT", messageId: data.id };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Resend API send failed";
      return { status: "FAILED", error: message };
    }
  }

  try {
    const transporter = createSmtpTransporter();
    const info = await transporter.sendMail({
      from: integration.senderAddress,
      replyTo: "info@entrehubng.com",
      to,
      subject,
      html,
      text,
    });
    return { status: "SENT", messageId: info.messageId };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email send failed";
    return { status: "FAILED", error: message };
  }
}

export async function sendDiscoveryBookingConfirmation({
  bookingId,
  name,
  email,
  company,
  websiteUrl,
  auditUrl,
  scheduledAt,
  endsAt,
  timezone,
  meetingLink,
}: {
  bookingId: string;
  name: string;
  email: string;
  company?: string | null;
  websiteUrl?: string | null;
  auditUrl?: string | null;
  scheduledAt: Date;
  endsAt: Date;
  timezone: string;
  meetingLink?: string | null;
}): Promise<EmailDeliveryResult> {
  const integration = getEmailIntegrationStatus();
  if (!integration.configured || !integration.senderAddress) {
    return { status: "SKIPPED_UNCONFIGURED", error: integration.reason };
  }

  const safeName = escapeHtml(name);
  const formattedTime = formatDateInTimeZone(scheduledAt, timezone);
  const safeMeet = meetingLink ? escapeHtml(meetingLink) : null;
  const icsContent = buildIcsInvite({
    uid: `entrehub-booking-${bookingId}`,
    title: `ENTREHUB Website & Strategy Call${company ? ` — ${company}` : ""}`,
    description: [
      meetingLink ? `Join meeting: ${meetingLink}` : "Meeting link will be confirmed by ENTREHUB SERVICES LTD.",
      websiteUrl ? `Website: ${websiteUrl}` : null,
      auditUrl ? `Scorecard: ${auditUrl}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
    location: meetingLink || "Google Meet",
    startTime: scheduledAt,
    endTime: endsAt,
  });

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; line-height: 1.6;">
      <div style="background: #0e1b36; color: #ffffff; padding: 20px 24px; border-radius: 12px 12px 0 0;">
        <p style="margin: 0 0 4px; font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #fcd34d; font-weight: 700;">ENTREHUB SERVICES LTD</p>
        <h1 style="margin: 0; font-size: 20px;">Your meeting is confirmed</h1>
      </div>
      <div style="border: 1px solid #e2e8f0; border-top: none; padding: 22px 24px; border-radius: 0 0 12px 12px; background: #ffffff;">
        <p style="margin-top: 0;">Hi ${safeName},</p>
        <p>Thank you for booking a 30-minute website and strategy review call with ENTREHUB SERVICES LTD.</p>
        <p><strong>When:</strong> ${escapeHtml(formattedTime)} (${escapeHtml(timezone)})</p>
        ${
          safeMeet
            ? `<p><strong>Meeting link:</strong> <a href="${safeMeet}" style="color: #1d4ed8;">${safeMeet}</a></p>
               <div style="margin: 18px 0;">
                 <a href="${safeMeet}" style="background: #0e1b36; color: #ffffff; padding: 11px 20px; text-decoration: none; border-radius: 8px; font-weight: 700; display: inline-block;">Join Google Meet</a>
               </div>`
            : `<p>Our team will send your direct video meeting link before the call.</p>`
        }
        ${
          auditUrl
            ? `<p><strong>Your Website Scorecard:</strong> <a href="${escapeHtml(auditUrl)}" style="color: #1d4ed8;">${escapeHtml(auditUrl)}</a></p>`
            : ""
        }
        <p>A calendar invite (.ics) is attached to this email so you can add it to Google Calendar, Outlook or Apple Calendar.</p>
        <p style="margin-bottom: 0;">Best regards,<br><strong>ENTREHUB SERVICES LTD</strong><br>info@entrehubng.com</p>
      </div>
    </div>
  `;

  try {
    const transporter = createSmtpTransporter();
    await transporter.sendMail({
      from: integration.senderAddress,
      to: email,
      cc: "info@entrehubng.com",
      subject: `Meeting Confirmed: ENTREHUB Review Call (${formattedTime})`,
      html,
      attachments: [
        {
          filename: "entrehub-review-call.ics",
          content: icsContent,
          contentType: "text/calendar; method=PUBLISH; charset=UTF-8",
        },
      ],
    });
    return { status: "SENT" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email send failed";
    return { status: "FAILED", error: message };
  }
}

export async function sendWebinarReminderEmail({
  webinarId,
  registrationId,
  stage,
  email,
  firstName,
  webinarTitle,
  scheduledAt,
  endsAt,
  eventTimezone = "Africa/Lagos",
  meetingLink,
  location,
  format = "ONLINE",
  eventUrl,
}: {
  webinarId: string;
  registrationId: string;
  stage: "2_DAYS" | "1_DAY";
  email: string;
  firstName: string;
  webinarTitle: string;
  scheduledAt: Date;
  endsAt?: Date;
  eventTimezone?: string;
  meetingLink?: string | null;
  location?: string | null;
  format?: string;
  eventUrl: string;
}): Promise<EmailDeliveryResult> {
  const integration = getEmailIntegrationStatus();
  if (!integration.configured || !integration.senderAddress) {
    return { status: "SKIPPED_UNCONFIGURED", error: integration.reason };
  }

  const safeFirstName = escapeHtml(firstName);
  const safeTitle = escapeHtml(webinarTitle);
  const formattedSchedule = formatDateInTimeZone(scheduledAt, eventTimezone);
  const safeMeet = meetingLink ? escapeHtml(meetingLink) : null;
  const safeLocation = location ? escapeHtml(location) : null;
  const leadText =
    stage === "2_DAYS"
      ? `This is a friendly reminder that <strong>${safeTitle}</strong> is in <strong>2 days</strong>.`
      : `This is a friendly reminder that <strong>${safeTitle}</strong> is <strong>tomorrow</strong>.`;
  const subject =
    stage === "2_DAYS"
      ? `Reminder: 2 days until ${webinarTitle}`
      : `Reminder: Tomorrow — ${webinarTitle}`;

  const icsContent = buildIcsInvite({
    uid: `entrehub-webinar-reminder-${webinarId}-${registrationId}`,
    title: webinarTitle,
    description: meetingLink
      ? `Join via Google Meet: ${meetingLink}`
      : `ENTREHUB SERVICES LTD event (${location || "Online"})`,
    location: meetingLink || location || "Online",
    startTime: scheduledAt,
    endTime: endsAt || new Date(scheduledAt.getTime() + 60 * 60 * 1000),
  });

  const venueHtml = safeMeet
    ? `<p><strong>Meeting link (Google Meet):</strong> <a href="${safeMeet}" style="color: #1d4ed8;">${safeMeet}</a></p>
       <div style="margin: 18px 0;">
         <a href="${safeMeet}" style="background: #0e1b36; color: #ffffff; padding: 12px 22px; text-decoration: none; border-radius: 8px; font-weight: 700; display: inline-block;">Join Google Meet</a>
       </div>`
    : format === "IN_PERSON" && safeLocation
      ? `<p><strong>Venue:</strong> ${safeLocation}</p>`
      : `<p>Check the <a href="${escapeHtml(eventUrl)}" style="color: #1d4ed8;">event page</a> for joining details.</p>`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; line-height: 1.6;">
      <div style="background: #0e1b36; color: #ffffff; padding: 20px 24px; border-radius: 12px 12px 0 0;">
        <p style="margin: 0 0 4px; font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #fcd34d; font-weight: 700;">ENTREHUB SERVICES LTD</p>
        <h1 style="margin: 0; font-size: 20px;">${stage === "2_DAYS" ? "2-Day Event Reminder" : "Tomorrow's Event Reminder"}</h1>
      </div>
      <div style="border: 1px solid #e2e8f0; border-top: none; padding: 22px 24px; border-radius: 0 0 12px 12px; background: #ffffff;">
        <p style="margin-top: 0;">Hi ${safeFirstName},</p>
        <p>${leadText}</p>
        <p><strong>Date &amp; Time:</strong> ${escapeHtml(formattedSchedule)} (${escapeHtml(eventTimezone)})</p>
        ${venueHtml}
        <p style="font-size: 13px; color: #475569;">We have also attached the calendar file (.ics) in case you still need to save it to your calendar.</p>
        <p style="margin-bottom: 0;">We look forward to seeing you there,<br><strong>ENTREHUB SERVICES LTD</strong><br>events@entrehubng.com</p>
      </div>
    </div>
  `;

  const eventsFrom =
    process.env.EVENTS_EMAIL_FROM?.trim() || "ENTREHUB SERVICES LTD <events@entrehubng.com>";

  try {
    const transporter = createSmtpTransporter();
    await transporter.sendMail({
      from: eventsFrom,
      replyTo: "events@entrehubng.com",
      to: email,
      subject,
      html,
      attachments: [
        {
          filename: "entrehub-event.ics",
          content: icsContent,
          contentType: "text/calendar; method=PUBLISH; charset=UTF-8",
        },
      ],
    });
    return { status: "SENT" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Reminder email send failed";
    return { status: "FAILED", error: message };
  }
}

export async function sendHotLeadAlertEmail({
  businessName,
  domain,
  prospectEmail,
  phone,
  overallScore,
  triggerReason,
  reportUrl,
  adminUrl,
}: {
  businessName: string;
  domain: string;
  prospectEmail?: string | null;
  phone?: string | null;
  overallScore: number;
  triggerReason: string;
  reportUrl: string;
  adminUrl: string;
}): Promise<EmailDeliveryResult> {
  const subject = `Hot Lead Alert: ${businessName} (${triggerReason})`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; margin: 0 auto; color: #1e293b; line-height: 1.6;">
      <div style="background: #0e1b36; color: #ffffff; padding: 18px 22px; border-radius: 12px 12px 0 0;">
        <p style="margin: 0 0 4px; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #fcd34d; font-weight: 700;">ENTREHUB LEAD ALERT</p>
        <h1 style="margin: 0; font-size: 19px;">${escapeHtml(businessName)} just engaged</h1>
      </div>
      <div style="border: 1px solid #e2e8f0; border-top: none; padding: 20px 22px; border-radius: 0 0 12px 12px; background: #ffffff;">
        <p style="margin-top: 0;"><strong>Trigger:</strong> ${escapeHtml(triggerReason)}</p>
        <p><strong>Website:</strong> ${escapeHtml(domain)} (Scorecard: ${overallScore}/10)</p>
        ${prospectEmail ? `<p><strong>Email:</strong> ${escapeHtml(prospectEmail)}</p>` : ""}
        ${phone ? `<p><strong>Phone:</strong> ${escapeHtml(phone)}</p>` : ""}
        <div style="margin: 18px 0;">
          <a href="${escapeHtml(adminUrl)}" style="background: #0e1b36; color: #ffffff; padding: 10px 18px; text-decoration: none; border-radius: 8px; font-weight: 700; display: inline-block; margin-right: 8px;">Open Lead Engine</a>
          <a href="${escapeHtml(reportUrl)}" style="background: #f1f5f9; color: #0e1b36; padding: 10px 16px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block; border: 1px solid #cbd5e1;">View Scorecard</a>
        </div>
        <p style="font-size: 12px; color: #64748b; margin-bottom: 0;">Tip: Calling or replying within 15 minutes while Entrehub is top of mind gets the highest booking rate.</p>
      </div>
    </div>
  `;
  const text = [
    `Hot Lead Alert: ${businessName}`,
    `Trigger: ${triggerReason}`,
    `Website: ${domain} (${overallScore}/10)`,
    prospectEmail ? `Email: ${prospectEmail}` : null,
    phone ? `Phone: ${phone}` : null,
    `Lead Engine: ${adminUrl}`,
    `Scorecard: ${reportUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  return sendAuditScorecardEmail({
    to: "info@entrehubng.com",
    subject,
    html,
    text,
  });
}

export async function sendEngagedFollowUpEmail({
  to,
  businessName,
  domain,
  overallScore,
  bookingUrl,
  reportUrl,
  unsubscribeUrl,
}: {
  to: string;
  businessName: string;
  domain: string;
  overallScore: number;
  bookingUrl: string;
  reportUrl: string;
  unsubscribeUrl: string;
}): Promise<EmailDeliveryResult> {
  const subject = `Quick follow-up on ${domain}'s scorecard`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; line-height: 1.6;">
      <p style="margin-top: 0;">Hello ${escapeHtml(businessName)} team,</p>
      <p>I noticed you took a look at the website and AI readiness scorecard we prepared for <strong>${escapeHtml(domain)}</strong> (${overallScore}/10).</p>
      <p>If it would be helpful, I am happy to walk through the top two fixes on a short 20-minute call and show you what you can handle in-house versus what our team can build for you. No pressure at all if now is not the right time.</p>
      <div style="margin: 20px 0;">
        <a href="${escapeHtml(bookingUrl)}" style="background: #0e1b36; color: #ffffff; padding: 11px 20px; text-decoration: none; border-radius: 8px; font-weight: 700; display: inline-block; margin-right: 8px;">Pick a 20-minute time</a>
        <a href="${escapeHtml(reportUrl)}" style="background: #f1f5f9; color: #0e1b36; padding: 11px 18px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block; border: 1px solid #cbd5e1;">Re-open scorecard</a>
      </div>
      <p>Warm regards,<br><strong>Gabriel Adinga &amp; Team</strong><br>ENTREHUB SERVICES LTD<br>info@entrehubng.com</p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0 10px;" />
      <p style="font-size: 11px; color: #64748b; margin: 0;">Prefer not to receive further follow-ups? <a href="${escapeHtml(unsubscribeUrl)}" style="color: #64748b;">Unsubscribe here</a>.</p>
    </div>
  `;
  const text = [
    `Hello ${businessName} team,`,
    ``,
    `I noticed you took a look at the website and AI readiness scorecard we prepared for ${domain} (${overallScore}/10).`,
    `If it would be helpful, I am happy to walk through the top two fixes on a short 20-minute call. No pressure at all if now is not the right time.`,
    ``,
    `Book a time: ${bookingUrl}`,
    `View scorecard: ${reportUrl}`,
    ``,
    `Warm regards,`,
    `Gabriel Adinga & Team, ENTREHUB SERVICES LTD`,
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");

  return sendAuditScorecardEmail({ to, subject, html, text });
}

export async function sendUnopenedBumpEmail({
  to,
  businessName,
  domain,
  overallScore,
  bookingUrl,
  reportUrl,
  unsubscribeUrl,
}: {
  to: string;
  businessName: string;
  domain: string;
  overallScore: number;
  bookingUrl: string;
  reportUrl: string;
  unsubscribeUrl: string;
}): Promise<EmailDeliveryResult> {
  const subject = `Quick note on ${domain}'s website & AI score (${overallScore}/10)`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; line-height: 1.6;">
      <p style="margin-top: 0;">Hello ${escapeHtml(businessName)} team,</p>
      <p>Just bumping this once in case my earlier email was buried. We put together a short website and AI readiness scorecard for <strong>${escapeHtml(domain)}</strong> (scored <strong>${overallScore}/10</strong>) with three plain-English fixes you can review in two minutes.</p>
      <div style="margin: 20px 0;">
        <a href="${escapeHtml(reportUrl)}" style="background: #0e1b36; color: #ffffff; padding: 11px 20px; text-decoration: none; border-radius: 8px; font-weight: 700; display: inline-block; margin-right: 8px;">View your scorecard</a>
        <a href="${escapeHtml(bookingUrl)}" style="background: #f1f5f9; color: #0e1b36; padding: 11px 18px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block; border: 1px solid #cbd5e1;">Book a 20-min call</a>
      </div>
      <p>This is my only follow-up unless you would like to chat.</p>
      <p>Warm regards,<br><strong>Gabriel Adinga &amp; Team</strong><br>ENTREHUB SERVICES LTD<br>info@entrehubng.com</p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0 10px;" />
      <p style="font-size: 11px; color: #64748b; margin: 0;">Prefer not to hear from us? <a href="${escapeHtml(unsubscribeUrl)}" style="color: #64748b;">Unsubscribe here</a>.</p>
    </div>
  `;
  const text = [
    `Hello ${businessName} team,`,
    ``,
    `Just bumping this once in case my earlier email was buried. We prepared a short website and AI readiness scorecard for ${domain} (${overallScore}/10) with three plain-English fixes.`,
    ``,
    `View scorecard: ${reportUrl}`,
    `Book a 20-minute call: ${bookingUrl}`,
    ``,
    `This is my only follow-up unless you would like to chat.`,
    `Warm regards,`,
    `Gabriel Adinga & Team, ENTREHUB SERVICES LTD`,
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");

  return sendAuditScorecardEmail({ to, subject, html, text });
}

export async function sendDiscoveryBookingReminderEmail({
  bookingId,
  name,
  email,
  company,
  auditUrl,
  scheduledAt,
  endsAt,
  timezone,
  meetingLink,
}: {
  bookingId: string;
  name: string;
  email: string;
  company?: string | null;
  auditUrl?: string | null;
  scheduledAt: Date;
  endsAt: Date;
  timezone: string;
  meetingLink?: string | null;
}): Promise<EmailDeliveryResult> {
  const integration = getEmailIntegrationStatus();
  if (!integration.configured || !integration.senderAddress) {
    return { status: "SKIPPED_UNCONFIGURED", error: integration.reason };
  }

  const formattedTime = formatDateInTimeZone(scheduledAt, timezone);
  const safeMeet = meetingLink ? escapeHtml(meetingLink) : null;
  const icsContent = buildIcsInvite({
    uid: `entrehub-booking-reminder-${bookingId}`,
    title: `ENTREHUB Review Call${company ? ` (${company})` : ""}`,
    description: meetingLink ? `Join Google Meet: ${meetingLink}` : "ENTREHUB review call",
    location: meetingLink || "Google Meet",
    startTime: scheduledAt,
    endTime: endsAt,
  });

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; line-height: 1.6;">
      <div style="background: #0e1b36; color: #ffffff; padding: 18px 22px; border-radius: 12px 12px 0 0;">
        <p style="margin: 0 0 4px; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #fcd34d; font-weight: 700;">ENTREHUB SERVICES LTD</p>
        <h1 style="margin: 0; font-size: 19px;">Reminder: Your call is tomorrow</h1>
      </div>
      <div style="border: 1px solid #e2e8f0; border-top: none; padding: 20px 22px; border-radius: 0 0 12px 12px; background: #ffffff;">
        <p style="margin-top: 0;">Hi ${escapeHtml(name)},</p>
        <p>This is a quick reminder about your 30-minute website and strategy review call with ENTREHUB SERVICES LTD.</p>
        <p><strong>When:</strong> ${escapeHtml(formattedTime)} (${escapeHtml(timezone)})</p>
        ${
          safeMeet
            ? `<p><strong>Google Meet link:</strong> <a href="${safeMeet}" style="color: #1d4ed8;">${safeMeet}</a></p>
               <div style="margin: 16px 0;">
                 <a href="${safeMeet}" style="background: #0e1b36; color: #ffffff; padding: 11px 20px; text-decoration: none; border-radius: 8px; font-weight: 700; display: inline-block;">Join Google Meet</a>
               </div>`
            : ""
        }
        ${
          auditUrl
            ? `<p><strong>Your Website Scorecard:</strong> <a href="${escapeHtml(auditUrl)}" style="color: #1d4ed8;">${escapeHtml(auditUrl)}</a></p>`
            : ""
        }
        <p style="margin-bottom: 0;">See you soon,<br><strong>ENTREHUB SERVICES LTD</strong><br>info@entrehubng.com</p>
      </div>
    </div>
  `;

  try {
    const transporter = createSmtpTransporter();
    await transporter.sendMail({
      from: integration.senderAddress,
      replyTo: "info@entrehubng.com",
      to: email,
      cc: "info@entrehubng.com",
      subject: `Reminder: Tomorrow's ENTREHUB Review Call (${formattedTime})`,
      html,
      attachments: [
        {
          filename: "entrehub-review-call.ics",
          content: icsContent,
          contentType: "text/calendar; method=PUBLISH; charset=UTF-8",
        },
      ],
    });
    return { status: "SENT" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Booking reminder send failed";
    return { status: "FAILED", error: message };
  }
}
