/**
 * Format time for display
 * @param {Date|Object} date - Date object or Firebase timestamp
 * @returns {string} Formatted time string
 */
export const formatTime = (date) => {
  if (!date) return '';
  const d = date.toDate ? date.toDate() : new Date(date);
  return d.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
};

/**
 * Format date for display - shows time if today, date if not today
 * @param {Date|Object} date - Date object or Firebase timestamp
 * @returns {string} Formatted date string
 */
export const formatDate = (date) => {
  if (!date) return '';
  const d = date.toDate ? date.toDate() : new Date(date);
  const now = new Date();
  const today = now.toDateString();
  const messageDate = d.toDateString();
  
  if (messageDate === today) {
    return formatTime(date);
  } else {
    return d.toLocaleDateString();
  }
};

/**
 * Get deadline urgency information
 * @param {Date} deadlineDate - Deadline date
 * @returns {Object} Object with urgency level, color, text, and time remaining
 */
export const getDeadlineUrgency = (deadlineDate) => {
  if (!deadlineDate) {
    return {
      level: 'none',
      color: '#6b7280',
      text: 'No deadline',
      timeRemaining: null
    };
  }

  const now = new Date();
  const diffInMs = deadlineDate - now;
  const diffInHours = diffInMs / (1000 * 60 * 60);
  const diffInDays = diffInHours / 24;

  // Deadline has passed
  if (diffInMs < 0) {
    const overdueDays = Math.abs(Math.floor(diffInDays));
    const overdueHours = Math.abs(Math.floor(diffInHours % 24));
    
    return {
      level: 'overdue',
      color: '#dc2626',
      text: overdueDays > 0 ? `${overdueDays}d overdue` : `${overdueHours}h overdue`,
      timeRemaining: diffInMs,
      isOverdue: true
    };
  }

  // Less than 2 hours - Critical
  if (diffInHours < 2) {
    const minutes = Math.floor(diffInMs / (1000 * 60));
    return {
      level: 'critical',
      color: '#dc2626',
      text: `${minutes}m left`,
      timeRemaining: diffInMs,
      isUrgent: true
    };
  }

  // Less than 6 hours - High urgency
  if (diffInHours < 6) {
    const hours = Math.floor(diffInHours);
    return {
      level: 'high',
      color: '#ea580c',
      text: `${hours}h left`,
      timeRemaining: diffInMs,
      isUrgent: true
    };
  }

  // Less than 24 hours - Medium urgency
  if (diffInHours < 24) {
    const hours = Math.floor(diffInHours);
    return {
      level: 'medium',
      color: '#d97706',
      text: `${hours}h left`,
      timeRemaining: diffInMs
    };
  }

  // Less than 3 days - Low urgency
  if (diffInDays < 3) {
    const days = Math.floor(diffInDays);
    return {
      level: 'low',
      color: '#059669',
      text: `${days}d left`,
      timeRemaining: diffInMs
    };
  }

  // More than 3 days - No urgency
  const days = Math.floor(diffInDays);
  return {
    level: 'none',
    color: '#6b7280',
    text: `${days}d left`,
    timeRemaining: diffInMs
  };
}; 