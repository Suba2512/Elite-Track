export const USER_AVATAR_BUCKET = 'user-avatars';

export function getUserUploadedAvatarUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return '';

  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    if (!url.pathname.includes(`/storage/v1/object/public/${USER_AVATAR_BUCKET}/`)) return '';
    return url.toString();
  } catch {
    return '';
  }
}

export function getNameInitial(name: string): string {
  return name.trim().charAt(0).toLocaleUpperCase() || 'U';
}
