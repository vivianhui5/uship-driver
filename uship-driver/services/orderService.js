import { db } from '../config/firebase';
import { 
  collection, 
  doc, 
  getDocs, 
  addDoc, 
  updateDoc, 
  query, 
  where,
  orderBy,
  getDoc,
  limit,
  serverTimestamp
} from 'firebase/firestore';

/**
 * Get all orders
 * @returns {Promise<Array>} Array of orders
 */
export const getAllOrders = async () => {
  try {
    const ordersRef = collection(db, 'orders');
    const q = query(ordersRef, where('status', '==', 'pending'));
    const querySnapshot = await getDocs(q);
    
    return querySnapshot.docs.map(doc => ({
        id: doc.id,
      ...doc.data()
    }));
  } catch (error) {
    console.error('Error getting orders:', error);
    throw error;
  }
};

/**
 * Get orders for a specific user
 * @param {string} userId - User ID
 * @returns {Promise<Array>} Array of user's orders
 */
export const getUserOrders = async (userId) => {
  try {
    const ordersRef = collection(db, 'orders');
    const q = query(ordersRef, where('userId', '==', userId));
    const querySnapshot = await getDocs(q);
    const orders = [];
    
    querySnapshot.forEach((doc) => {
      orders.push({
        id: doc.id,
        ...doc.data(),
      });
    });
    
    return orders;
  } catch (error) {
    console.error('Error getting user orders:', error);
    throw error;
  }
};

/**
 * Get orders between two users (for conversation)
 * @param {string} userId1 - First user ID
 * @param {string} userId2 - Second user ID
 * @returns {Promise<Array>} Array of orders between users
 */
export const getOrdersBetweenUsers = async (userId1, userId2) => {
  try {
    console.log('🔍 Finding orders between users:', { userId1, userId2 });
    
    const ordersRef = collection(db, 'orders');
    const q = query(
      ordersRef,
      where('status', 'in', ['pending', 'accepted', 'picked-up', 'on-the-way', 'delivered'])
    );
    const querySnapshot = await getDocs(q);
    
    console.log('📦 Total orders found:', querySnapshot.docs.length);
    
    const filteredOrders = querySnapshot.docs
      .map(doc => {
        const orderData = {
          id: doc.id,
          ...doc.data()
        };
        console.log('📄 Processing order:', {
          id: orderData.id,
          userId: orderData.userId,
          driverId: orderData.driverId,
          status: orderData.status
        });
        return orderData;
      })
      .filter(order => {
        // Check all possible combinations of userId and driverId
        const isUser1Customer = order.userId === userId1 && order.driverId === userId2;
        const isUser2Customer = order.userId === userId2 && order.driverId === userId1;
        
        console.log('🔍 Checking order match:', {
          orderId: order.id,
          isUser1Customer,
          isUser2Customer,
          orderUserId: order.userId,
          orderDriverId: order.driverId,
          userId1,
          userId2
        });
        
        const isMatch = isUser1Customer || isUser2Customer;
        
        if (isMatch) {
          console.log('✅ Found matching order:', {
            orderId: order.id,
            userId: order.userId,
            driverId: order.driverId,
            status: order.status,
            matchType: isUser1Customer ? 'User1 is customer' : 'User2 is customer'
          });
        } else {
          console.log('❌ Order does not match:', {
            orderId: order.id,
            reason: !order.userId ? 'No userId' : 
                    !order.driverId ? 'No driverId' :
                    'No matching combination'
          });
        }
        
        return isMatch;
      });

    console.log('📊 Filtered orders count:', filteredOrders.length);
    console.log('📋 Final filtered orders:', filteredOrders.map(order => ({
      id: order.id,
      userId: order.userId,
      driverId: order.driverId,
      status: order.status
    })));

    // Sort by deadline then by creation date
    filteredOrders.sort((a, b) => {
      if (a.deadline && !b.deadline) return -1;
      if (!a.deadline && b.deadline) return 1;
      
      if (a.deadline && b.deadline) {
        const deadlineA = new Date(a.deadline);
        const deadlineB = new Date(b.deadline);
        return deadlineA - deadlineB;
      }
      
      const dateA = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
      const dateB = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
      return dateB - dateA;
    });

    return filteredOrders;
  } catch (error) {
    console.error('❌ Error getting orders between users:', error);
    throw error;
  }
};

