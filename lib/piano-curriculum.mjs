// Official Happy Days Piano & LCM Curriculum -> Level -> Course -> Tuition rules
// Source: Excel sheet "NHẬP KHÓA HỌC" (15/12/2026_Up Web)

export const PIANO_CATALOG_VERSION = '2026-12-15-v1';

export const CLASS_FORMATS = [
  { value: 'Nhóm', code: 'N', label: 'Nhóm (N)', shortLabel: 'Nhóm', durationMinutes: 60 },
  { value: "Cá nhân 30'", code: 'CN 30', label: "Cá nhân 30' (CN 30')", shortLabel: "CN 30'", durationMinutes: 30 },
  { value: "Cá nhân 45'", code: 'CN 45', label: "Cá nhân 45' (CN 45')", shortLabel: "CN 45'", durationMinutes: 45 },
  { value: '2HV', code: '2HV', label: "2HV/60' (2HV)", shortLabel: '2HV', durationMinutes: 60 },
];

export const PIANO_CURRICULUMS = [
  // Regular Piano curriculums (24 books from NHẬP KHÓA HỌC)
  { name: 'HP 1A', level: 'SC1', pricingGroup: 'SC1 & SC2', track: 'regular', order: 1, aliases: ['Happy Piano 1A', 'Happy Piano 1B', 'HP 1B'] },
  { name: 'Adv 1', level: 'SC2', pricingGroup: 'SC1 & SC2', track: 'regular', order: 2, aliases: ['Adventures Level 1', 'Adventures 1'] },
  { name: 'Adv 2A', level: 'SC2', pricingGroup: 'SC1 & SC2', track: 'regular', order: 3, aliases: ['Adventures Level 2A', 'Adventures 2A'] },
  { name: 'Adv 2B', level: 'SC3', pricingGroup: 'SC3 & CB1', track: 'regular', order: 4, aliases: ['Adventures Level 2B', 'Adventures 2B'] },
  { name: 'Acc 1A', level: 'SC1', pricingGroup: 'SC1 & SC2', track: 'regular', order: 5, aliases: ['Lesson Accelerated 1A', 'Accelerated 1A'] },
  { name: 'Acc 1B', level: 'SC2', pricingGroup: 'SC1 & SC2', track: 'regular', order: 6, aliases: ['Lesson Accelerated 1B', 'Accelerated 1B'] },
  { name: 'Acc 2A', level: 'SC2', pricingGroup: 'SC1 & SC2', track: 'regular', order: 7, aliases: ['Lesson Accelerated 2A', 'Accelerated 2A'] },
  { name: 'Acc 2B', level: 'SC3', pricingGroup: 'SC3 & CB1', track: 'regular', order: 8, aliases: ['Lesson Accelerated 2B', 'Accelerated 2B'] },
  { name: 'Adv 3A', level: 'CB1', pricingGroup: 'SC3 & CB1', track: 'regular', order: 9, aliases: ['Adventures Level 3A', 'Adventures 3A'] },
  { name: 'Adv 3B', level: 'CB2', pricingGroup: 'CB2 & CB3', track: 'regular', order: 10, aliases: ['Adventures Level 3B', 'Adventures 3B'] },
  { name: 'Adv 4', level: 'CB3', pricingGroup: 'CB2 & CB3', track: 'regular', order: 11, aliases: ['Adventures Level 4', 'Adventures 4'] },
  { name: 'Adv 5', level: 'TC1', pricingGroup: 'TC1', track: 'regular', order: 12, aliases: ['Adventures Level 5', 'Adventures 5'] },
  { name: 'Afred Adult 1', level: 'SC1', pricingGroup: 'SC1 & SC2', track: 'regular', order: 13, aliases: ['Alfred Adult 1', 'Alfreds Adult 1'] },
  { name: 'Afred Adult 2', level: 'SC3', pricingGroup: 'SC3 & CB1', track: 'regular', order: 14, aliases: ['Alfred Adult 2', 'Alfreds Adult 2'] },
  { name: 'Afred Adult 3', level: 'CB3', pricingGroup: 'CB2 & CB3', track: 'regular', order: 15, aliases: ['Alfred Adult 3', 'Alfreds Adult 3'] },
  { name: 'Classic', level: 'NC', pricingGroup: 'NC', track: 'regular', order: 16, aliases: ['Piano Classic'] },
  { name: 'Sonatinas 1', level: 'TC2', pricingGroup: 'TC2 & TC3', track: 'regular', order: 17, aliases: ['Sonatina 1'] },
  { name: 'Sonatinas 2', level: 'TC3', pricingGroup: 'TC2 & TC3', track: 'regular', order: 18, aliases: ['Sonatina 2'] },
  { name: 'Sonatinas 3', level: 'NC', pricingGroup: 'NC', track: 'regular', order: 19, aliases: ['Sonatina 3'] },
  { name: 'Sonatinas 4', level: 'NC', pricingGroup: 'NC', track: 'regular', order: 20, aliases: ['Sonatina 4'] },
  { name: 'Literature 1', level: 'TC2', pricingGroup: 'TC2 & TC3', track: 'regular', order: 21, aliases: [] },
  { name: 'Literature 2', level: 'TC3', pricingGroup: 'TC2 & TC3', track: 'regular', order: 22, aliases: [] },
  { name: 'Literature 3', level: 'NC', pricingGroup: 'NC', track: 'regular', order: 23, aliases: [] },
  { name: 'Literature 4', level: 'NC', pricingGroup: 'NC', track: 'regular', order: 24, aliases: [] },

  // Special Therapy Track (ĐB_CN_12b)
  { name: 'Đặc biệt (Trẻ trị liệu)', level: 'ĐB', pricingGroup: 'ĐB', track: 'special', order: 25, aliases: ['ĐB', 'Trẻ trị liệu', 'HS ngoài PC'] },

  // LCM Exam Prep Track (8 Grades)
  { name: 'LCM Grade 1', level: 'LCM 1', pricingGroup: 'LCM 1', track: 'lcm', order: 31, aliases: ['LCM 1'] },
  { name: 'LCM Grade 2', level: 'LCM 2', pricingGroup: 'LCM 2', track: 'lcm', order: 32, aliases: ['LCM 2'] },
  { name: 'LCM Grade 3', level: 'LCM 3', pricingGroup: 'LCM 3', track: 'lcm', order: 33, aliases: ['LCM 3'] },
  { name: 'LCM Grade 4', level: 'LCM 4', pricingGroup: 'LCM 4', track: 'lcm', order: 34, aliases: ['LCM 4'] },
  { name: 'LCM Grade 5', level: 'LCM 5', pricingGroup: 'LCM 5', track: 'lcm', order: 35, aliases: ['LCM 5'] },
  { name: 'LCM Grade 6', level: 'LCM 6', pricingGroup: 'LCM 6', track: 'lcm', order: 36, aliases: ['LCM 6'] },
  { name: 'LCM Grade 7', level: 'LCM 7', pricingGroup: 'LCM 7', track: 'lcm', order: 37, aliases: ['LCM 7'] },
  { name: 'LCM Grade 8', level: 'LCM 8', pricingGroup: 'LCM 8', track: 'lcm', order: 38, aliases: ['LCM 8'] },
];

