'use strict';

// Deterministic bilingual heuristic router for DEMO mode only.
// Live mode uses the LLM router in src/prompts.js.
const CUES = [
  // Traveller profile / party composition
  /\b(?:child(?:ren)?|kid(?:s)?|baby|toddler|elderly|senior(?:s)?|family|families|couple|group of \d+|(?:[2-9]|\d{2,}) people|(?:[2-9]|\d{2,}) travellers?)\b|trẻ em|em bé|bé\s*\d*|người lớn tuổi|gia đình|cặp đôi|nhóm\s*\d+|(?:[2-9]|\d{2,}) người|đoàn/i,
  // Food and dietary requirements
  /\b(?:vegetarian|vegan|halal|allerg(?:y|ic)|gluten[- ]free|dietary restriction|food restriction)\b|ăn chay|halal|dị ứng|không gluten|ăn kiêng/i,
  // Mobility / health / accessibility
  /\b(?:wheelchair|limited mobility|limited walking|mobility issue|motion sickness|altitude sickness|avoid hiking|accessibility)\b|xe lăn|hạn chế đi bộ|say sóng|sợ độ cao|sợ muỗi|khó di chuyển/i,
  // Weather and contingency planning
  /\b(?:bad weather|weather|rain(?:y)?|rainstorm|backup plan|alternative plan|contingency plan)\b|mưa|thời tiết|phương án dự phòng|kế hoạch thay thế/i,
  // Remote work / connectivity
  /\b(?:wi[- ]?fi|remote work|work remotely|work online|internet access)\b|làm việc từ xa|làm việc online|wifi/i,
  // Complex transport / itinerary structure
  /\b(?:multiple cities|several destinations|multi[- ]city|across the country|public transport|connecting flights)\b|nhiều thành phố|nhiều tỉnh|nhiều điểm đến|di chuyển liên tỉnh/i,
  // Explicit budget / spending constraints
  /\b(?:budget|under \$|within \$|spend no more than|cost limit|low[- ]cost)\b|ngân sách|không vượt quá|chi phí tối đa|tiết kiệm/i,
];

const LONG_TRIP = /\b(?:1[4-9]|[2-9]\d)\s*[- ]?days?\b|\b(?:two|three|four)\s+weeks?\b|(?:1[4-9]|[2-9]\d)\s*ngày\b/i;
const MULTI_DAY = /\b\d+\s*[- ]?days?\b|\b(?:two|three|four|five|six|seven|eight|nine|ten)\s+days?\b|\b\d+\s*ngày\b|\b\d+\s*đêm\b/i;
const ITINERARY = /\b(?:itinerary|travel plan|trip plan|plan a trip|daily plan|schedule|route)\b|lịch trình|kế hoạch du lịch|thiết kế chuyến đi/i;

function rulesLevel(input) {
  const text = String(input || '').normalize('NFC');
  const cueCount = CUES.reduce((count, re) => count + Number(re.test(text)), 0);

  // A very long trip is inherently more demanding; two or more distinct
  // constraint categories also indicate a complex request.
  if (LONG_TRIP.test(text) || cueCount >= 2) return 'complex';

  // Multi-day planning, a budget, or an explicit itinerary is at least medium.
  if (MULTI_DAY.test(text) || cueCount === 1 || ITINERARY.test(text)) return 'medium';

  return 'simple';
}

module.exports = { rulesLevel, CUES };
