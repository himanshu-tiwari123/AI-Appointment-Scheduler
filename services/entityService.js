// openai_entity_extractor.js
require('dotenv').config();
if (!process.env.OPENAI_API_KEY) {
  throw new Error('OPENAI_API_KEY is not set in environment variables');
}

const { OpenAI } = require("openai");
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// Department mapping for normalization (kept yours)
const departmentMap = {
  dentist: "Dentistry",
  dental: "Dentistry",
  teeth: "Dentistry",
  doctor: "General Medicine",
  general: "General Medicine",
  physician: "General Medicine",
  cardio: "Cardiology",
  heart: "Cardiology",
  ortho: "Orthopedics",
  bone: "Orthopedics",
  skin: "Dermatology",
  derma: "Dermatology",
  eye: "Ophthalmology",
  vision: "Ophthalmology",
  ent: "ENT",
  ear: "ENT",
  nose: "ENT",
  throat: "ENT",
};

/**
 * Normalize department keyword to a friendly name (returns null if no match)
 */
function normalizeDepartment(rawDept) {
  if (!rawDept) return null;
  const lower = rawDept.toLowerCase();
  // If user gives "cardiology" or "Cardio", try to find substring match
  for (const [key, val] of Object.entries(departmentMap)) {
    if (lower.includes(key)) return val;
  }
  // If exact match to one of the normalized values, return it
  const normalizedValues = new Set(Object.values(departmentMap).map(v => v.toLowerCase()));
  if (normalizedValues.has(lower)) {
    // return proper-cased value from mapping
    for (const v of Object.values(departmentMap)) if (v.toLowerCase() === lower) return v;
  }
  return null;
}

/**
 * Extract entities using OpenAI chat completion
 */
exports.extractEntities = async (text) => {
  try {
    const systemPrompt = `You are an assistant that extracts appointment booking information.
Return EXACTLY one JSON object and nothing else with the following fields:
- date_phrase: the date mentioned (string or null)
- time_phrase: the time mentioned (string or null)
- department: the medical department or doctor type (string or null)

If any information is missing, set that field to null. Examples:
- "tomorrow" -> date_phrase: "tomorrow"
- "3pm" -> time_phrase: "3pm"
Return only JSON, nothing else.`;

    const userPrompt = `Input text:
"${text}"`;

    const model = process.env.OPENAI_MODEL || "gpt-3.5-turbo";
    const resp = await openai.chat.completions.create({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      max_tokens: 512,
      temperature: 0,
    });

    const raw = resp.choices?.[0]?.message?.content ?? "";
    const cleaned = raw.trim().replace(/^[`"'“”\s]+|[`"'“”\s]+$/g, "");

    // Try direct JSON parse, otherwise extract JSON substring
    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch (err) {
      const jsonMatch = cleaned.match(/(\{[\s\S]*\})/);
      if (jsonMatch) {
        try {
          parsed = JSON.parse(jsonMatch[1]);
        } catch (err2) {
          throw new Error("Model returned non-parsable JSON");
        }
      } else {
        throw new Error("Model did not return JSON");
      }
    }

    // Ensure fields exist (if missing set to null)
    const date_phrase = parsed.date_phrase ?? null;
    const time_phrase = parsed.time_phrase ?? null;
    // Normalize department if possible (model may return synonyms or raw words)
    const deptRaw = parsed.department ?? null;
    const department = normalizeDepartment(deptRaw) || (deptRaw ? deptRaw : null);

    // If any of the three is missing, mirror your previous behavior: needs_clarification
    if (!date_phrase || !time_phrase || !department) {
      return {
        status: "needs_clarification",
        message: "Ambiguous date/time or department",
        partial_entities: { date_phrase, time_phrase, department },
        model_text: raw,
      };
    }

    return {
      entities: { date_phrase, time_phrase, department },
      entities_confidence: 0.85,
      model_text: raw,
    };
  } catch (error) {
    console.error("Entity Extraction Error:", error?.message ?? error);
    // Fallback to simple regex extraction
    return this.fallbackExtraction(text);
  }
};

/**
 * Fallback extraction using regex patterns (improved to return normalized department)
 */
exports.fallbackExtraction = (text) => {
  const lowerText = (text || "").toLowerCase();

  // Extract date phrases
  const datePatterns = [
    /\btomorrow\b/i,
    /\btoday\b/i,
    /\bnext\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
    /\bthis\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
    /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/,
    /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b/i,
  ];

  let date_phrase = null;
  for (const pattern of datePatterns) {
    const match = text.match(pattern);
    if (match) {
      date_phrase = match[0];
      break;
    }
  }

  // Extract time phrases
  const timePatterns = [
    /\b\d{1,2}:\d{2}\s*(am|pm)?\b/i,
    /\b\d{1,2}\s*(am|pm)\b/i,
    /\b\d{1,2}\s*o'?clock\b/i,
  ];

  let time_phrase = null;
  for (const pattern of timePatterns) {
    const match = text.match(pattern);
    if (match) {
      time_phrase = match[0];
      break;
    }
  }

  // Extract department (try to return normalized friendly name)
  let department = null;
  for (const [key, value] of Object.entries(departmentMap)) {
    if (lowerText.includes(key)) {
      department = value; // return normalized value, not key
      break;
    }
  }

  if (!date_phrase || !time_phrase || !department) {
    return {
      status: "needs_clarification",
      message: "Ambiguous date/time or department",
      partial_entities: { date_phrase, time_phrase, department },
    };
  }

  return {
    entities: { date_phrase, time_phrase, department },
    entities_confidence: 0.70,
  };
};

exports.departmentMap = departmentMap;
