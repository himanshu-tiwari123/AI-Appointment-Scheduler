const express = require('express');
const router = express.Router();
const multer = require('multer');
const appointmentController = require('../controllers/appointmentController');

const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

// Step 1: OCR/Text Extraction
router.post('/ocr', upload.single('image'), appointmentController.extractText);

// Step 2: Entity Extraction
router.post('/extract-entities', appointmentController.extractEntities);

// Step 3: Normalization
router.post('/normalize', appointmentController.normalize);

// Step 4: Final Appointment JSON
router.post('/finalize', appointmentController.finalizeAppointment);

// Complete pipeline (all steps in one)
router.post('/schedule', upload.single('image'), appointmentController.scheduleAppointment);

module.exports = router;