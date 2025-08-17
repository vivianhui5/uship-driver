

import { getConnectAccountStatus } from '../services/paymentService';

/**
 * Check if a driver has a properly set up Stripe account
 * @param {string} driverId - The driver's ID
 * @returns {Promise<{isConnected: boolean, status: string, message: string}>}
 */
export const checkDriverStripeStatus = async (driverId) => {
  try {
    if (!driverId) {
      return {
        isConnected: false,
        status: 'no_driver_id',
        message: 'Driver ID not provided'
      };
    }

    // Use the existing service but simplify the logic
    const stripeStatus = await getConnectAccountStatus(driverId);
    
    // Simply check if stripeConnectAccountId exists
    const hasStripeAccount = !!stripeStatus.isConnected;
    
    return {
      isConnected: hasStripeAccount,
      status: hasStripeAccount ? 'connected' : 'not_connected',
      message: hasStripeAccount ? 'Stripe account connected' : 'No Stripe account found'
    };
  } catch (error) {
    console.error('Error checking Stripe status:', error);
    return {
      isConnected: false,
      status: 'error',
      message: 'Error checking payment account status'
    };
  }
};

/**
 * Get a user-friendly message for Stripe account status
 * @param {Object} stripeStatus - The result from checkDriverStripeStatus
 * @returns {string}
 */
export const getStripeStatusMessage = (stripeStatus) => {
  switch (stripeStatus.status) {
    case 'not_connected':
      return 'You need to set up a payment account to receive payments for deliveries.';
    case 'driver_not_found':
      return 'Driver account not found. Please contact support.';
    case 'error':
      return 'Unable to verify your payment account. Please check your profile settings.';
    default:
      return 'Please set up your payment account in your profile before accepting orders.';
  }
};
