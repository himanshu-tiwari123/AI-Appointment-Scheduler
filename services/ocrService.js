const Tesseract = require('tesseract.js');

/**
 * Perform OCR on image buffer
 */
exports.performOCR = async (imageBuffer) => {
  try {
    const { data } = await Tesseract.recognize(
      imageBuffer,
      'eng',
      {
        logger: m => console.log(m) // Optional: log progress
      }
    );
    
    const rawText = data.text.trim();
    const confidence = data.confidence / 100; // Convert to 0-1 scale
    
    if (!rawText) {
      throw new Error('No text detected in image');
    }
    
    return {
      raw_text: rawText,
      confidence: parseFloat(confidence.toFixed(2))
    };
  } catch (error) {
    console.error('OCR Error:', error);
    throw new Error('Failed to extract text from image');
  }
};