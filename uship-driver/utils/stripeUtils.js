

import { getConnectAccountStatus } from '../services/paymentService';

/**
 * Check if a driver has a properly set up Stripe account
 * @param {string} driverId - The driver's ID
 * @returns {Promise<{isConnected: boolean, status: string, message: string, isReadyForPayments: boolean, chargesEnabled: boolean, payoutsEnabled: boolean, detailsSubmitted: boolean}>}
 */
export const checkDriverStripeStatus = async (driverId) => {
  try {
    if (!driverId) {
      return {
        isConnected: false,
        status: 'no_driver_id',
        message: 'Driver ID not provided',
        isReadyForPayments: false,
        chargesEnabled: false,
        payoutsEnabled: false,
        detailsSubmitted: false
      };
    }

    // Use the existing service to get full Stripe account status
    const stripeStatus = await getConnectAccountStatus(driverId);
    
    console.log('🔍 Full Stripe status from service:', stripeStatus);
    
    // Return the full status object with all fields
    return {
      isConnected: stripeStatus.isConnected || false,
      status: stripeStatus.status || 'unknown',
      message: stripeStatus.message || 'Unknown status',
      isReadyForPayments: stripeStatus.isReadyForPayments || false,
      chargesEnabled: stripeStatus.chargesEnabled || false,
      payoutsEnabled: stripeStatus.payoutsEnabled || false,
      detailsSubmitted: stripeStatus.detailsSubmitted || false,
      accountId: stripeStatus.accountId || null
    };
  } catch (error) {
    console.error('Error checking Stripe status:', error);
    return {
      isConnected: false,
      status: 'error',
      message: 'Error checking payment account status',
      isReadyForPayments: false,
      chargesEnabled: false,
      payoutsEnabled: false,
      detailsSubmitted: false,
      accountId: null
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