// All 43 official courses from Sheet "NHẬP KHÓA HỌC" (15/12/2026_Up Web)
export const OFFICIAL_PIANO_COURSES = [
  // SC1 & SC2
  { name: 'SC1 & SC2_N_24b', pricingGroup: 'SC1 & SC2', classFormat: 'Nhóm', sessions: 24, price: 3500000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 1, showTuition: 1 },
  { name: 'SC1 & SC2_N_12b', pricingGroup: 'SC1 & SC2', classFormat: 'Nhóm', sessions: 12, price: 1770000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 1, showTuition: 1 },
  { name: 'SC1 & SC2_N_8b', pricingGroup: 'SC1 & SC2', classFormat: 'Nhóm', sessions: 8, price: 1230000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'SC1 & SC2_CN 30_12b', pricingGroup: 'SC1 & SC2', classFormat: "Cá nhân 30'", sessions: 12, price: 3060000, durationMinutes: 30, track: 'regular', subject: 'Piano', featured: 1, showTuition: 1 },

  // SC3 & CB1
  { name: 'SC3 & CB1_N_24b', pricingGroup: 'SC3 & CB1', classFormat: 'Nhóm', sessions: 24, price: 3650000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'SC3 & CB1_N_12b', pricingGroup: 'SC3 & CB1', classFormat: 'Nhóm', sessions: 12, price: 1850000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'SC3 & CB1_N_8b', pricingGroup: 'SC3 & CB1', classFormat: 'Nhóm', sessions: 8, price: 1280000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'SC3 & CB1_CN 30_12b', pricingGroup: 'SC3 & CB1', classFormat: "Cá nhân 30'", sessions: 12, price: 3120000, durationMinutes: 30, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'SC3 & CB1_2HV_12b', pricingGroup: 'SC3 & CB1', classFormat: '2HV', sessions: 12, price: 3240000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },

  // CB2 & CB3
  { name: 'CB2 & CB3_N_24b', pricingGroup: 'CB2 & CB3', classFormat: 'Nhóm', sessions: 24, price: 3780000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'CB2 & CB3_N_12b', pricingGroup: 'CB2 & CB3', classFormat: 'Nhóm', sessions: 12, price: 1900000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'CB2 & CB3_N_8b', pricingGroup: 'CB2 & CB3', classFormat: 'Nhóm', sessions: 8, price: 1325000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'CB2 & CB3_CN 30_12b', pricingGroup: 'CB2 & CB3', classFormat: "Cá nhân 30'", sessions: 12, price: 3180000, durationMinutes: 30, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'CB2 & CB3_2HV_12b', pricingGroup: 'CB2 & CB3', classFormat: '2HV', sessions: 12, price: 3300000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },

  // TC1
  { name: 'TC1_N_24b', pricingGroup: 'TC1', classFormat: 'Nhóm', sessions: 24, price: 3910000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'TC1_N_12b', pricingGroup: 'TC1', classFormat: 'Nhóm', sessions: 12, price: 1960000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'TC1_N_8b', pricingGroup: 'TC1', classFormat: 'Nhóm', sessions: 8, price: 1370000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'TC1_CN 30_12b', pricingGroup: 'TC1', classFormat: "Cá nhân 30'", sessions: 12, price: 3240000, durationMinutes: 30, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'TC1_2HV_12b', pricingGroup: 'TC1', classFormat: '2HV', sessions: 12, price: 3360000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },

  // TC2 & TC3
  { name: 'TC2 & TC3_N_24b', pricingGroup: 'TC2 & TC3', classFormat: 'Nhóm', sessions: 24, price: 4105000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'TC2 & TC3_N_12b', pricingGroup: 'TC2 & TC3', classFormat: 'Nhóm', sessions: 12, price: 2060000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'TC2 & TC3_N_8b', pricingGroup: 'TC2 & TC3', classFormat: 'Nhóm', sessions: 8, price: 1430000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'TC2 & TC3_CN 30_12b', pricingGroup: 'TC2 & TC3', classFormat: "Cá nhân 30'", sessions: 12, price: 3300000, durationMinutes: 30, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'TC2 & TC3_2HV_12b', pricingGroup: 'TC2 & TC3', classFormat: '2HV', sessions: 12, price: 3420000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },

  // NC (Nâng cao)
  { name: 'NC_CN 30_12b', pricingGroup: 'NC', classFormat: "Cá nhân 30'", sessions: 12, price: 3360000, durationMinutes: 30, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'NC_CN 45_12b', pricingGroup: 'NC', classFormat: "Cá nhân 45'", sessions: 12, price: 5040000, durationMinutes: 45, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },
  { name: 'NC_2HV_12b', pricingGroup: 'NC', classFormat: '2HV', sessions: 12, price: 3840000, durationMinutes: 60, track: 'regular', subject: 'Piano', featured: 0, showTuition: 1 },

  // ĐB (Đặc biệt / Trẻ trị liệu)
  { name: 'ĐB_CN_12b', pricingGroup: 'ĐB', classFormat: "Cá nhân 30'", sessions: 12, price: 3240000, durationMinutes: 30, track: 'special', subject: 'Piano', featured: 0, showTuition: 0 },

  // KHÓA LUYỆN THI LCM (Nhóm = 57b, 2HV & CN 45' = 30b)
  { name: 'LCM 1_N', pricingGroup: 'LCM 1', classFormat: 'Nhóm', sessions: 57, allowedSessions: [57, 30], price: 11465000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },
  { name: 'LCM 2_N', pricingGroup: 'LCM 2', classFormat: 'Nhóm', sessions: 57, allowedSessions: [57, 30], price: 11465000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },
  { name: 'LCM 3_N', pricingGroup: 'LCM 3', classFormat: 'Nhóm', sessions: 57, allowedSessions: [57, 30], price: 12180000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },
  { name: 'LCM 4_N', pricingGroup: 'LCM 4', classFormat: 'Nhóm', sessions: 57, allowedSessions: [57, 30], price: 12550000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },
  { name: 'LCM 5_N', pricingGroup: 'LCM 5', classFormat: 'Nhóm', sessions: 57, allowedSessions: [57, 30], price: 13350000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },
  { name: 'LCM 6_N', pricingGroup: 'LCM 6', classFormat: 'Nhóm', sessions: 57, allowedSessions: [57, 30], price: 13410000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },

  { name: 'LCM 1_2HV', pricingGroup: 'LCM 1', classFormat: '2HV', sessions: 30, allowedSessions: [30, 57], price: 10900000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },
  { name: 'LCM 2_2HV', pricingGroup: 'LCM 2', classFormat: '2HV', sessions: 30, allowedSessions: [30, 57], price: 10900000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },
  { name: 'LCM 3_2HV', pricingGroup: 'LCM 3', classFormat: '2HV', sessions: 30, allowedSessions: [30, 57], price: 11450000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },
  { name: 'LCM 4_2HV', pricingGroup: 'LCM 4', classFormat: '2HV', sessions: 30, allowedSessions: [30, 57], price: 11660000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },
  { name: 'LCM 5_2HV', pricingGroup: 'LCM 5', classFormat: '2HV', sessions: 30, allowedSessions: [30, 57], price: 12160000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },
  { name: 'LCM 6_2HV', pricingGroup: 'LCM 6', classFormat: '2HV', sessions: 30, allowedSessions: [30, 57], price: 12210000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },
  { name: 'LCM 7_2HV', pricingGroup: 'LCM 7', classFormat: '2HV', sessions: 30, allowedSessions: [30, 57], price: 12720000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },
  { name: 'LCM 8_2HV', pricingGroup: 'LCM 8', classFormat: '2HV', sessions: 30, allowedSessions: [30, 57], price: 12780000, durationMinutes: 60, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },

  { name: 'LCM 7,8_CN 45', pricingGroup: 'LCM 7 & 8', pricingGroups: ['LCM 7', 'LCM 8'], classFormat: "Cá nhân 45'", sessions: 30, allowedSessions: [30, 57], price: 15500000, durationMinutes: 45, track: 'lcm', subject: 'Piano LCM', featured: 0, showTuition: 1 },
];