/**
 * Create a new order
 * @param {Object} orderData - Order data
 * @returns {Promise<string>} Order ID
 */
export const createOrder = async (orderData) => {
  try {
    // Verify customer exists
    const customerDoc = await getDoc(doc(db, 'customers', orderData.customerId));
    if (!customerDoc.exists()) {
      throw new Error('Customer not found');
    }

    const order = {
      ...orderData,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      driverId: null,
      driverLocation: null,
      customerLocation: orderData.pickupLocation,
      estimatedPickupTime: null,
      estimatedDeliveryTime: null,
      actualPickupTime: null,
      actualDeliveryTime: null,
      paymentStatus: 'pending',
      paymentId: null,
      stripeTransferId: null
    };

    const docRef = await addDoc(collection(db, 'orders'), order);
    return {
      id: docRef.id,
      ...order
    };
  } catch (error) {
    console.error('Error creating order:', error);
    throw error;
  }
};

/**
 * Update an order
 * @param {string} orderId - Order ID
 * @param {Object} updateData - Data to update
 * @returns {Promise<void>}
 */
export const updateOrder = async (orderId, updateData) => {
  try {
    const orderRef = doc(db, 'orders', orderId);
    await updateDoc(orderRef, {
      ...updateData,
      updatedAt: new Date()
    });
  } catch (error) {
    console.error('Error updating order:', error);
    throw error;
  }
};

/**
 * Update multiple orders with pickup time
 * @param {Array<string>} orderIds - Array of order IDs
 * @param {Date} pickupTime - Pickup time
 * @param {string} userId - User ID setting the pickup time
 * @returns {Promise<void>}
 */
export const updateOrdersPickupTime = async (orderIds, pickupTime, userId) => {
  try {
    const updatePromises = orderIds.map(orderId => {
      const orderRef = doc(db, 'orders', orderId);
      return updateDoc(orderRef, {
        actualPickupTime: pickupTime.toISOString(),
        pickupTimeSetBy: userId,
        pickupTimeSetAt: new Date(),
        updatedAt: new Date()
      });
    });

    await Promise.all(updatePromises);
  } catch (error) {
    console.error('Error updating orders pickup time:', error);
    throw error;
  }
};

/**
 * Accept an order (driver accepting)
 * @param {string} orderId - Order ID
 * @param {string} driverId - Driver ID
 * @returns {Promise<void>}
 */
export const acceptOrder = async (orderId, driverId) => {
  try {
    const orderRef = doc(db, 'orders', orderId);
    const orderDoc = await getDoc(orderRef);
    
    if (!orderDoc.exists()) {
      throw new Error('Order not found');
    }
    
    const orderData = orderDoc.data();
    
    if (orderData.status !== 'pending') {
      throw new Error('Order is no longer available');
    }
    
    await updateDoc(orderRef, {
      driverId,
      status: 'accepted',
      acceptedAt: serverTimestamp()
    });
    
    return {
      id: orderId,
      ...orderData,
      driverId,
      status: 'accepted',
      acceptedAt: new Date()
    };
  } catch (error) {
    console.error('Error accepting order:', error);
    throw error;
  }
};

/**
 * Reset order to unfulfilled state (after rejection)
 * @param {string} orderId - Order ID
 * @returns {Promise<void>}
 */
export const resetOrderToUnfulfilled = async (orderId) => {
  try {
    const orderRef = doc(db, 'orders', orderId);
    await updateDoc(orderRef, {
      accepted: '', // Clear accepted status
      acceptedBy: null, // Clear driver info
      acceptedAt: null, // Clear acceptance time
      status: 'pending', // Back to pending
      updatedAt: new Date()
    });
  } catch (error) {
    console.error('Error resetting order:', error);
    throw error;
  }
};

