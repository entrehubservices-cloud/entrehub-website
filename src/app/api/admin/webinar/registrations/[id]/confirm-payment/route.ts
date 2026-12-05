import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminRequest } from "@/lib/auth/admin-request";
import { generateCalendarLinks } from "@/lib/calendar";
import { sendWebinarConfirmation } from "@/lib/email";

// POST /api/admin/webinar/registrations/[id]/confirm-payment
export async function POST(
  request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await props.params;
    const registration = await prisma.webinarRegistration.findUnique({
      where: { id },
      include: { webinar: true },
    });

    if (!registration || !registration.webinar) {
      return NextResponse.json({ error: "Registration not found." }, { status: 404 });
    }

    const webinar = registration.webinar;
    const webinarDate = new Date(webinar.scheduledAt);
    const endDate = webinar.endsAt
      ? new Date(webinar.endsAt)
      : new Date(webinarDate.getTime() + 60 * 60 * 1000);

    const calendarLinks = generateCalendarLinks({
      title: webinar.title,
      description: [
        webinar.description || webinar.shortSummary || "ENTREHUB SERVICES LTD Event",
        webinar.meetingLink ? `Google Meet link: ${webinar.meetingLink}` : null,
        registration.ticketCode ? `Ticket code: ${registration.ticketCode}` : null,
      ]
        .filter(Boolean)
        .join("\n\n"),
      location: webinar.meetingLink || webinar.location || "Google Meet",
      startTime: webinarDate,
      endTime: endDate,
    });

    const emailResult = await sendWebinarConfirmation({
      webinarId: webinar.id,
      registrationId: registration.id,
      email: registration.email,
      firstName: registration.firstName,
      lastName: registration.lastName,
      webinarTitle: `${webinar.title}${registration.ticketCode ? ` (Ticket ${registration.ticketCode})` : ""}`,
      scheduledAt: webinarDate,
      endsAt: endDate,
      eventTimezone: webinar.timezone || "Africa/Lagos",
      meetingLink: webinar.meetingLink,
      location: webinar.location,
      format: webinar.format,
      calendarLinks,
    });

    const updated = await prisma.webinarRegistration.update({
      where: { id: registration.id },
      data: {
        paymentStatus: "PAID",
        paidAt: registration.paidAt || new Date(),
        emailDeliveryStatus: emailResult.status,
        emailDeliveryError: emailResult.error ? emailResult.error.slice(0, 500) : null,
        emailSentAt: emailResult.status === "SENT" ? new Date() : registration.emailSentAt,
      },
    });

    return NextResponse.json({ ok: true, registration: updated, emailDeliveryStatus: emailResult.status });
  } catch (error) {
    console.error("Confirm manual payment error:", error);
    return NextResponse.json({ error: "Failed to confirm payment." }, { status: 500 });
  }
}