// Legacy course names in older DB seeds -> new official course name mapping
export const LEGACY_TO_OFFICIAL_COURSE_MAP = {
  'Piano Nhóm 24b_SC1 & 2': 'SC1 & SC2_N_24b',
  'Piano Nhóm 12b_SC1 & 2': 'SC1 & SC2_N_12b',
  'Piano Nhóm 8b_SC1 & 2': 'SC1 & SC2_N_8b',
  'Piano Cá nhân 12b_SC 1&2': 'SC1 & SC2_CN 30_12b',
  'Piano Nhóm 24b_SC3 & CB1': 'SC3 & CB1_N_24b',
  'Piano Nhóm 12b_SC3 & CB1': 'SC3 & CB1_N_12b',
  'Piano Nhóm 8b_SC3 & CB1': 'SC3 & CB1_N_8b',
  'Piano Cá nhân 12b_SC3 & CB1': 'SC3 & CB1_CN 30_12b',
  'Piano 2HV 12b_SC3 & CB1': 'SC3 & CB1_2HV_12b',
  'Piano Nhóm 24b_CB 2&3': 'CB2 & CB3_N_24b',
  'Piano Nhóm 12b_CB 2&3': 'CB2 & CB3_N_12b',
  'Piano Nhóm 8b_CB 2&3': 'CB2 & CB3_N_8b',
  'Piano Cá nhân 12b_CB 2&3': 'CB2 & CB3_CN 30_12b',
  'Piano 2HV 12b_CB 2&3': 'CB2 & CB3_2HV_12b',
  'Piano Nhóm 24b_TC1': 'TC1_N_24b',
  'Piano Nhóm 12b_TC1': 'TC1_N_12b',
  'Piano Nhóm 8b_TC1': 'TC1_N_8b',
  'Piano Cá nhân 12b_TC1': 'TC1_CN 30_12b',
  'Piano 2HV 12b_TC1': 'TC1_2HV_12b',
  'Piano Nhóm 24b_TC 2&3': 'TC2 & TC3_N_24b',
  'Piano Nhóm 12b_TC 2&3': 'TC2 & TC3_N_12b',
  'Piano Nhóm 8b_TC 2&3': 'TC2 & TC3_N_8b',
  'Piano Cá nhân 12b_TC 2&3': 'TC2 & TC3_CN 30_12b',
  'Piano 2HV 12b_TC 2&3': 'TC2 & TC3_2HV_12b',
  'Piano Cá nhân 12b_NC': 'NC_CN 30_12b',
  'Piano 2HV 12b_NC': 'NC_2HV_12b',
  'Piano CÁ NHÂN 12b_ĐB': 'ĐB_CN_12b',
};

