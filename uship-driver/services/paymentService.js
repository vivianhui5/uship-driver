import { db, app } from '../config/firebase';
import { doc, setDoc, getDoc, updateDoc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';

// Initialize Firebase Functions
const functions = getFunctions(app);

// Stripe configuration (only publishable key needed on client)
const STRIPE_PUBLISHABLE_KEY = process.env.STRIPE_PUBLISHABLE_KEY

// NOTE: Stripe API calls have been moved to secure Cloud Functions
// This client no longer makes direct API calls with secret keys

// Legacy Stripe API function - no longer used for security
// All payment operations now handled by secure Cloud Functions

/**
 * Create a Stripe Connect account for a driver
 */
export const createConnectAccount = async (driverId, driverInfo) => {
  try {
    const driverRef = doc(db, 'drivers', driverId);
    const driverDoc = await getDoc(driverRef);
    
    if (!driverDoc.exists()) {
      throw new Error('Driver not found');
    }
    
    const driverData = driverDoc.data();

      
    // Create Stripe Connect account
    const accountData = {
      country: 'US',
      email: driverData.email,
      controller: {
        fees: {
          payer: 'application'
        },
        losses: {
          payments: 'application'
        },
        stripe_dashboard: {
          type: 'express'
        }
      }
    };


    const account = await stripeAPICall('accounts', 'POST', accountData);
      
    // Update driver document with Connect account ID
    await setDoc(driverRef, {
        stripeConnectAccountId: account.id,
      stripeAccountStatus: 'pending',
      updatedAt: new Date().toISOString()
    }, { merge: true });
      
      return account.id;
  } catch (error) {
    console.error('Error creating Connect account:', {
      error: error.message,
      stack: error.stack,
      driverId,
      driverInfo
    });
    throw error;
  }
};

/**
 * Create onboarding link for Connect account
 */
export const createConnectOnboardingLink = async (driverId) => {
  try {
    const driverRef = doc(db, 'drivers', driverId);
    const driverDoc = await getDoc(driverRef);
    
    if (!driverDoc.exists()) {
      throw new Error('Driver not found');
    }
    
    const driverData = driverDoc.data();
    
    if (!driverData.stripeConnectAccountId) {
      throw new Error('No Stripe Connect account found');
    }
    
    // Create account link for onboarding
      const accountLink = await stripeAPICall('account_links', 'POST', {
      account: driverData.stripeConnectAccountId,
      refresh_url: 'https://uship.com/reauth',
      return_url: 'https://uship.com/return',
      type: 'account_onboarding',
      collect: 'currently_due'
    });
      
      return {
        url: accountLink.url,
      expires_at: accountLink.expires_at
    };
  } catch (error) {
    console.error('Error creating onboarding link:', {
      error: error.message,
      stack: error.stack,
      driverId
    });
    throw error;
  }
};

/**
 * Get Stripe configuration
 */
export const getStripeConfig = () => {
      return {
    publishableKey: STRIPE_PUBLISHABLE_KEY
  };
};

/**
 * Get Stripe Connect account status
 */
export const getConnectAccountStatus = async (driverId) => {
  try {
    // Safety check for driverId
    if (!driverId) {
      throw new Error('Driver ID is required');
    }

    console.log('🔍 getConnectAccountStatus called with driverId:', driverId);

    // Call the Firebase function to get full Stripe account status
    const getConnectAccountStatusFunction = httpsCallable(functions, 'getConnectAccountStatus');
    const result = await getConnectAccountStatusFunction({ driverId });
    
    console.log('🔍 Firebase function result:', result.data);
    
    return result.data;
  } catch (error) {
    console.error('Error getting Connect account status:', {
      error: error.message,
      stack: error.stack,
      driverId
    });
    
    // Fallback to local check if Firebase function fails
    try {
      const driverRef = doc(db, 'drivers', driverId);
      const driverDoc = await getDoc(driverRef);
      
      if (!driverDoc.exists()) {
        throw new Error('Driver not found');
      }
      
      const driverData = driverDoc.data();
      const hasStripeAccount = !!driverData.stripeConnectAccountId && driverData.stripeConnectAccountId.trim() !== '';
      
      console.log('🔍 Fallback to local check - hasStripeAccount:', hasStripeAccount);
      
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
 * Get Stripe Connect account balance
 */
export const getConnectAccountBalance = async (driverId) => {
  try {
    console.log('Getting balance for driver:', driverId);
    const driverRef = doc(db, 'drivers', driverId);
    const driverDoc = await getDoc(driverRef);
    
    if (!driverDoc.exists()) {
      throw new Error('Driver not found');
    }
    
    const driverData = driverDoc.data();
    
    if (!driverData.stripeConnectAccountId) {
      return {
        available: 0,
        pending: 0,
        currency: 'usd'
      };
    }
    
    // Get balance from Stripe for the specific connected account
    const balance = await stripeAPICall(`balance`, 'GET', {
      stripe_account: driverData.stripeConnectAccountId
    });
    console.log('Stripe balance response:', JSON.stringify(balance, null, 2));
    
    // Process balance data
    const available = balance.available.reduce((sum, bal) => sum + bal.amount, 0) / 100;
    const pending = balance.pending.reduce((sum, bal) => sum + bal.amount, 0) / 100;
    
    return {
      available,
      pending,
      currency: balance.available[0]?.currency || 'usd'
    };
  } catch (error) {
    console.error('Error getting Connect account balance:', {
      error: error.message,
      stack: error.stack,
      driverId,
      accountId: driverData?.stripeConnectAccountId
    });
    throw error;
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
    console.error('Error transferring funds to driver:', {
      error: error.message,
      driverId,
      amount,
      orderId
    });
    throw error;
  }
};

/**
 * Create a payout from the connected account to their linked bank account
 */
export const createPayoutToBank = async (driverId, amount) => {
  let driverData = null;
  try {
    console.log('🏦 Starting payout process:', {
      driverId,
      amount,
      timestamp: new Date().toISOString()
    });

    // Input validation
    if (!driverId || !amount) {
      console.error('❌ Missing required parameters:', { driverId, amount });
      throw new Error('Missing required parameters: driverId or amount');
    }

    if (typeof amount !== 'number' || amount <= 0) {
      console.error('❌ Invalid amount:', { amount, type: typeof amount });
      throw new Error('Invalid amount: must be a positive number');
    }

    // Get driver data
    console.log('👤 Fetching driver data...');
    const driverRef = doc(db, 'drivers', driverId);
    const driverDoc = await getDoc(driverRef);
    
    if (!driverDoc.exists()) {
      console.error('❌ Driver not found:', { driverId });
      throw new Error('Driver not found');
    }
    
    driverData = driverDoc.data();
    console.log('✅ Driver data retrieved:', {
      driverId,
      stripeConnectAccountId: driverData.stripeConnectAccountId,
      stripeAccountStatus: driverData.stripeAccountStatus,
      email: driverData.email
    });
    
    // Validate driver data
    if (!driverData.stripeConnectAccountId) {
      console.error('❌ No Stripe Connect account:', { driverId });
      throw new Error('Driver has no Stripe Connect account');
    }

    // Note: Account verification is now handled server-side in Cloud Functions

    // Convert amount to cents for Stripe
    const amountInCents = Math.round(amount * 100);
    console.log('💰 Converting amount to cents:', {
      originalAmount: amount,
      amountInCents,
      currency: 'usd'
    });
    
    // Create payout from connected account to their bank
    console.log('💸 Initiating Stripe payout...', {
      amount: amountInCents,
      currency: 'usd',
      stripeAccountId: driverData.stripeConnectAccountId
    });

    const payout = await stripeAPICall('payouts', 'POST', {
      amount: amountInCents,
      currency: 'usd',
      metadata: {
        driverId: driverId,
        type: 'bank_payout'
      }
    }, driverData.stripeConnectAccountId);

    console.log('✅ Payout successful:', {
      payoutId: payout.id,
      amount: amountInCents,
      status: payout.status,
      arrivalDate: payout.arrival_date,
      driverId,
      stripeAccountId: driverData.stripeConnectAccountId
    });
    
    return payout;
  } catch (error) {
    // Enhanced error logging
    console.error('❌ Error creating payout to bank:', {
      error: error.message,
      stack: error.stack,
      driverId,
      amount,
      driverData: driverData ? {
        stripeConnectAccountId: driverData.stripeConnectAccountId,
        stripeAccountStatus: driverData.stripeAccountStatus,
        email: driverData.email
      } : null,
      timestamp: new Date().toISOString()
    });
    throw error;
  }
};

/**
 * Update the external payout account for a driver
 */
export const updateExternalPayoutAccount = async (driverId) => {
  try {
    console.log('🏦 Starting external account update process:', {
      driverId,
      timestamp: new Date().toISOString()
    });

    // Get driver data
    const driverRef = doc(db, 'drivers', driverId);
    const driverDoc = await getDoc(driverRef);
    
    if (!driverDoc.exists()) {
      throw new Error('Driver not found');
    }
    
    const driverData = driverDoc.data();
    
    if (!driverData.stripeConnectAccountId) {
      throw new Error('No Stripe Connect account found');
    }

    // Create account link for updating external account
    const accountLink = await stripeAPICall('account_links', 'POST', {
      account: driverData.stripeConnectAccountId,
      refresh_url: 'https://uship.com/reauth',
      return_url: 'https://uship.com/return',
      type: 'account_onboarding',
      collect: 'currently_due'
    });

    console.log('✅ Account link created:', {
      url: accountLink.url,
      expires_at: accountLink.expires_at
    });
    
    return {
      url: accountLink.url,
      expires_at: accountLink.expires_at
    };
  } catch (error) {
    console.error('❌ Error updating external account:', {
      error: error.message,
      stack: error.stack,
      driverId
    });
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
    console.error('❌ Error processing customer payment:', {
      error: error.message,
      orderId,
      customerId,
      amount
    });
    throw error;
  }
};



/**
 * Get transaction history for a connected account
 */
export const getTransactionHistory = async (driverId) => {
  try {
    const driverRef = doc(db, 'drivers', driverId);
    const driverDoc = await getDoc(driverRef);
    
    if (!driverDoc.exists()) {
      throw new Error('Driver not found');
    }
    
    const driverData = driverDoc.data();
    if (!driverData.stripeConnectAccountId) {
      throw new Error('No Stripe Connect account found');
    }

    // Get all transfers (money in)
    const transfers = await stripeAPICall('transfers', 'GET', {
      limit: 100,
      destination: driverData.stripeConnectAccountId,
      expand: ['data.destination_payment']
    });

    // Get all payouts (cashouts)
    const payouts = await stripeAPICall('payouts', 'GET', {
      limit: 100,
      stripe_account: driverData.stripeConnectAccountId
    });

    // Format and combine the transactions
    const transactions = [
      ...transfers.data.map(transfer => ({
        id: transfer.id,
        type: 'transfer',
        amount: transfer.amount / 100,
        status: transfer.status,
        created: new Date(transfer.created * 1000),
        description: transfer.description || 'Payment received',
        orderId: transfer.metadata?.orderId
      })),
      ...payouts.data.map(payout => ({
        id: payout.id,
        type: 'payout',
        amount: payout.amount / 100,
        status: payout.status,
        created: new Date(payout.created * 1000),
        description: 'Cash out to bank account',
        bankLast4: payout.destination?.last4
      }))
    ].sort((a, b) => b.created - a.created);

    return transactions;
  } catch (error) {
    console.error('Error getting transaction history:', {
      error: error.message,
      stack: error.stack,
      driverId
    });
    throw error;
  }
}; 