import { db } from '../config/firebase';
import { doc, setDoc, getDoc, updateDoc } from 'firebase/firestore';

// Stripe configuration
const STRIPE_PUBLISHABLE_KEY = 'pk_test_51RYzKlQSsXeshODw7k95HZ9anpc9YpldTnbhjndz0nihRDB6GPj9EDeVYuyL5MQ7p0WyNQDUVSpMX4iuSV7Uzxla00vJ5OVib0';
const STRIPE_SECRET_KEY = 'REDACTED';

// Helper function to make Stripe API calls
const stripeAPICall = async (endpoint, method = 'POST', data = {}, stripe_account = null) => {
  const url = `https://api.stripe.com/v1/${endpoint}`;
  
  // Extract stripe_account from data if it exists
  const { stripe_account: dataStripe_account, ...requestData } = data;
  
  // Validate stripe_account if it's required
  if (endpoint.startsWith('accounts/') && !stripe_account && !dataStripe_account) {
    throw new Error('Stripe account ID is required for account operations');
  }
  
  const options = {
    method,
    headers: {
      'Authorization': `Bearer ${STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    }
  };

  // Only add Stripe-Account header if we have a valid account ID
  if (stripe_account || dataStripe_account) {
    options.headers['Stripe-Account'] = stripe_account || dataStripe_account;
  }

  if (method === 'POST' && Object.keys(requestData).length > 0) {
    const formData = new URLSearchParams();
    
    // Helper function to recursively add nested objects to formData
    const addToFormData = (obj, prefix = '') => {
      Object.keys(obj).forEach(key => {
        const value = obj[key];
        const formKey = prefix ? `${prefix}[${key}]` : key;
        
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          addToFormData(value, formKey);
        } else if (value !== undefined && value !== null) {
          formData.append(formKey, value.toString());
        }
      });
    };

    addToFormData(requestData);
    options.body = formData.toString();
  }

  try {
    console.log('Making Stripe API call:', {
      endpoint,
      method,
      headers: options.headers,
      body: options.body,
      stripeAccount: stripe_account
    });

    const response = await fetch(url, options);
    const responseData = await response.json();

    if (!response.ok) {
      console.error('Stripe API Error:', {
        status: response.status,
        statusText: response.statusText,
        error: responseData.error,
        requestData: requestData,
        endpoint,
        stripeAccount: stripe_account
      });
      throw new Error(responseData.error?.message || 'Stripe API error');
    }

    console.log('Stripe API Success:', {
      endpoint,
      response: responseData,
      stripeAccount: stripe_account
    });
    return responseData;
      } catch (error) {
    console.error('Stripe API Error Details:', {
      message: error.message,
      endpoint,
      requestData: requestData,
      requestBody: options.body,
      headers: options.headers,
      stripeAccount: stripe_account
    });
    throw error;
  }
};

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
    console.log('Driver data:', JSON.stringify(driverData, null, 2));
      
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

    console.log('Creating Stripe account with data:', JSON.stringify(accountData, null, 2));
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
    console.log('Getting Connect account status for driver:', driverId);
    const driverRef = doc(db, 'drivers', driverId);
    const driverDoc = await getDoc(driverRef);
    
    if (!driverDoc.exists()) {
      console.log('Driver document not found');
      throw new Error('Driver not found');
    }
    
    const driverData = driverDoc.data();
    console.log('Driver data from Firestore:', JSON.stringify(driverData, null, 2));
    
    if (!driverData.stripeConnectAccountId) {
      console.log('No Stripe Connect account ID found');
      return {
        isConnected: false,
        status: 'not_connected'
      };
    }
    
    // Get account details from Stripe
    console.log('Fetching Stripe account details for:', driverData.stripeConnectAccountId);
    const account = await stripeAPICall(`accounts/${driverData.stripeConnectAccountId}`, 'GET', {
      stripe_account: driverData.stripeConnectAccountId
    });
    console.log('Stripe account response:', JSON.stringify(account, null, 2));
      
      const status = {
      isConnected: true,
      status: account.charges_enabled ? 'enabled' : 'pending',
      accountId: account.id,
      payoutsEnabled: account.payouts_enabled,
      detailsSubmitted: account.details_submitted,
      chargesEnabled: account.charges_enabled
    };
    
    console.log('Processed account status:', JSON.stringify(status, null, 2));
      return status;
  } catch (error) {
    console.error('Error getting Connect account status:', {
      error: error.message,
      stack: error.stack,
      driverId
    });
    throw error;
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
  let driverData = null;
  try {
    // Input validation
    if (!driverId || !amount || !orderId) {
      throw new Error('Missing required parameters: driverId, amount, or orderId');
    }

    if (typeof amount !== 'number' || amount <= 0) {
      throw new Error('Invalid amount: must be a positive number');
    }

    console.log('Starting transfer to driver:', { driverId, amount, orderId });
    
    // Get driver data
    const driverRef = doc(db, 'drivers', driverId);
    const driverDoc = await getDoc(driverRef);
    
    if (!driverDoc.exists()) {
      throw new Error('Driver not found');
    }
    
    driverData = driverDoc.data();
    
    // Validate driver data
    if (!driverData.stripeConnectAccountId) {
      throw new Error('Driver has no Stripe Connect account');
    }

    // Verify the Stripe account exists and is enabled
    const accountStatus = await getConnectAccountStatus(driverId);
    console.log('Stripe account status:', accountStatus);
    
    if (!accountStatus.isConnected || accountStatus.status !== 'enabled') {
      throw new Error('Driver\'s Stripe account is not properly set up');
    }

    // Convert amount to cents for Stripe
    const amountInCents = Math.round(amount * 100);
    
    // Create transfer from platform to connected account
    const transfer = await stripeAPICall('transfers', 'POST', {
      amount: amountInCents,
      currency: 'usd',
      destination: driverData.stripeConnectAccountId,
      description: `Payment for order ${orderId}`,
      metadata: {
        orderId: orderId,
        driverId: driverId
      }
      // Note: We don't include stripe_account here because we want to use the platform's key
    });

    console.log('Transfer successful:', {
      transferId: transfer.id,
      amount: amountInCents,
      destination: driverData.stripeConnectAccountId,
      orderId
    });
    
    return transfer;
  } catch (error) {
    // Enhanced error logging
    console.error('Error transferring funds to driver:', {
      error: error.message,
      stack: error.stack,
      driverId,
      amount,
      orderId,
      driverData: driverData ? {
        stripeConnectAccountId: driverData.stripeConnectAccountId,
        stripeAccountStatus: driverData.stripeAccountStatus,
        email: driverData.email
      } : null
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

    // Verify the Stripe account exists and is enabled
    console.log('🔍 Verifying Stripe account status...');
    const accountStatus = await getConnectAccountStatus(driverId);
    console.log('📊 Stripe account status:', accountStatus);
    
    if (!accountStatus.isConnected || accountStatus.status !== 'enabled') {
      console.error('❌ Stripe account not properly set up:', {
        isConnected: accountStatus.isConnected,
        status: accountStatus.status,
        driverId
      });
      throw new Error('Driver\'s Stripe account is not properly set up');
    }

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
    console.log('💳 Starting customer payment process:', {
      orderId,
      customerId,
      amount,
      timestamp: new Date().toISOString()
    });

    // Input validation
    if (!orderId || !customerId || !amount) {
      throw new Error('Missing required parameters: orderId, customerId, or amount');
    }

    if (typeof amount !== 'number' || amount <= 0) {
      throw new Error('Invalid amount: must be a positive number');
    }

    // Get customer data to find their Stripe customer ID
    const customerRef = doc(db, 'customers', customerId);
    const customerDoc = await getDoc(customerRef);
    
    if (!customerDoc.exists()) {
      throw new Error('Customer not found');
    }
    
    const customerData = customerDoc.data();
    
    if (!customerData.stripeCustomerId) {
      throw new Error('Customer has no Stripe account');
    }

    // Get order data to find the payment method ID
    const orderRef = doc(db, 'orders', orderId);
    const orderDoc = await getDoc(orderRef);
    
    if (!orderDoc.exists()) {
      throw new Error('Order not found');
    }
    
    const orderData = orderDoc.data();
    
    if (!orderData.paymentMethodId) {
      throw new Error('Order has no payment method specified');
    }

    // Convert amount to cents for Stripe
    const amountInCents = Math.round(amount * 100);
    
    // Create payment intent
    const paymentIntent = await stripeAPICall('payment_intents', 'POST', {
      amount: amountInCents,
      currency: 'usd',
      customer: customerData.stripeCustomerId,
      description: `Payment for order ${orderId}`,
      metadata: {
        orderId: orderId,
        customerId: customerId
      },
      automatic_payment_methods: {
        enabled: true
      }
    });

    console.log('✅ Payment intent created:', {
      paymentIntentId: paymentIntent.id,
      amount: amountInCents,
      customerId: customerData.stripeCustomerId,
      orderId
    });

    // Confirm the payment intent with the specific payment method from the order
    const confirmedPayment = await stripeAPICall(`payment_intents/${paymentIntent.id}/confirm`, 'POST', {
      payment_method: orderData.paymentMethodId,
      return_url: 'https://uship.com/payment/complete'
    });

    console.log('✅ Payment confirmed:', {
      paymentIntentId: confirmedPayment.id,
      status: confirmedPayment.status,
      orderId,
      paymentMethodId: orderData.paymentMethodId
    });

    // Update order with payment information
    await updateDoc(orderRef, {
      paymentStatus: 'completed',
      paymentIntentId: confirmedPayment.id,
      paymentCompletedAt: new Date(),
      updatedAt: new Date()
    });

    return confirmedPayment;
  } catch (error) {
    console.error('❌ Error processing customer payment:', {
      error: error.message,
      stack: error.stack,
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