function normKey(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normCompact(s) {
  return normKey(s).replace(/[\s'’_-]+/g, '');
}

export function isIndividualClassFormat(fmt = '') {
  const s = normKey(fmt);
  return s.startsWith('cá nhân') || s.startsWith('ca nhan') || s.startsWith('cn');
}

export function normalizeClassFormat(raw = '', preferredLevel = '') {
  const s = normKey(raw);
  if (!s) return "Cá nhân 30'";
  if (s === 'n' || s === 'nhóm' || s === 'nhom' || s.includes('nhóm') || s.includes('nhom')) return 'Nhóm';
  if (s === '2hv' || s.includes('2hv') || s.includes('2 hv')) return '2HV';
  if (s.includes('45')) return "Cá nhân 45'";
  if (s.includes('30')) return "Cá nhân 30'";
  if (s.startsWith('cá nhân') || s.startsWith('ca nhan') || s === 'cn') {
    const lv = normKey(preferredLevel);
    if (lv === 'lcm 7' || lv === 'lcm 8') return "Cá nhân 45'";
    return "Cá nhân 30'";
  }
  return String(raw).trim();
}

export function findCurriculumInfo(curriculumName = '') {
  const raw = String(curriculumName || '').trim();
  if (!raw) return null;
  const k = normKey(raw);
  const compact = normCompact(raw);

  for (const item of PIANO_CURRICULUMS) {
    if (normKey(item.name) === k || normCompact(item.name) === compact) return item;
    for (const alias of item.aliases || []) {
      if (normKey(alias) === k || normCompact(alias) === compact) return item;
    }
  }
  return null;
}

export function getPricingGroupForLevel(level = '') {
  const compact = normCompact(level);
  if (!compact) return '';
  if (compact === 'sc1' || compact === 'sc2' || compact === 'sc1&2' || compact === 'sc1&sc2') return 'SC1 & SC2';
  if (compact === 'sc3' || compact === 'cb1' || compact === 'sc3&cb1') return 'SC3 & CB1';
  if (compact === 'cb2' || compact === 'cb3' || compact === 'cb2&3' || compact === 'cb2&cb3') return 'CB2 & CB3';
  if (compact === 'tc1') return 'TC1';
  if (compact === 'tc2' || compact === 'tc3' || compact === 'tc2&3' || compact === 'tc2&tc3') return 'TC2 & TC3';
  if (compact === 'nc') return 'NC';
  if (compact === 'đb' || compact === 'db') return 'ĐB';
  const lcmMatch = compact.match(/^lcm(\d)$/);
  if (lcmMatch) return `LCM ${lcmMatch[1]}`;
  return '';
}

function courseMatchesPricingGroup(course, pricingGroup) {
  if (!pricingGroup) return false;
  if (course.pricingGroup === pricingGroup) return true;
  if (Array.isArray(course.pricingGroups) && course.pricingGroups.includes(pricingGroup)) return true;
  return false;
}

export function getAllowedFormatsForCurriculum(curriculumName = '', fallbackLevel = '') {
  const info = findCurriculumInfo(curriculumName);
  const pricingGroup = info ? info.pricingGroup : getPricingGroupForLevel(fallbackLevel);
  if (!pricingGroup) return CLASS_FORMATS.map((f) => f.value);

  const allowed = [];
  for (const c of OFFICIAL_PIANO_COURSES) {
    if (courseMatchesPricingGroup(c, pricingGroup) && !allowed.includes(c.classFormat)) {
      allowed.push(c.classFormat);
    }
  }
  return allowed.length ? allowed : CLASS_FORMATS.map((f) => f.value);
}

export function getAllowedSessionsForSelection(curriculumName = '', classFormat = '', fallbackLevel = '') {
  const info = findCurriculumInfo(curriculumName);
  const pricingGroup = info ? info.pricingGroup : getPricingGroupForLevel(fallbackLevel);
  if (!pricingGroup) return [8, 12, 24];

  const normFmt = normalizeClassFormat(classFormat, info?.level || fallbackLevel);
  const sessions = [];
  for (const c of OFFICIAL_PIANO_COURSES) {
    if (courseMatchesPricingGroup(c, pricingGroup) && c.classFormat === normFmt) {
      const list = Array.isArray(c.allowedSessions) ? c.allowedSessions : [c.sessions];
      for (const s of list) {
        if (!sessions.includes(s)) sessions.push(s);
      }
    }
  }
  return sessions.length ? sessions : [12];
}

/**
 * Given (curriculumName, classFormat, sessionsCount) — and optional fallbackLevel —
 * automatically resolves the exact official course, level, tuition fee, per-session fee,
 * adjusted format/sessions (when upgrading across levels where old format is unavailable).
 */
export function resolvePianoCourse({
  curriculumName = '',
  classFormat = '',
  sessionsCount = 0,
  fallbackLevel = '',
  dbCourses = [],
} = {}) {
  const currInfo = findCurriculumInfo(curriculumName);
  const pricingGroup = currInfo ? currInfo.pricingGroup : getPricingGroupForLevel(fallbackLevel);
  if (!pricingGroup) return null;

  const level = currInfo ? currInfo.level : String(fallbackLevel || '').trim() || pricingGroup;
  const allowedFormats = getAllowedFormatsForCurriculum(curriculumName, level);
  const requestedFormat = normalizeClassFormat(classFormat, level);

  // If current format is no longer valid at the new level (e.g., upgrading from TC3 Nhóm -> NC, or LCM 6 Nhóm -> LCM 7),
  // automatically pick the most appropriate format for the new level.
  let resolvedFormat = requestedFormat;
  let formatAutoAdjusted = false;
  if (!allowedFormats.includes(resolvedFormat)) {
    if (isIndividualClassFormat(resolvedFormat) && allowedFormats.includes("Cá nhân 45'")) {
      resolvedFormat = "Cá nhân 45'";
    } else if (isIndividualClassFormat(resolvedFormat) && allowedFormats.includes("Cá nhân 30'")) {
      resolvedFormat = "Cá nhân 30'";
    } else if (resolvedFormat === 'Nhóm' && allowedFormats.includes('2HV')) {
      resolvedFormat = '2HV';
    } else {
      resolvedFormat = allowedFormats[0];
    }
    formatAutoAdjusted = true;
  }

  const allowedSessions = getAllowedSessionsForSelection(curriculumName, resolvedFormat, level);
  const reqSessNum = Number(sessionsCount) || 0;
  let resolvedSessions = reqSessNum;
  let sessionsAutoAdjusted = false;

  if (!allowedSessions.includes(resolvedSessions)) {
    // Prefer default first package for this group + format (e.g., 24 or 12 for regular, 57 for LCM N, 30 for LCM 2HV)
    const matchingCourses = OFFICIAL_PIANO_COURSES.filter(
      (c) => courseMatchesPricingGroup(c, pricingGroup) && c.classFormat === resolvedFormat
    );
    const defaultCourse = matchingCourses[0];
    resolvedSessions = defaultCourse ? defaultCourse.sessions : allowedSessions[0];
    sessionsAutoAdjusted = reqSessNum > 0 && reqSessNum !== resolvedSessions;
  }

  const matchedRule =
    OFFICIAL_PIANO_COURSES.find(
      (c) =>
        courseMatchesPricingGroup(c, pricingGroup) &&
        c.classFormat === resolvedFormat &&
        (c.sessions === resolvedSessions || (Array.isArray(c.allowedSessions) && c.allowedSessions.includes(resolvedSessions)))
    ) ||
    OFFICIAL_PIANO_COURSES.find(
      (c) => courseMatchesPricingGroup(c, pricingGroup) && c.classFormat === resolvedFormat
    );

  if (!matchedRule) return null;

  const finalSessions = matchedRule.track === 'lcm'
    ? (reqSessNum && Array.isArray(matchedRule.allowedSessions) && matchedRule.allowedSessions.includes(reqSessNum)
        ? reqSessNum
        : matchedRule.sessions)
    : matchedRule.sessions;

  // Match against live DB course list if provided (prefer live DB price in case admin manually edited it in /courses)
  const matchedDbCourse = Array.isArray(dbCourses)
    ? dbCourses.find((c) => normKey(c.name) === normKey(matchedRule.name)) || null
    : null;

  const price = matchedDbCourse && Number(matchedDbCourse.price) > 0 ? Number(matchedDbCourse.price) : matchedRule.price;
  const feePerSession = Math.round(price / Math.max(1, finalSessions));

  return {
    matched: true,
    curriculumName: currInfo ? currInfo.name : String(curriculumName || '').trim(),
    level,
    pricingGroup,
    track: matchedRule.track,
    subject: matchedDbCourse?.subject || matchedRule.subject,
    department: 'Âm nhạc',
    courseId: matchedDbCourse ? matchedDbCourse.id : null,
    courseName: matchedRule.name,
    classFormat: resolvedFormat,
    sessionsCount: finalSessions,
    durationMinutes: matchedRule.durationMinutes,
    tuitionFee: price,
    feePerSession,
    allowedFormats,
    allowedSessions,
    formatAutoAdjusted,
    sessionsAutoAdjusted,
  };
}
