const SSN_REGEX = /\b\d{3}-\d{2}-\d{4}\b/g;
const DOB_REGEX =
  /\b(?:DOB|D\.O\.B\.?|Date of Birth|Birthdate)\s*[:=-]?\s*(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{2,4})\b/gi;
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const PHONE_REGEX =
  /(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\b\d{3})[-.\s]\d{3}[-.\s]\d{4}\b/g;
const PT_NAME_REGEX =
  /\b(?:Patient\s+Name|Pt\.?\s*Name)\s*[:=-]\s*[A-Za-z][A-Za-z'.,-]*(?:\s+(?!DOB\b|D\.O\.B\b|Date\b|Birthdate\b|MRN\b|Chart\b|SSN\b|Phone\b|Email\b|Medical\b)[A-Za-z][A-Za-z'.,-]*){0,3}/gi;
const MRN_REGEX =
  /\b(?:MRN|Medical\s+Record\s*(?:#|No\.?|Number)?|Chart\s*(?:#|No\.?|ID))\s*[:=-]?\s*[A-Za-z0-9-]{3,20}\b/gi;

function resetRegexes() {
  SSN_REGEX.lastIndex = 0;
  DOB_REGEX.lastIndex = 0;
  EMAIL_REGEX.lastIndex = 0;
  PHONE_REGEX.lastIndex = 0;
  PT_NAME_REGEX.lastIndex = 0;
  MRN_REGEX.lastIndex = 0;
}

export function detectPhiTypes(text: string): string[] {
  if (!text || !text.trim()) return [];
  resetRegexes();
  const found: string[] = [];

  if (SSN_REGEX.test(text)) found.push('SSN');
  if (DOB_REGEX.test(text)) found.push('DOB');
  if (PHONE_REGEX.test(text)) found.push('Phone Number');
  if (EMAIL_REGEX.test(text)) found.push('Email Address');
  if (PT_NAME_REGEX.test(text)) found.push('Patient Name');
  if (MRN_REGEX.test(text)) found.push('Chart / MRN ID');

  resetRegexes();
  return found;
}

export function redactPhiText(text: string): string {
  if (!text) return '';
  return text
    .replace(SSN_REGEX, '[REDACTED-SSN]')
    .replace(DOB_REGEX, 'DOB: [REDACTED]')
    .replace(EMAIL_REGEX, '[REDACTED-EMAIL]')
    .replace(PHONE_REGEX, '[REDACTED-PHONE]')
    .replace(MRN_REGEX, 'Chart ID: [REDACTED]')
    .replace(PT_NAME_REGEX, 'Patient Name: [REDACTED]');
}

export function stripCdtCodesFromClinicalNote(text: string): string {
  if (!text) return '';
  return text
    .split('\n')
    .map((line) =>
      line
        .replace(
          /\s*\(\s*(?:CDT\s*(?:codes?)?:?\s*)?D\d{4}(?:\s*[/,+&–—-]\s*D\d{4})*\s*\)/gi,
          ''
        )
        .replace(
          /\s*[—–-]\s*(?:CDT\s*(?:codes?)?:?\s*)?D\d{4}(?:\s*[/,+&–—-]\s*D\d{4})*\b/gi,
          ''
        )
        .replace(/\b(?:CDT\s*(?:codes?)?:?\s*)?D\d{4}(?:\s*[/,+&–—-]\s*D\d{4})*\b/gi, '')
        .replace(/\(\s*\)/g, '')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/^(\s*-\s+)\s+/, '$1')
        .replace(/\s+([.,;:])/g, '$1')
        .replace(/:\s*\./g, ':')
        .replace(/\(\s*[.,;:/-]\s*\)/g, '')
        .trimEnd()
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}