/**
 * Mark order as fulfilled (driver completing delivery)
 * @param {string} orderId - Order ID
 * @param {string} driverId - Driver ID marking as fulfilled
 * @returns {Promise<void>}
 */
export const markOrderAsFulfilled = async (orderId, driverId) => {
  try {
    // First, get the order details to access pricing information
    const orderRef = doc(db, 'orders', orderId);
    const orderSnapshot = await getDoc(orderRef);
    
    if (!orderSnapshot.exists()) {
      throw new Error('Order not found');
    }
    
    const orderData = orderSnapshot.data();
    
    // Update order status first
    await updateDoc(orderRef, {
      status: 'fulfilled',
      fulfilledBy: driverId,
      fulfilledAt: new Date(),
      updatedAt: new Date()
    });
    
    // Transfer payment to driver if order has a bid price
    if (orderData.bidPrice && orderData.bidPrice > 0) {
      try {
        console.log(`Transferring $${orderData.bidPrice} to driver ${driverId} for order ${orderId}`);
        
        const transfer = await transferToDriver(
          driverId,
          orderData.bidPrice,
          orderId,
          {
            customerUserId: orderData.userId,
            orderType: 'delivery',
            pickupAddress: orderData.pickupAddress,
            destinationAddress: orderData.destinationAddress,
            completedAt: new Date().toISOString()
          }
        );
        
        // Update order with transfer information
        await updateDoc(orderRef, {
          paymentTransfer: {
            transferId: transfer.id,
            amount: orderData.bidPrice,
            transferredAt: new Date(),
            status: 'completed'
          },
          updatedAt: new Date()
        });
        
        console.log(`Payment transfer completed: ${transfer.id}`);
        
      } catch (paymentError) {
        console.error('Payment transfer failed:', paymentError);
        
        // Update order with payment failure information
        await updateDoc(orderRef, {
          paymentTransfer: {
            error: paymentError.message,
            amount: orderData.bidPrice,
            attemptedAt: new Date(),
            status: 'failed'
          },
          updatedAt: new Date()
        });
        
        // Don't throw the error - order is still fulfilled even if payment fails
        // The payment can be retried later
        console.warn('Order marked as fulfilled but payment transfer failed. Manual intervention may be required.');
      }
    } else {
      console.log('No bid price found for order, skipping payment transfer');
    }
    
  } catch (error) {
    console.error('Error marking order as fulfilled:', error);
    throw error;
  }
};

/**
 * Retry payment transfer for a fulfilled order
 * @param {string} orderId - Order ID
 * @returns {Promise<void>}
 */
