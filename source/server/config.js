export const ALLOWED_ASSET_EXTS = new Set([
    'svg',
    'png',
    'jpg',
    'jpeg',
    'gif',
    'bmp',
    'wav',
    'mp3',
    'ogg'
]);

export const ALLOWED_EXTENSION_HOSTS = new Set([
    'extensions.turbowarp.org',
    'extensions.penguinmod.com',
    'xcratch.github.io',
    'yokobond.github.io',
    'microbit-more.github.io',
    'tfabworks.github.io'
]);

export function isAllowedExtensionUrl(urlStr) {
    if (typeof urlStr !== 'string') return false;
    const trimmed = urlStr.trim();
    if (!trimmed || trimmed.length > 512) return false;
    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        return false;
    }
    if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password || parsed.port) {
        return false;
    }
    return ALLOWED_EXTENSION_HOSTS.has(parsed.hostname.toLowerCase());
}
