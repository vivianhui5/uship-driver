import { db } from '../config/firebase';
import { 
  doc, 
  updateDoc, 
  getDoc,
  serverTimestamp
} from 'firebase/firestore';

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

export const updateOrderStatus = async (orderId, status, driverId, flagReason = null, cancellationFeeProcessed = false) => {
  try {

    const orderRef = doc(db, 'orders', orderId);
    const orderDoc = await getDoc(orderRef);
    
    if (!orderDoc.exists()) {
      console.error('Order not found:', orderId);
      throw new Error('Order not found');
    }

    const orderData = orderDoc.data();

    if (orderData.driverId !== driverId) {
      throw new Error('Unauthorized to update this order');
    }

    const updates = {
      status,
      updatedAt: serverTimestamp()
    };

    // Add flag reason if provided
    if (flagReason) {
      updates.flagged = true;
      updates.flagReason = flagReason;
      updates.flaggedAt = serverTimestamp();
    }

    // Add cancellation fee processed flag if provided
    if (cancellationFeeProcessed) {
      updates.cancellationFeeProcessed = true;
      updates.cancellationFeeProcessedAt = serverTimestamp();
    }

    // Add timestamps for specific status changes
    if (status === 'on-the-way') {
      updates.actualPickupTime = serverTimestamp();
    } else if (status === 'delivered') {
      updates.actualDeliveryTime = serverTimestamp();
    }

    await updateDoc(orderRef, updates);

    // If order is completed, update driver availability and send review request
    if (status === 'delivered' || status === 'cancelled') {
      await updateDoc(doc(db, 'drivers', driverId), {
        isAvailable: true,
        currentOrderId: null,
        updatedAt: serverTimestamp()
      });
    }

    return true;
  } catch (error) {
    console.error('Error updating order status:', error);
    throw error;
  }
};

