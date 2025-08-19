const functions = require('firebase-functions');
const admin = require('firebase-admin');
const stripe = require('stripe')(functions.config().stripe.secret_key);

admin.initializeApp();
const db = admin.firestore();

// Google Maps API key (from Firebase config)
const GOOGLE_MAPS_API_KEY = functions.config().google?.maps_api_key;

// Process customer payment when order is delivered
exports.processPayment = functions.https.onCall(async (data, context) => {
  // Verify user is authenticated
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { orderId, customerId, amount } = data;

  try {
    // Get customer data
    const customerDoc = await db.collection('customers').doc(customerId).get();
    if (!customerDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Customer not found');
    }
    const customerData = customerDoc.data();

    // Get order data
    const orderDoc = await db.collection('orders').doc(orderId).get();
    if (!orderDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Order not found');
    }
    const orderData = orderDoc.data();

    // Verify user is authorized (customer or driver)
    if (context.auth.uid !== customerId && context.auth.uid !== orderData.driverId) {
      throw new functions.https.HttpsError('permission-denied', 'Not authorized');
    }

    // Create payment intent
    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(amount * 100), // Convert to cents
      currency: 'usd',
      customer: customerData.stripeCustomerId,
      payment_method: orderData.paymentMethodId,
      description: `Payment for order ${orderId}`,
      metadata: { orderId, customerId },
      confirm: true,
      return_url: 'https://uship.com/payment/complete'
    });

    // Update order with payment info (server-side - bypasses security rules)
    await db.collection('orders').doc(orderId).update({
      paymentStatus: 'completed',
      paymentIntentId: paymentIntent.id,
      paymentCompletedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    return { 
      success: true, 
      paymentIntentId: paymentIntent.id,
      status: paymentIntent.status 
    };

  } catch (error) {
    console.error('Payment processing error:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Transfer funds to driver
exports.transferToDriver = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { driverId, amount, orderId } = data;

  try {
    // Get driver data
    const driverDoc = await db.collection('drivers').doc(driverId).get();
    if (!driverDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Driver not found');
    }
    const driverData = driverDoc.data();

    // Create transfer to connected account
    const transfer = await stripe.transfers.create({
      amount: Math.round(amount * 100),
      currency: 'usd',
      destination: driverData.stripeConnectAccountId,
      description: `Payment for order ${orderId}`,
      metadata: { orderId, driverId }
    });

    return { success: true, transferId: transfer.id };

  } catch (error) {
    console.error('Transfer error:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Get driver's Stripe Connect account status and verification
exports.getDriverStripeStatus = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { driverId } = data;

  try {
    // Get driver data
    const driverDoc = await db.collection('drivers').doc(driverId).get();
    if (!driverDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Driver not found');
    }
    const driverData = driverDoc.data();

    if (!driverData.stripeConnectAccountId) {
      return { 
        isConnected: false, 
        accountId: null, 
        status: 'not_connected',
        message: 'No Stripe Connect account found'
      };
    }

    // Get the actual Stripe account details to check verification status
    const account = await stripe.accounts.retrieve(driverData.stripeConnectAccountId);
    
    console.log('Stripe account status check:', {
      accountId: account.id,
      status: account.status,
      chargesEnabled: account.charges_enabled,
      payoutsEnabled: account.payouts_enabled,
      detailsSubmitted: account.details_submitted
    });

    // Check if account is ready to receive payments and get payouts
    // An account is ready for payments as long as charges and payouts are enabled
    // The account status can be various values but doesn't affect payment readiness
    const isReadyForPayments = account.charges_enabled && account.payouts_enabled;

    return {
      isConnected: true,
      accountId: account.id,
      status: account.status,
      chargesEnabled: account.charges_enabled,
      payoutsEnabled: account.payouts_enabled,
      detailsSubmitted: account.details_submitted,
      isReadyForPayments: isReadyForPayments,
      message: isReadyForPayments ? 'Account ready for payments and payouts' : 'Account needs charges and payouts enabled'
    };

  } catch (error) {
    console.error('Error checking Stripe account status:', error);
    
    // If the error is about account not found, return not connected
    if (error.message && error.message.includes('No such account')) {
      return { 
        isConnected: false, 
        accountId: null, 
        status: 'not_found',
        message: 'Stripe account not found'
      };
    }
    
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Get driver's Stripe Connect account balance
exports.getDriverBalance = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { driverId } = data;

  try {
    // Get driver data
    const driverDoc = await db.collection('drivers').doc(driverId).get();
    if (!driverDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Driver not found');
    }

    const driverData = driverDoc.data();

    if (!driverData.stripeConnectAccountId) {
      return { available: 0, pending: 0, currency: 'usd' };
    }

    // Get balance from Stripe
    const balance = await stripe.balance.retrieve({
      stripeAccount: driverData.stripeConnectAccountId
    });

    const available = balance.available.reduce((sum, bal) => sum + bal.amount, 0) / 100;
    const pending = balance.pending.reduce((sum, bal) => sum + bal.amount, 0) / 100;

    return {
      available,
      pending,
      currency: balance.available[0]?.currency || 'usd'
    };

  } catch (error) {
    console.error('Error getting driver balance:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Get driver's transaction history
exports.getDriverTransactions = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { driverId } = data;

  try {
    // Get driver data
    const driverDoc = await db.collection('drivers').doc(driverId).get();
    if (!driverDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Driver not found');
    }
    const driverData = driverDoc.data();

    if (!driverData.stripeConnectAccountId) {
      return [];
    }

    // Get transfers (money in)
    const transfers = await stripe.transfers.list({
      limit: 50,
      destination: driverData.stripeConnectAccountId,
      expand: ['data.destination_payment']
    });

    // Get payouts (money out)
    const payouts = await stripe.payouts.list({
      limit: 50,
      stripeAccount: driverData.stripeConnectAccountId
    });

    // Format and combine transactions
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
    console.error('Error getting driver transactions:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Create payout to driver's bank account
exports.createDriverPayout = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { driverId, amount } = data;

  try {
    // Input validation
    if (!driverId || !amount || amount <= 0) {
      throw new functions.https.HttpsError('invalid-argument', 'Invalid parameters');
    }

    // Get driver data
    const driverDoc = await db.collection('drivers').doc(driverId).get();
    if (!driverDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Driver not found');
    }
    const driverData = driverDoc.data();

    if (!driverData.stripeConnectAccountId) {
      throw new functions.https.HttpsError('failed-precondition', 'Driver has no Stripe Connect account');
    }

    // Create payout
    const payout = await stripe.payouts.create({
      amount: Math.round(amount * 100),
      currency: 'usd',
      metadata: {
        driverId: driverId,
        type: 'bank_payout'
      }
    }, {
      stripeAccount: driverData.stripeConnectAccountId
    });

    return {
      success: true,
      payoutId: payout.id,
      amount: amount,
      status: payout.status,
      arrivalDate: payout.arrival_date
    };

  } catch (error) {
    console.error('Error creating payout:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Get driver's Stripe Connect account status
exports.getConnectAccountStatus = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { driverId } = data;

  try {
    // Get driver data
    const driverDoc = await db.collection('drivers').doc(driverId).get();
    if (!driverDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Driver not found');
    }
    const driverData = driverDoc.data();

    if (!driverData.stripeConnectAccountId) {
      return {
        isConnected: false,
        status: 'not_connected'
      };
    }

    // Get account details from Stripe
    const account = await stripe.accounts.retrieve(driverData.stripeConnectAccountId);

    const status = {
      isConnected: true,
      status: account.charges_enabled ? 'enabled' : 'pending',
      accountId: account.id,
      payoutsEnabled: account.payouts_enabled,
      detailsSubmitted: account.details_submitted,
      chargesEnabled: account.charges_enabled
    };

    return status;

  } catch (error) {
    console.error('Error getting Connect account status:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Create Stripe Connect account for driver
exports.createConnectAccount = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { driverId, driverInfo } = data;

  try {
    // Get driver data
    const driverDoc = await db.collection('drivers').doc(driverId).get();
    if (!driverDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Driver not found');
    }
    const driverData = driverDoc.data();

    // Check if driver already has a Stripe account
    if (driverData.stripeConnectAccountId) {
      console.log('Driver already has Stripe account:', driverData.stripeConnectAccountId);
      
      // Verify the existing account still exists in Stripe
      try {
        const existingAccount = await stripe.accounts.retrieve(driverData.stripeConnectAccountId);
        console.log('Existing Stripe account found:', existingAccount.id);
        
        // Update the status in our database
        await db.collection('drivers').doc(driverId).update({
          stripeAccountStatus: existingAccount.charges_enabled && existingAccount.payouts_enabled ? 'enabled' : 'pending',
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        
        return { accountId: existingAccount.id, existing: true };
      } catch (stripeError) {
        console.log('Existing account not found in Stripe, creating new one');
        // Account doesn't exist in Stripe, so we'll create a new one
      }
    }

    // Create new Stripe Connect account
    console.log('Creating new Stripe Connect account for driver:', driverId);
    const account = await stripe.accounts.create({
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
    });

    console.log('New Stripe account created:', account.id);

    // Update driver document with Connect account ID
    await db.collection('drivers').doc(driverId).update({
      stripeConnectAccountId: account.id,
      stripeAccountStatus: 'pending',
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    return { accountId: account.id, existing: false };

  } catch (error) {
    console.error('Error creating Connect account:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Create Stripe Connect onboarding link
exports.createConnectOnboardingLink = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { driverId } = data;

  try {
    // Get driver data
    const driverDoc = await db.collection('drivers').doc(driverId).get();
    if (!driverDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Driver not found');
    }
    const driverData = driverDoc.data();

    if (!driverData.stripeConnectAccountId) {
      throw new functions.https.HttpsError('failed-precondition', 'No Stripe Connect account found');
    }

    // Create account link for onboarding
    const accountLink = await stripe.accountLinks.create({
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
    console.error('Error creating onboarding link:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Update driver's external payout account
exports.updateDriverBankAccount = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { driverId } = data;

  try {
    // Get driver data
    const driverDoc = await db.collection('drivers').doc(driverId).get();
    if (!driverDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Driver not found');
    }
    const driverData = driverDoc.data();

    if (!driverData.stripeConnectAccountId) {
      throw new functions.https.HttpsError('failed-precondition', 'No Stripe Connect account found');
    }

    // Create account link for updating existing account
    const accountLink = await stripe.accountLinks.create({
      account: driverData.stripeConnectAccountId,
      refresh_url: 'https://uship.com/reauth',
      return_url: 'https://uship.com/return',
      type: 'account_update'
    });

    return {
      url: accountLink.url,
      expires_at: accountLink.expires_at
    };

  } catch (error) {
    console.error('Error updating external account:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Refresh Stripe account status for a driver
exports.refreshStripeAccountStatus = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { driverId } = data;

  try {
    // Get driver data
    const driverDoc = await db.collection('drivers').doc(driverId).get();
    if (!driverDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Driver not found');
    }
    const driverData = driverDoc.data();

    if (!driverData.stripeConnectAccountId) {
      throw new functions.https.HttpsError('failed-precondition', 'No Stripe Connect account found');
    }

    // Retrieve the latest account status from Stripe
    const account = await stripe.accounts.retrieve(driverData.stripeConnectAccountId);
    
    // Update the driver document with the latest status
    await db.collection('drivers').doc(driverId).update({
      stripeAccountStatus: account.charges_enabled && account.payouts_enabled ? 'enabled' : 'pending',
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    return {
      accountId: account.id,
      chargesEnabled: account.charges_enabled,
      payoutsEnabled: account.payouts_enabled,
      status: account.charges_enabled && account.payouts_enabled ? 'enabled' : 'pending'
    };

  } catch (error) {
    console.error('Error refreshing Stripe account status:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Geocode address securely server-side
exports.geocodeAddress = functions.https.onCall(async (data, context) => {
  // Require authentication to prevent abuse and billing attacks
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { address } = data;

  if (!address) {
    throw new functions.https.HttpsError('invalid-argument', 'Address is required');
  }

  // Check if API key is configured
  if (!GOOGLE_MAPS_API_KEY) {
    console.error('❌ GOOGLE_MAPS_API_KEY not configured');
    throw new functions.https.HttpsError('internal', 'Google Maps API key not configured');
  }

  console.log('📍 Geocoding address:', address);

  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${GOOGLE_MAPS_API_KEY}`;
    console.log('📍 Calling Google Geocoding API...');
    
    const response = await fetch(url);
    const result = await response.json();

    console.log('📍 Google API response status:', result.status);
    console.log('📍 Google API response:', JSON.stringify(result, null, 2));

    if (result.status === 'OK' && result.results.length > 0) {
      const coordinates = {
        lat: result.results[0].geometry.location.lat,
        lng: result.results[0].geometry.location.lng
      };
      
      console.log('✅ Successfully geocoded address:', address, 'to coordinates:', coordinates);
      
      return {
        success: true,
        coordinates,
        formatted_address: result.results[0].formatted_address
      };
    } else {
      console.log('❌ Google API returned status:', result.status, 'for address:', address);
      console.log('❌ Error message:', result.error_message);
      throw new functions.https.HttpsError('not-found', `Address not found: ${result.status} - ${result.error_message || 'Unknown error'}`);
    }
  } catch (error) {
    console.error('❌ Geocoding error for address:', address, error);
    
    if (error.code === 'functions/https') {
      // Re-throw Firebase Functions errors
      throw error;
    } else {
      // Wrap other errors
      throw new functions.https.HttpsError('internal', `Geocoding failed: ${error.message}`);
    }
  }
});

// Get place suggestions securely
exports.getPlaceSuggestions = functions.https.onCall(async (data, context) => {
  // Require authentication to prevent abuse and billing attacks
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { input } = data;

  if (!input || input.length < 2) {
    return { predictions: [] };
  }

  try {
    const response = await fetch(
      `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(input)}&key=${GOOGLE_MAPS_API_KEY}`
    );
    const result = await response.json();

    return {
      predictions: result.predictions || []
    };
  } catch (error) {
    console.error('Places API error:', error);
    throw new functions.https.HttpsError('internal', 'Places search failed');
  }
});

// Get place details securely
exports.getPlaceDetails = functions.https.onCall(async (data, context) => {
  // Require authentication to prevent abuse and billing attacks
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { placeId } = data;

  if (!placeId) {
    throw new functions.https.HttpsError('invalid-argument', 'Place ID is required');
  }

  try {
    const response = await fetch(
      `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=formatted_address,geometry&key=${GOOGLE_MAPS_API_KEY}`
    );
    const result = await response.json();

    if (result.status === 'OK' && result.result) {
      return {
        formatted_address: result.result.formatted_address,
        geometry: result.result.geometry
      };
    } else {
      throw new functions.https.HttpsError('not-found', 'Place not found');
    }
  } catch (error) {
    console.error('Place details error:', error);
    throw new functions.https.HttpsError('internal', 'Place details failed');
  }
});

// Calculate distance/duration securely
exports.calculateDistance = functions.https.onCall(async (data, context) => {
  // Require authentication to prevent abuse and billing attacks
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { origins, destinations, units = 'imperial' } = data;

  if (!origins || !destinations) {
    throw new functions.https.HttpsError('invalid-argument', 'Origins and destinations are required');
  }

  try {
    const response = await fetch(
      `https://maps.googleapis.com/maps/api/distancematrix/json?units=${units}&origins=${encodeURIComponent(origins)}&destinations=${encodeURIComponent(destinations)}&key=${GOOGLE_MAPS_API_KEY}`
    );
    const result = await response.json();

    if (result.status === 'OK') {
      return result;
    } else {
      throw new functions.https.HttpsError('internal', `Distance calculation failed: ${result.status}`);
    }
  } catch (error) {
    console.error('Distance calculation error:', error);
    throw new functions.https.HttpsError('internal', 'Distance calculation failed');
  }
});

// Get route directions securely
exports.getDirections = functions.https.onCall(async (data, context) => {
  // Require authentication to prevent abuse and billing attacks
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { origin, destination, waypoints } = data;

  if (!origin || !destination) {
    throw new functions.https.HttpsError('invalid-argument', 'Origin and destination are required');
  }

  try {
    let url = `https://maps.googleapis.com/maps/api/directions/json?origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&key=${GOOGLE_MAPS_API_KEY}`;
    
    if (waypoints && waypoints.length > 0) {
      const waypointsStr = waypoints.map(wp => encodeURIComponent(wp)).join('|');
      url += `&waypoints=${waypointsStr}`;
    }

    const response = await fetch(url);
    const result = await response.json();

    if (result.status === 'OK') {
      return result;
    } else {
      throw new functions.https.HttpsError('internal', `Directions failed: ${result.status}`);
    }
  } catch (error) {
    console.error('Directions error:', error);
    throw new functions.https.HttpsError('internal', 'Directions calculation failed');
  }
});

// Auto-trigger payment when order is completed
exports.onOrderCompleted = functions.firestore
  .document('orders/{orderId}')
  .onUpdate(async (change, context) => {
    const newData = change.after.data();
    const oldData = change.before.data();

    // If order status changed to delivered, process payment
    if (oldData.status !== 'delivered' && newData.status === 'delivered') {
      try {
        // Process customer payment
        const paymentResult = await stripe.paymentIntents.create({
          amount: Math.round(newData.bidPrice * 100),
          currency: 'usd',
          description: `Payment for order ${context.params.orderId}`,
          metadata: { orderId: context.params.orderId }
        });

        // Update order with payment status
        await change.after.ref.update({
          paymentStatus: 'completed',
          paymentIntentId: paymentResult.id,
          paymentCompletedAt: admin.firestore.FieldValue.serverTimestamp()
        });

        console.log(`Payment processed for order ${context.params.orderId}`);
      } catch (error) {
        console.error('Auto-payment failed:', error);
      }
    }
  });

exports.createStripeCustomerAsDriver = functions.https.onCall(async (data, context) => {
  // Verify authentication
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { customerData } = data;

  // Input validation
  if (!customerData || typeof customerData !== "object") {
    throw new functions.https.HttpsError('invalid-argument', 'Valid customer data is required');
  }

  if (!customerData.email || typeof customerData.email !== "string" ||
      !customerData.email.includes("@")) {
    throw new functions.https.HttpsError('invalid-argument', 'Valid email is required');
  }

  if (!customerData.username || typeof customerData.username !== "string" ||
      customerData.username.length < 2) {
    throw new functions.https.HttpsError('invalid-argument', 'Valid username is required');
  }

  try {
    const customer = await stripe.customers.create({
      email: customerData.email,
      name: customerData.username, // Use username as the name for Stripe
      metadata: {
        firebaseUid: context.auth.uid,
        userType: 'driver',
        ...customerData.metadata,
      },
    });

    // Save customer ID to customer document (uses 'customers' collection)
    await db.collection("customers").doc(context.auth.uid).update({
      stripeCustomerId: customer.id,
    });

    return { customer };
  } catch (error) {
    console.error('Error creating Stripe customer for driver:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});