export const retryPaymentTransfer = async (orderId) => {
  try {
    const orderRef = doc(db, 'orders', orderId);
    const orderSnapshot = await getDoc(orderRef);
    
    if (!orderSnapshot.exists()) {
      throw new Error('Order not found');
    }
    
    const orderData = orderSnapshot.data();
    
    // Check if order is fulfilled and has payment transfer info
    if (orderData.status !== 'fulfilled') {
      throw new Error('Order is not fulfilled');
    }
    
    if (!orderData.paymentTransfer || orderData.paymentTransfer.status !== 'failed') {
      throw new Error('No failed payment transfer to retry');
    }
    
    if (!orderData.bidPrice || orderData.bidPrice <= 0) {
      throw new Error('No valid amount to transfer');
    }
    
    if (!orderData.fulfilledBy) {
      throw new Error('No driver information found');
    }
    
    console.log(`Retrying payment transfer for order ${orderId}`);
    
    const transfer = await transferToDriver(
      orderData.fulfilledBy,
      orderData.bidPrice,
      orderId,
      {
        customerUserId: orderData.userId,
        orderType: 'delivery',
        pickupAddress: orderData.pickupAddress,
        destinationAddress: orderData.destinationAddress,
        completedAt: orderData.fulfilledAt?.toISOString() || new Date().toISOString(),
        retryAttempt: true
      }
    );
    
    // Update order with successful transfer information
    await updateDoc(orderRef, {
      paymentTransfer: {
        transferId: transfer.id,
        amount: orderData.bidPrice,
        transferredAt: new Date(),
        status: 'completed',
        previousFailure: orderData.paymentTransfer,
        retried: true
      },
      updatedAt: new Date()
    });
    
    console.log(`Payment transfer retry successful: ${transfer.id}`);
    return transfer;
    
  } catch (error) {
    console.error('Error retrying payment transfer:', error);
    
    // Update order with retry failure information
    try {
      const orderRef = doc(db, 'orders', orderId);
      const currentDoc = await getDoc(orderRef);
      if (currentDoc.exists()) {
        await updateDoc(orderRef, {
          'paymentTransfer.retryError': error.message,
          'paymentTransfer.retryAttemptedAt': new Date(),
          updatedAt: new Date()
        });
      }
    } catch (updateError) {
      console.error('Error updating retry failure:', updateError);
    }
    
    throw error;
  }
};

/**
 * Get payment transfer status for an order
 * @param {string} orderId - Order ID
 * @returns {Promise<Object|null>} Payment transfer information or null if no transfer
 */
export const getOrderPaymentStatus = async (orderId) => {
  try {
    const orderRef = doc(db, 'orders', orderId);
    const orderSnapshot = await getDoc(orderRef);
    
    if (!orderSnapshot.exists()) {
      throw new Error('Order not found');
    }
    
    const orderData = orderSnapshot.data();
    
    return {
      orderId: orderId,
      bidPrice: orderData.bidPrice || 0,
      status: orderData.status,
      paymentTransfer: orderData.paymentTransfer || null,
      fulfilledAt: orderData.fulfilledAt,
      fulfilledBy: orderData.fulfilledBy
    };
    
  } catch (error) {
    console.error('Error getting payment status:', error);
    throw error;
  }
};

export const updateOrderStatus = async (orderId, status, driverId) => {
  try {
    console.log('🔄 Starting order status update:', {
      orderId,
      status,
      driverId
    });

    const orderRef = doc(db, 'orders', orderId);
    console.log('📝 Fetching order document...');
    const orderDoc = await getDoc(orderRef);
    
    if (!orderDoc.exists()) {
      console.error('❌ Order not found:', orderId);
      throw new Error('Order not found');
    }

    const orderData = orderDoc.data();
    console.log('📦 Order data:', {
      id: orderId,
      status: orderData.status,
      driverId: orderData.driverId,
      requestedDriverId: driverId
    });

    if (orderData.driverId !== driverId) {
      console.error('❌ Unauthorized update attempt:', {
        orderDriverId: orderData.driverId,
        requestingDriverId: driverId
      });
      throw new Error('Unauthorized to update this order');
    }

    const updates = {
      status,
      updatedAt: serverTimestamp()
    };

    // Add timestamps for specific status changes
    if (status === 'picked-up') {
      updates.actualPickupTime = serverTimestamp();
    } else if (status === 'delivered') {
      updates.actualDeliveryTime = serverTimestamp();
    }

    console.log('📝 Updating order with:', updates);
    await updateDoc(orderRef, updates);
    console.log('✅ Order updated successfully');

    // If order is completed, update driver availability and send review request
    if (status === 'delivered' || status === 'cancelled') {
      console.log('🔄 Updating driver availability...');
      await updateDoc(doc(db, 'drivers', driverId), {
        isAvailable: true,
        currentOrderId: null,
        updatedAt: serverTimestamp()
      });
      console.log('✅ Driver availability updated');

      // Send review request when order is delivered
      if (status === 'delivered') {
        console.log('📝 Sending review request...');
        try {
          const { sendReviewRequestMessage } = await import('../services/messagingService');
          const { createOrFindConversation } = await import('../services/messagingService');
          
          // Get driver info
          const driverDoc = await getDoc(doc(db, 'drivers', driverId));
          const driverData = driverDoc.data();
          
          // Find or create conversation between customer and driver
          const conversationId = await createOrFindConversation(
            orderData.userId,
            driverId,
            {
              name: orderData.userName,
              username: orderData.userName,
              email: orderData.userEmail
            },
            {
              name: driverData.username,
              username: driverData.username,
              email: driverData.email
            },
            orderId
          );

          await sendReviewRequestMessage(
            orderId,
            conversationId,
            driverId,
            driverData.username,
            orderData.userId
          );
          
          console.log('✅ Review request sent successfully');
        } catch (reviewError) {
          console.error('❌ Failed to send review request:', reviewError);
          // Don't throw - delivery should still complete even if review request fails
        }
      }
    }

    return true;
  } catch (error) {
    console.error('❌ Error updating order status:', {
      error: error.message,
      stack: error.stack,
      orderId,
      status,
      driverId
    });
    throw error;
  }
};

