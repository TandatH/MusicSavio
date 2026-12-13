/**
 * Pure-JS EMVCo / VietQR payload builder (NAPAS 247) + CRC16-CCITT.
 * Allows Vietnamese banking apps to scan and pre-fill bank, account, amount, and transfer note.
 */

const BANK_BINS = {
  VCB: '970436',
  Vietcombank: '970436',
  MB: '970422',
  MBBank: '970422',
  TCB: '970407',
  Techcombank: '970407',
  ACB: '970416',
  BIDV: '970418',
  VietinBank: '970415',
  VPBank: '970432',
  TPBank: '970423',
  Agribank: '970405',
  Sacombank: '970403',
};

function tlv(id, value) {
  const s = String(value ?? '');
  const len = String(Buffer.byteLength(s, 'utf8')).padStart(2, '0');
  return `${id}${len}${s}`;
}

function crc16ccitt(str) {
  let crc = 0xffff;
  const buf = Buffer.from(str, 'utf8');
  for (const byte of buf) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function buildVietQrPayload({ bankCode = 'MB', accountNo = '', amount = 0, description = '' }) {
  const bin = BANK_BINS[bankCode] || ( /^\d{6}$/.test(bankCode) ? bankCode : '970422');
  const acc = String(accountNo || '').replace(/\s+/g, '');
  if (!acc) return '';

  const beneficiary = tlv('00', bin) + tlv('01', acc);
  const merchantAccount = tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');

  let payload = '';
  payload += tlv('00', '01'); // Version
  payload += tlv('01', amount > 0 ? '12' : '11'); // Dynamic if amount specified
  payload += tlv('38', merchantAccount);
  payload += tlv('53', '704'); // VND
  if (amount > 0) payload += tlv('54', String(Math.round(amount)));
  payload += tlv('58', 'VN');
  if (description) {
    const cleanDesc = String(description)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^a-zA-Z0-9 ]/g, ' ')
      .trim()
      .slice(0, 50);
    if (cleanDesc) {
      payload += tlv('62', tlv('08', cleanDesc));
    }
  }
  payload += '6304';
  return payload + crc16ccitt(payload);
}

export const SUPPORTED_BANKS = [
  { code: 'MB', name: 'MB Bank (Ngân hàng Quân đội)' },
  { code: 'VCB', name: 'Vietcombank' },
  { code: 'TCB', name: 'Techcombank' },
  { code: 'ACB', name: 'ACB (Á Châu)' },
  { code: 'BIDV', name: 'BIDV' },
  { code: 'VietinBank', name: 'VietinBank' },
  { code: 'VPBank', name: 'VPBank' },
  { code: 'TPBank', name: 'TPBank' },
  { code: 'Agribank', name: 'Agribank' },
  { code: 'Sacombank', name: 'Sacombank' },
];
