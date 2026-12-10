import { NextResponse } from 'next/server';
import { getTelegramImageUrl } from '@/lib/telegram';

function inferImageContentType(url: string, headerType: string | null): string {
  if (headerType && headerType.startsWith('image/')) {
    return headerType;
  }
  const lower = url.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

export async function GET(request: Request, { params }: { params: Promise<{ file_id: string }> }) {
  try {
    const { file_id } = await params;
    if (!file_id || file_id === 'placeholder') {
      return NextResponse.redirect(new URL('/images/cars9-logo.png', request.url));
    }

    // If browser already has this immutable file_id cached and revalidates, return 304 immediately
    const etag = `"${file_id}"`;
    if (request.headers.get('if-none-match') === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          'ETag': etag,
          'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
        },
      });
    }

    const downloadUrl = await getTelegramImageUrl(file_id);
    const telegramRes = await fetch(downloadUrl);

    if (!telegramRes.ok) {
      throw new Error(`Telegram CDN responded with ${telegramRes.status}`);
    }

    const buffer = await telegramRes.arrayBuffer();
    if (!buffer || buffer.byteLength === 0) {
      throw new Error('Telegram CDN returned empty image buffer');
    }

    const contentType = inferImageContentType(downloadUrl, telegramRes.headers.get('content-type'));

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(buffer.byteLength),
        'ETag': etag,
        // 1-year hard cache for browsers & CDNs; Telegram file_ids are immutable
        'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error: any) {
    console.warn(`Telegram image stream fallback for file_id:`, error.message);
    // Do NOT cache fallback redirects so transient errors recover on next load
    const res = NextResponse.redirect(new URL('/images/cars9-logo.png', request.url));
    res.headers.set('Cache-Control', 'no-store');
    return res;
  }
}
