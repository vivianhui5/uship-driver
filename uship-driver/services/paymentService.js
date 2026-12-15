import { db, app } from '../config/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';

// All Stripe operations go through Cloud Functions; the client never holds a secret key.
const functions = getFunctions(app);

/**
 * Get Stripe Connect account status
 */
export const getConnectAccountStatus = async (driverId) => {
  try {
    // Safety check for driverId
    if (!driverId) {
      throw new Error('Driver ID is required');
    }

    // Call the Firebase function to get full Stripe account status
    const getConnectAccountStatusFunction = httpsCallable(functions, 'getConnectAccountStatus');
    const result = await getConnectAccountStatusFunction({ driverId });

    return result.data;
  } catch (error) {
    console.error('Error getting Connect account status:', error);
    
    // Fallback to local check if Firebase function fails
    try {
      const driverRef = doc(db, 'drivers', driverId);
      const driverDoc = await getDoc(driverRef);
      
      if (!driverDoc.exists()) {
        throw new Error('Driver not found');
      }
      
      const driverData = driverDoc.data();
      const hasStripeAccount = !!driverData.stripeConnectAccountId && driverData.stripeConnectAccountId.trim() !== '';

      return {
        isConnected: hasStripeAccount,
        status: hasStripeAccount ? 'connected' : 'not_connected',
        accountId: hasStripeAccount ? driverData.stripeConnectAccountId : null,
        isReadyForPayments: false, // Default to false for fallback
        chargesEnabled: false,
        payoutsEnabled: false,
        detailsSubmitted: false
      };
    } catch (fallbackError) {
      console.error('Fallback check also failed:', fallbackError);
      return {
        isConnected: false,
        status: 'error',
        accountId: null,
        isReadyForPayments: false,
        chargesEnabled: false,
        payoutsEnabled: false,
        detailsSubmitted: false
      };
    }
  }
};

/**
 * Transfer funds to a driver's connected account when an order is delivered
 */
export const transferFundsToDriver = async (driverId, amount, orderId) => {
  try {
    // Input validation
    if (!driverId || !amount || !orderId) {
      throw new Error('Missing required parameters: driverId, amount, or orderId');
    }

    if (typeof amount !== 'number' || amount <= 0) {
      throw new Error('Invalid amount: must be a positive number');
    }

    // Call Cloud Function for secure transfer
    const transferToDriver = httpsCallable(functions, 'transferToDriver');
    const result = await transferToDriver({
      driverId,
      amount,
      orderId
    });
    
    return result.data;
  } catch (error) {
    console.error('Error transferring funds to driver:', error);
    throw error;
  }
};

/**
 * Process customer payment to business when order is delivered
 * @param {string} orderId - Order ID
 * @param {string} customerId - Customer ID
 * @param {number} amount - Payment amount
 * @returns {Promise<Object>} Payment result
 */
export const processCustomerPayment = async (orderId, customerId, amount) => {
  try {
    // Input validation
    if (!orderId || !customerId || !amount) {
      throw new Error('Missing required parameters: orderId, customerId, or amount');
    }

    if (typeof amount !== 'number' || amount <= 0) {
      throw new Error('Invalid amount: must be a positive number');
    }

    // Call Cloud Function for secure payment processing
    const processPayment = httpsCallable(functions, 'processPayment');
    const result = await processPayment({
      orderId,
      customerId,
      amount
    });

    return result.data;
  } catch (error) {
    console.error('Error processing customer payment:', error);
    throw error;
  }
};
