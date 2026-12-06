import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id')?.trim();

  if (id) {
    try {
      await prisma.lead.updateMany({
        where: { id },
        data: {
          status: 'UNSUBSCRIBED',
          unsubscribedAt: new Date(),
          followUpPaused: true,
        },
      });
    } catch (error) {
      console.error('Unsubscribe error:', error);
    }
  }

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="robots" content="noindex,nofollow" />
  <title>Unsubscribed | ENTREHUB SERVICES LTD</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f8fafc; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px;">
  <div style="max-width: 460px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px; text-align: center;">
    <h1 style="margin-top: 0; font-size: 22px; color: #0e1b36;">You have been unsubscribed</h1>
    <p style="color: #475569; line-height: 1.6;">We have recorded your preference and will not send further website audit emails from ENTREHUB SERVICES LTD.</p>
    <a href="https://www.entrehubng.com" style="display: inline-block; margin-top: 12px; color: #1d4ed8; font-weight: 600; text-decoration: none;">Return to entrehubng.com</a>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