export const getAvailableOrders = async () => {
  try {
    const ordersRef = collection(db, 'orders');
    const q = query(
      ordersRef,
      where('status', '==', 'pending'),
      orderBy('createdAt', 'desc')
    );

    const querySnapshot = await getDocs(q);
    const orders = [];

    querySnapshot.forEach((doc) => {
      orders.push({
        id: doc.id,
        ...doc.data()
      });
    });

    return orders;
  } catch (error) {
    console.error('Error getting available orders:', error);
    throw error;
  }
};

export const getDriverActiveOrders = async (driverId) => {
  try {
    console.log('🔍 Querying orders for driver:', driverId);
    const ordersRef = collection(db, 'orders');
    const q = query(
      ordersRef,
      where('driverId', '==', driverId)
    );

    const querySnapshot = await getDocs(q);
    const orders = [];

    querySnapshot.forEach((doc) => {
      const orderData = doc.data();
      // Filter active orders in memory instead of in query
      if (['accepted', 'picked-up', 'on-the-way'].includes(orderData.status)) {
        orders.push({
          id: doc.id,
          ...orderData
        });
      }
    });

    // Sort by status and creation date
    orders.sort((a, b) => {
      // First sort by status
      const statusOrder = { 'accepted': 0, 'picked-up': 1, 'on-the-way': 2 };
      const statusDiff = statusOrder[a.status] - statusOrder[b.status];
      if (statusDiff !== 0) return statusDiff;

      // Then sort by creation date
      const dateA = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt);
      const dateB = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt);
      return dateB - dateA;
    });

    console.log('📦 Found active orders:', orders.length);
    return orders;
  } catch (error) {
    console.error('Error getting driver active orders:', error);
    throw error;
  }
};

export const getDriverCompletedOrders = async (driverId) => {
  try {
    const ordersRef = collection(db, 'orders');
    const q = query(
      ordersRef,
      where('driverId', '==', driverId),
      where('status', '==', 'delivered'),
      orderBy('actualDeliveryTime', 'desc'),
      limit(50)
    );

    const querySnapshot = await getDocs(q);
    const orders = [];

    querySnapshot.forEach((doc) => {
      orders.push({
        id: doc.id,
        ...doc.data()
      });
    });

    return orders;
  } catch (error) {
    console.error('Error getting driver completed orders:', error);
    throw error;
  }
};

/**
 * Get order details
 */
export const getOrderDetails = async (orderId) => {
  try {
    const orderRef = doc(db, 'orders', orderId);
    const orderDoc = await getDoc(orderRef);
    
    if (!orderDoc.exists()) {
      throw new Error('Order not found');
    }
    
    return {
      id: orderId,
      ...orderDoc.data()
    };
  } catch (error) {
    console.error('Error getting order details:', error);
    throw error;
  }
}; 