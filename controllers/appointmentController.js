const ocrService = require('../services/ocrService');
const entityService = require('../services/entityService');
const normalizationService = require('../services/normalizationService');
const appointmentService = require('../services/appointmentService');

// Step 1: Extract text from image or accept text input
exports.extractText = async (req, res, next) => {
  try {
    let result;
    
    if (req.file) {
      // Image upload - perform OCR
      result = await ocrService.performOCR(req.file.buffer);
    } else if (req.body.text) {
      // Text input
      result = {
        raw_text: req.body.text,
        confidence: 0.95 // Higher confidence for direct text
      };
    } else {
      return res.status(400).json({
        status: 'error',
        message: 'Please provide either text or image'
      });
    }
    
    res.json({
      status: 'success',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

// Step 2: Extract entities from text
exports.extractEntities = async (req, res, next) => {
  try {
    const { text } = req.body;
    
    if (!text) {
      return res.status(400).json({
        status: 'error',
        message: 'Text is required'
      });
    }
    
    const result = await entityService.extractEntities(text);
    res.json({
      status: 'success',
      data: {
        entities: result.entities,
        confidence: result.entities_confidence
      }
    });
  } catch (error) {
    next(error);
  }
};

// Step 3: Normalize date/time
exports.normalize = async (req, res, next) => {
  try {
    const { date_phrase, time_phrase } = req.body;
    
    if (!date_phrase || !time_phrase) {
      return res.status(400).json({
        status: 'error',
        message: 'date_phrase and time_phrase are required'
      });
    }
    
    const result = await normalizationService.normalize(date_phrase, time_phrase);
     res.json({
      normalized: result.normalized,
      normalization_confidence: result.normalization_confidence
    });
  } catch (error) {
    next(error);
  }
};

// Step 4: Finalize appointment
exports.finalizeAppointment = async (req, res, next) => {
  try {
    const { entities, normalized } = req.body;
    
    if (!entities || !normalized) {
      return res.status(400).json({
        status: 'error',
        message: 'entities and normalized data are required'
      });
    }
    
    const result = appointmentService.finalizeAppointment(entities, normalized);
    res.json({
      status: 'success',
      data: {
        appointment: result.appointment,
        confirmation: result.confirmation
      }
    });
  } catch (error) {
    next(error);
  }
};

// Complete pipeline: All steps in one endpoint
exports.scheduleAppointment = async (req, res, next) => {
  try {
    // Step 1: Extract text
    let text;
    if (req.file) {
      const ocrResult = await ocrService.performOCR(req.file.buffer);
      text = ocrResult.raw_text;
    } else if (req.body.text) {
      text = req.body.text;
    } else {
      return res.status(400).json({
        status: 'error',
        message: 'Please provide either text or image'
      });
    }
    
    // Step 2: Extract entities
    const entityResult = await entityService.extractEntities(text);
    
    // Check for guardrail condition
    if (entityResult.status === 'needs_clarification') {
      return res.json(entityResult);
    }
    
    const { entities } = entityResult;
    
    // Step 3: Normalize
    const normalizedResult = await normalizationService.normalize(
      entities.date_phrase,
      entities.time_phrase
    );
    
    // Check for normalization guardrail
    if (normalizedResult.status === 'needs_clarification') {
      return res.json(normalizedResult);
    }
    
    // Step 4: Finalize
    const finalResult = appointmentService.finalizeAppointment(
      entities,
      normalizedResult.normalized
    );
    
    res.json({
      status: 'success',
      data: {
        appointment: finalResult.appointment,
        confirmation: finalResult.confirmation
      }
    });
  } catch (error) {
    next(error);
  }
};