// filename: openai_normalizer.js
const { OpenAI } = require("openai"); // official OpenAI Node.js client
const moment = require("moment-timezone");

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const TIMEZONE = "Asia/Kolkata";

/**
 * Normalize date and time phrases to ISO format using OpenAI chat completions
 */
exports.normalize = async (datePhrase, timePhrase) => {
  try {
    const currentDate = moment.tz(TIMEZONE).format("YYYY-MM-DD");
    const currentTime = moment.tz(TIMEZONE).format("HH:mm");

    // Choose a model you have access to:
    // - "gpt-3.5-turbo" is the cheapest commonly-available chat model
    // - "gpt-4o-mini" (or other newer models) may be available and faster/stronger if you have access
    const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

    const systemPrompt = `You are a date/time normalization assistant. Today's date is ${currentDate} and current time is ${currentTime} in Asia/Kolkata timezone. Always return EXACTLY one JSON object and nothing else. The object must contain:
- "date": ISO date (YYYY-MM-DD)
- "time": 24-hour time (HH:MM)`;

    const userPrompt = `Convert the following appointment request to ISO format:
- Date phrase: "${datePhrase}"
- Time phrase: "${timePhrase}"

Examples:
- "next Friday" -> calculate the next Friday from ${currentDate}
- "tomorrow" -> calculate tomorrow's date
- "3pm" -> "15:00"
- "3:30 pm" -> "15:30"

Return ONLY the JSON object, nothing else.`;

    // Create chat completion
    const resp = await client.chat.completions.create({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      max_tokens: 600,
      temperature: 0, // deterministic
    });

    // Extract text from response
    const text = resp.choices?.[0]?.message?.content ?? "";
    // Some model responses may include surrounding backticks or triple quotes; sanitize:
    const cleaned = text.trim().replace(/^[`"'\s]+|[`"'\s]+$/g, "");

    // Attempt to parse JSON
    let normalized;
    try {
      normalized = JSON.parse(cleaned);
    } catch (err) {
      // If model returned something not strictly JSON, try to find JSON substring
      const jsonMatch = cleaned.match(/(\{[\s\S]*\})/);
      if (jsonMatch) {
        try {
          normalized = JSON.parse(jsonMatch[1]);
        } catch (err2) {
          throw new Error("Model returned non-parseable JSON");
        }
      } else {
        throw new Error("Model returned non-JSON content");
      }
    }

    // Validate
    if (!this.isValidDate(normalized.date) || !this.isValidTime(normalized.time)) {
      return {
        status: "needs_clarification",
        message: "Could not parse date/time accurately",
        model_text: text,
      };
    }

    return {
      normalized: {
        date: normalized.date,
        time: normalized.time,
        tz: TIMEZONE,
      },
      normalization_confidence: 0.90,
      model_text: text,
    };
  } catch (error) {
    console.error("Normalization Error:", error?.message ?? error);
    // fallback
    return this.fallbackNormalization(datePhrase, timePhrase);
  }
};

/**
 * Fallback normalization using moment.js (kept from your original)
 */
exports.fallbackNormalization = (datePhrase, timePhrase) => {
  try {
    const now = moment.tz(TIMEZONE);
    let date;

    const dateLower = (datePhrase || "").toLowerCase();

    if (dateLower.includes("tomorrow")) {
      date = now.clone().add(1, "day");
    } else if (dateLower.includes("today")) {
      date = now.clone();
    } else if (dateLower.includes("next")) {
      const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
      const dayMatch = days.find((day) => dateLower.includes(day));
      if (dayMatch) {
        const targetDay = days.indexOf(dayMatch);
        const currentDay = now.day();
        let daysToAdd = targetDay - currentDay;
        if (daysToAdd <= 0) daysToAdd += 7;
        date = now.clone().add(daysToAdd, "days");
      } else {
        date = now.clone().add(7, "days");
      }
    } else {
      date = moment.tz(datePhrase, ["YYYY-MM-DD", "MM/DD/YYYY", "DD/MM/YYYY", "MMMM D", "MMM D"], TIMEZONE);
      if (!date.isValid()) {
        return {
          status: "needs_clarification",
          message: "Could not parse date",
        };
      }
    }

    // Parse time phrase
    const timeLower = (timePhrase || "").toLowerCase().replace(/\s+/g, "");
    let time;

    if (timeLower.match(/^\d{1,2}(am|pm)$/)) {
      const hour = parseInt(timeLower, 10);
      const isPM = timeLower.includes("pm");
      let hour24 = hour;
      if (isPM && hour !== 12) hour24 += 12;
      if (!isPM && hour === 12) hour24 = 0;
      time = `${hour24.toString().padStart(2, "0")}:00`;
    } else if (timeLower.match(/^\d{1,2}:\d{2}(am|pm)?$/)) {
      const match = timeLower.match(/^(\d{1,2}):(\d{2})(am|pm)?$/);
      let hour = parseInt(match[1], 10);
      const min = parseInt(match[2], 10);
      const ampm = match[3];
      if (ampm === "pm" && hour !== 12) hour += 12;
      if (ampm === "am" && hour === 12) hour = 0;
      time = `${hour.toString().padStart(2, "0")}:${min.toString().padStart(2, "0")}`;
    } else {
      return {
        status: "needs_clarification",
        message: "Could not parse time",
      };
    }

    return {
      normalized: {
        date: date.format("YYYY-MM-DD"),
        time,
        tz: TIMEZONE,
      },
      normalization_confidence: 0.80,
    };
  } catch (error) {
    console.error("Fallback Normalization Error:", error);
    return {
      status: "needs_clarification",
      message: "Could not parse date/time",
    };
  }
};

/**
 * Validate date format
 */
exports.isValidDate = (dateString) => {
  const date = moment(dateString, "YYYY-MM-DD", true);
  return date.isValid();
};

/**
 * Validate time format
 */
exports.isValidTime = (timeString) => {
  const time = moment(timeString, "HH:mm", true);
  return time.isValid();
};
