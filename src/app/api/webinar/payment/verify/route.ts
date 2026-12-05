import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyPaystackTransaction } from "@/lib/paystack";
import { generateCalendarLinks } from "@/lib/calendar";
import { sendWebinarConfirmation } from "@/lib/email";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const reference = searchParams.get("reference")?.trim();

  if (!reference) {
    return NextResponse.json({ error: "Payment reference is required." }, { status: 400 });
  }

  try {
    const registration = await prisma.webinarRegistration.findUnique({
      where: { paymentReference: reference },
      include: { webinar: true },
    });

    if (!registration || !registration.webinar) {
      return NextResponse.json({ error: "Ticket registration not found." }, { status: 404 });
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

    // If already verified, return confirmed payload idempotently
    if (registration.paymentStatus === "PAID") {
      return NextResponse.json({
        ok: true,
        id: registration.id,
        ticketCode: registration.ticketCode,
        paymentStatus: "PAID",
        emailDeliveryStatus: registration.emailDeliveryStatus,
        calendarLinks,
        attendee: {
          firstName: registration.firstName,
          lastName: registration.lastName,
          email: registration.email,
        },
        event: {
          title: webinar.title,
          scheduledAt: webinarDate.toISOString(),
          endsAt: endDate.toISOString(),
          timezone: webinar.timezone || "Africa/Lagos",
          format: webinar.format,
          location: webinar.location,
          meetingLink: webinar.meetingLink,
          isFree: webinar.isFree,
        },
      });
    }

    const verification = await verifyPaystackTransaction(reference);
    if (!verification.ok) {
      return NextResponse.json({ error: verification.message }, { status: 402 });
    }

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

    await prisma.webinarRegistration.update({
      where: { id: registration.id },
      data: {
        paymentStatus: "PAID",
        paidAt: verification.paidAt ? new Date(verification.paidAt) : new Date(),
        emailDeliveryStatus: emailResult.status,
        emailDeliveryError: emailResult.error ? emailResult.error.slice(0, 500) : null,
        emailSentAt: emailResult.status === "SENT" ? new Date() : null,
      },
    });

    return NextResponse.json({
      ok: true,
      id: registration.id,
      ticketCode: registration.ticketCode,
      paymentStatus: "PAID",
      emailDeliveryStatus: emailResult.status,
      calendarLinks,
      attendee: {
        firstName: registration.firstName,
        lastName: registration.lastName,
        email: registration.email,
      },
      event: {
        title: webinar.title,
        scheduledAt: webinarDate.toISOString(),
        endsAt: endDate.toISOString(),
        timezone: webinar.timezone || "Africa/Lagos",
        format: webinar.format,
        location: webinar.location,
        meetingLink: webinar.meetingLink,
        isFree: webinar.isFree,
      },
    });
  } catch (error) {
    console.error("Paystack verify error:", error);
    return NextResponse.json({ error: "Failed to verify ticket payment." }, { status: 500 });
  }
}
