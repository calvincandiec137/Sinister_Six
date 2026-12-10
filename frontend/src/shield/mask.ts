export interface MaskOptions {
  email: boolean;
  phone: boolean;
  link: boolean;
  handle: boolean;
}

export interface MaskResult {
  masked: string;
  counts: {
    email: number;
    phone: number;
    link: number;
    handle: number;
  };
  summary: string;
}

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const LINK_RE = /\bhttps?:\/\/[^\s]+/gi;
const PHONE_RE = /(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){8,12}\d/g;
const HANDLE_RE = /(^|\s)(@[A-Za-z0-9_]{2,})/g;

export function maskText(input: string, opts: MaskOptions): MaskResult {
  let out = input;
  const counts = { email: 0, phone: 0, link: 0, handle: 0 };

  if (opts.email) {
    out = out.replace(EMAIL_RE, () => {
      counts.email += 1;
      return `[EMAIL_${counts.email}]`;
    });
  }

  if (opts.link) {
    out = out.replace(LINK_RE, () => {
      counts.link += 1;
      return `[LINK_${counts.link}]`;
    });
  }

  if (opts.phone) {
    out = out.replace(PHONE_RE, (match) => {
      const digits = match.replace(/\D/g, '');
      // Avoid masking short numbers or amounts like 25,000 or 40,000
      if (digits.length < 8) return match;
      counts.phone += 1;
      return `[PHONE_${counts.phone}]`;
    });
  }

  if (opts.handle) {
    out = out.replace(HANDLE_RE, (_m, prefix: string) => {
      counts.handle += 1;
      return `${prefix}[HANDLE_${counts.handle}]`;
    });
  }

  const parts: string[] = [];
  if (counts.email > 0) parts.push(`${counts.email} email`);
  if (counts.phone > 0) parts.push(`${counts.phone} phone ${counts.phone === 1 ? 'number' : 'numbers'}`);
  if (counts.link > 0) parts.push(`${counts.link} ${counts.link === 1 ? 'link' : 'links'}`);
  if (counts.handle > 0) parts.push(`${counts.handle} ${counts.handle === 1 ? 'handle' : 'handles'}`);

  const summary = parts.length > 0 ? `${parts.join(', ')} hidden` : 'No contact details hidden';
  return { masked: out, counts, summary };
}
