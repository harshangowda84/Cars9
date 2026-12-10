import { db } from '@/db';
import { siteSettings } from '@/db/schema';
import { inArray } from 'drizzle-orm';

// In-memory cache for resolved Telegram file URLs (valid for 1 hour)
const urlCache = new Map<string, { url: string; expiresAt: number }>();
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Retrieves Telegram credentials from active database site_settings first (so Admin Portal updates
 * take effect immediately without restarting), falling back to environment variables.
 */
export async function getTelegramCredentials(): Promise<{ botToken: string; chatId: string }> {
  let botToken = '';
  let chatId = '';

  // 1. Check active Drizzle database site_settings first (Admin Portal overrides)
  try {
    const rows = await db
      .select({ key: siteSettings.key, value: siteSettings.value })
      .from(siteSettings)
      .where(inArray(siteSettings.key, ['telegram_bot_token', 'telegram_chat_id'])) as Array<{ key: string; value: string }>;

    for (const row of rows) {
      let val: any = row.value;
      try {
        if (typeof row.value === 'string') {
          val = JSON.parse(row.value);
        }
      } catch {}

      if (row.key === 'telegram_bot_token' && val) {
        botToken = String(val).trim();
      }
      if (row.key === 'telegram_chat_id' && val) {
        chatId = String(val).trim();
      }
    }
  } catch (e) {
    // Database might not be initialized yet
  }

  // 2. Fallback to environment variables
  if (!botToken) botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  if (!chatId) chatId = process.env.TELEGRAM_CHAT_ID?.trim() || '';

  return { botToken, chatId };
}

export async function isTelegramConfigured(): Promise<boolean> {
  const { botToken, chatId } = await getTelegramCredentials();
  return Boolean(botToken && chatId);
}

/**
 * Test both the Telegram Bot token (getMe) AND the target storage channel/chat access & admin permissions
 */
export async function testTelegramConnection(): Promise<{
  ok: boolean;
  botName?: string;
  username?: string;
  chatTitle?: string;
  chatType?: string;
  error?: string;
}> {
  const { botToken, chatId } = await getTelegramCredentials();
  if (!botToken) {
    return { ok: false, error: 'Telegram Bot Token is not configured' };
  }

  try {
    // 1. Verify Bot Token
    const meRes = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    const meData = await meRes.json();
    if (!meData.ok || !meData.result) {
      return { ok: false, error: meData.description || 'Invalid Telegram Bot Token' };
    }

    const botId = meData.result.id;
    const botName = meData.result.first_name;
    const username = meData.result.username;

    if (!chatId) {
      return {
        ok: false,
        botName,
        username,
        error: 'Telegram Chat / Channel ID is not configured',
      };
    }

    // 2. Verify Target Chat / Channel exists and bot can access it
    const chatRes = await fetch(
      `https://api.telegram.org/bot${botToken}/getChat?chat_id=${encodeURIComponent(chatId)}`
    );
    const chatData = await chatRes.json();
    if (!chatData.ok || !chatData.result) {
      return {
        ok: false,
        botName,
        username,
        error: `Cannot access channel/chat (${chatId}): ${chatData.description || 'chat not found'}. Make sure the bot is added to the channel and the Chat ID starts with -100 for channels.`,
      };
    }

    const chatTitle = chatData.result.title || chatData.result.username || chatId;
    const chatType = chatData.result.type;

    // 3. For channels/supergroups, verify bot has permission to post messages
    if (chatType === 'channel' || chatType === 'supergroup') {
      const memberRes = await fetch(
        `https://api.telegram.org/bot${botToken}/getChatMember?chat_id=${encodeURIComponent(chatId)}&user_id=${botId}`
      );
      const memberData = await memberRes.json();
      if (!memberData.ok || !memberData.result) {
        return {
          ok: false,
          botName,
          username,
          chatTitle,
          chatType,
          error: `Bot membership check failed in "${chatTitle}": ${memberData.description || 'Make the bot an Admin in the channel'}`,
        };
      }

      const status = memberData.result.status;
      if (chatType === 'channel' && status !== 'administrator' && status !== 'creator') {
        return {
          ok: false,
          botName,
          username,
          chatTitle,
          chatType,
          error: `Bot is "${status}" in "${chatTitle}". Promote it to Administrator with Post Messages permission.`,
        };
      }
      if (chatType === 'channel' && memberData.result.can_post_messages === false) {
        return {
          ok: false,
          botName,
          username,
          chatTitle,
          chatType,
          error: `Bot lacks "Post Messages" permission in "${chatTitle}".`,
        };
      }
    }

    return {
      ok: true,
      botName,
      username,
      chatTitle,
      chatType,
    };
  } catch (err: any) {
    return { ok: false, error: err.message || 'Network error connecting to Telegram' };
  }
}

/**
 * Upload an image buffer to Telegram channel/chat and return its file_id
 */
export async function uploadImageToTelegram(imageBuffer: Buffer, filename: string): Promise<string> {
  const { botToken, chatId } = await getTelegramCredentials();

  if (!botToken || !chatId) {
    throw new Error('Telegram credentials (Bot Token or Chat ID) not configured');
  }

  const formData = new FormData();
  formData.append('chat_id', chatId);

  // Guess mime-type from filename
  const lower = filename.toLowerCase();
  const mimeType = lower.endsWith('.png')
    ? 'image/png'
    : lower.endsWith('.webp')
    ? 'image/webp'
    : lower.endsWith('.svg')
    ? 'image/svg+xml'
    : 'image/jpeg';

  const blob = new Blob([new Uint8Array(imageBuffer)], { type: mimeType });
  formData.append('photo', blob, filename);

  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
    method: 'POST',
    body: formData,
  });

  const data = await response.json();

  if (!data.ok) {
    throw new Error(`Telegram API Error: ${data.description}`);
  }

  // Get the file_id of the highest resolution photo (last item in photo array)
  const photoArray = data.result.photo;
  if (!photoArray || photoArray.length === 0) {
    throw new Error('Telegram did not return photo data');
  }

  const fileId = photoArray[photoArray.length - 1].file_id;
  return fileId;
}

/**
 * Resolve a Telegram file_id to its direct download CDN URL with caching
 */
export async function getTelegramImageUrl(fileId: string): Promise<string> {
  const cached = urlCache.get(fileId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  const { botToken } = await getTelegramCredentials();
  if (!botToken) {
    throw new Error('Telegram credentials not configured');
  }

  // 1. Get file path from Telegram
  const response = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${fileId}`);
  const data = await response.json();

  if (!data.ok) {
    throw new Error(`Telegram API Error: ${data.description}`);
  }

  const filePath = data.result?.file_path;
  if (!filePath) {
    throw new Error('Telegram did not return a valid file path');
  }

  // 2. Construct download URL
  const downloadUrl = `https://api.telegram.org/file/bot${botToken}/${filePath}`;

  // Cache URL for 1 hour
  urlCache.set(fileId, {
    url: downloadUrl,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return downloadUrl;
}
