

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

