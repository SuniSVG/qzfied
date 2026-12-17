const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const BLOCKED_TERMS = [
  'admin',
  'system',
  'host',
  'dm',
  'dmm',
  'vcl',
  'vkl',
  'clgt',
  'cc',
  'lon',
  'cac',
  'buoi',
  'dit',
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'nigger',
  'cunt',
  'dick',
  'porn',
  'sex',
];

export function generateRoomCode(existingCodes: Set<string>): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
    }
    if (!existingCodes.has(code)) {
      return code;
    }
  }
  throw new Error('Không thể tạo mã phòng mới');
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function validateNickname(raw: string): {
  valid: boolean;
  cleaned: string;
  error?: string;
} {
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().replace(/\s+/g, ' ');
  if (cleaned.length < 2) {
    return { valid: false, cleaned, error: 'Biệt danh cần ít nhất 2 ký tự.' };
  }
  if (cleaned.length > 20) {
    return { valid: false, cleaned, error: 'Biệt danh tối đa 20 ký tự.' };
  }

  const normalized = cleaned
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ');

  const words = normalized.split(/\s+/).filter(Boolean);
  for (const term of BLOCKED_TERMS) {
    if (words.includes(term) || normalized.replace(/\s+/g, '') === term) {
      return { valid: false, cleaned, error: 'Biệt danh chứa từ ngữ không phù hợp.' };
    }
  }

  return { valid: true, cleaned };
}
