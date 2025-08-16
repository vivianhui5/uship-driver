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

    const stripeStatus = await getConnectAccountStatus(driverId);
    
    if (!stripeStatus.isConnected) {
      return {
        isConnected: false,
        status: 'not_connected',
        message: 'No Stripe account found'
      };
    }

    if (stripeStatus.status === 'enabled' && stripeStatus.chargesEnabled && stripeStatus.payoutsEnabled) {
      return {
        isConnected: true,
        status: 'fully_enabled',
        message: 'Stripe account fully enabled'
      };
    }

    if (stripeStatus.status === 'pending' || !stripeStatus.chargesEnabled || !stripeStatus.payoutsEnabled) {
      return {
        isConnected: false,
        status: 'incomplete',
        message: 'Stripe account setup incomplete'
      };
    }

    return {
      isConnected: false,
      status: 'unknown',
      message: 'Unable to determine Stripe account status'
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
    case 'incomplete':
      return 'Your payment account setup is incomplete. Please complete the setup in your profile.';
    case 'error':
      return 'Unable to verify your payment account. Please check your profile settings.';
    default:
      return 'Please set up your payment account in your profile before accepting orders.';
  }
};
