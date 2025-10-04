const { departmentMap } = require('./entityService');

/**
 * Finalize appointment with all extracted and normalized data
 */
exports.finalizeAppointment = (entities, normalized) => {
  try {
    // Normalize department name
    const departmentKey = entities.department.toLowerCase();
    const departmentName = departmentMap[departmentKey] || 
                          entities.department.charAt(0).toUpperCase() + 
                          entities.department.slice(1);

    return {
      appointment: {
        department: departmentName,
        date: normalized.date,
        time: normalized.time,
        tz: normalized.tz
      },
      status: 'ok'
    };
  } catch (error) {
    console.error('Finalization Error:', error);
    return {
      status: 'needs_clarification',
      message: 'Failed to finalize appointment'
    };
  }
};