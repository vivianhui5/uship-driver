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
  onSnapshot,
  limit
} from 'firebase/firestore';

/**
 * Get all conversations for a driver
 * @param {string} driverId - Driver ID
 * @returns {Promise<Array>} Array of conversations with unread counts
 */
export const getUserConversations = async (driverId) => {
  try {
    const conversationsRef = collection(db, 'conversations');
    
    // Query for conversations where user is the driver
    const driverQuery = query(conversationsRef, where('driverId', '==', driverId));
    const driverSnapshot = await getDocs(driverQuery);
    
    // Process driver conversations
    const conversationMap = new Map();
    driverSnapshot.forEach((doc) => {
      conversationMap.set(doc.id, {
        id: doc.id,
        ...doc.data(),
      });
    });
    
    const userConversations = Array.from(conversationMap.values());

    // OPTIMIZATION: Get all unread counts in a single batch query instead of N+1 queries
    if (userConversations.length === 0) {
      return [];
    }

    const conversationIds = userConversations.map(conv => conv.id);
    const unreadCounts = await getBatchUnreadCounts(conversationIds, driverId);
    
    // Map unread counts to conversations
    const conversationsWithUnread = userConversations.map((conversation, index) => ({
      ...conversation,
      unreadCount: unreadCounts[index] || 0
    }));

    // Sort by last message time
    conversationsWithUnread.sort((a, b) => {
      const dateA = a.lastMessageAt?.toDate ? a.lastMessageAt.toDate() : new Date(a.lastMessageAt || 0);
      const dateB = b.lastMessageAt?.toDate ? b.lastMessageAt.toDate() : new Date(b.lastMessageAt || 0);
      return dateB - dateA;
    });

    // Keep only one conversation per unique user (most recent one)
    const uniqueConversations = [];
    const seenUsers = new Set();
    
    conversationsWithUnread.forEach((conversation) => {
      // Use customer ID as the unique identifier since this is a driver app
      const customerId = conversation.customerId;
      
      if (!seenUsers.has(customerId)) {
        seenUsers.add(customerId);
        uniqueConversations.push(conversation);
      }
    });

    return uniqueConversations;
  } catch (error) {
    console.error('Error loading conversations:', error);
    throw error;
  }
};

/**
 * Get messages for a conversation
 * @param {string} conversationId - Conversation ID
 * @returns {Promise<Array>} Array of messages
 */
export const getConversationMessages = async (conversationId) => {
  try {
    const messagesRef = collection(db, 'messages');
    const q = query(
      messagesRef,
      where('conversationId', '==', conversationId)
    );

    const querySnapshot = await getDocs(q);
    const messages = [];
    
    querySnapshot.forEach((doc) => {
      messages.push({
        id: doc.id,
        ...doc.data(),
      });
    });

    // Sort by creation date (newest first for inverted FlatList)
    messages.sort((a, b) => {
      const dateA = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
      const dateB = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
      return dateB - dateA; // Reverse order: newest first
    });

    return messages;
  } catch (error) {
    console.error('Error loading messages:', error);
    throw error;
  }
};

/**
 * Send a message
 * @param {Object} messageData - Message data
 * @returns {Promise<string>} Message ID
 */
export const sendMessage = async (messageData) => {
  try {
    const messagesRef = collection(db, 'messages');
    const messageToSave = {
      ...messageData,
      createdAt: new Date(),
      readBy: { [messageData.senderId]: true } // Initialize with sender as having read it
    };
    
    const docRef = await addDoc(messagesRef, messageToSave);
    return docRef.id;
  } catch (error) {
    console.error('Error sending message:', error);
    throw error;
  }
};

/**
 * Update conversation's last message info
 * @param {string} conversationId - Conversation ID
 * @param {string} lastMessage - Last message text
 * @param {string} senderId - Sender ID
 * @returns {Promise<void>}
 */
export const updateConversationLastMessage = async (conversationId, lastMessage, senderId) => {
  try {
    const conversationRef = doc(db, 'conversations', conversationId);
    await updateDoc(conversationRef, {
      lastMessage,
      lastMessageAt: new Date(),
      lastMessageBy: senderId,
    });
  } catch (error) {
    console.error('Error updating conversation:', error);
    throw error;
  }
};

/**
 * Create or find conversation between customer and driver
 * @param {string} customerId - Customer user ID
 * @param {string} driverId - Driver user ID
 * @param {Object} customerInfo - Customer info
 * @param {Object} driverInfo - Driver info
 * @param {string} orderId - Order ID (optional)
 * @returns {Promise<string>} Conversation ID
 */
export const createOrFindConversation = async (customerId, driverId, customerInfo, driverInfo, orderId = null) => {
  try {
    // Input validation
    if (!customerId || !driverId) {
      throw new Error(`Missing user IDs: customerId=${customerId}, driverId=${driverId}`);
    }

    // Check if conversation already exists between this customer and driver
    const conversationsRef = collection(db, 'conversations');
    const existingConvoQuery = query(
      conversationsRef,
      where('customerId', '==', customerId),
      where('driverId', '==', driverId)
    );
    
    const existingSnapshot = await getDocs(existingConvoQuery);
    
    // Check if conversation exists
    let existingConversation = null;
    existingSnapshot.forEach((doc) => {
      existingConversation = { id: doc.id, ...doc.data() };
    });
    
    if (existingConversation) {
      return existingConversation.id;
    }

    // Create new conversation with driver/customer specific fields
    const conversationData = {
      ...(orderId && { orderId }),
      customerId,
      customerName: customerInfo.name || customerInfo.username,
      customerEmail: customerInfo.email,
      driverId,
      driverName: driverInfo.name || driverInfo.username,
      driverEmail: driverInfo.email,
      participants: [customerId, driverId], // For Firestore rules
      lastMessage: '',
      lastMessageAt: new Date(),
      lastMessageBy: '',
      createdAt: new Date(),
    };

    const docRef = await addDoc(conversationsRef, conversationData);
    return docRef.id;
  } catch (error) {
    console.error('Error creating/finding conversation:', error);
    throw error;
  }
};

/**
 * Update message status (for negotiations)
 * @param {string} messageId - Message ID
 * @param {string} status - New status
 * @returns {Promise<void>}
 */
export const updateMessageStatus = async (messageId, status) => {
  try {
    const messageRef = doc(db, 'messages', messageId);
    await updateDoc(messageRef, {
      'negotiationData.status': status
    });
  } catch (error) {
    console.error('Error updating message status:', error);
    throw error;
  }
};

/**
 * Send a complete message with conversation update
 * @param {Object} messageData - Message data
 * @param {string} conversationId - Conversation ID
 * @returns {Promise<string>} Message ID
 */
export const sendCompleteMessage = async (messageData, conversationId) => {
  try {
    console.log('📤 sendCompleteMessage called with:', { messageData, conversationId });
    
    // Send the message
    const messageId = await sendMessage(messageData);
    console.log('📤 Message sent successfully with ID:', messageId);
    
    // Update conversation
    await updateConversationLastMessage(
      conversationId, 
      messageData.message, 
      messageData.senderId
    );
    console.log('📤 Conversation updated successfully');
    
    return messageId;
  } catch (error) {
    console.error('Error sending complete message:', error);
    throw error;
  }
};

/**
 * Create conversation for an order between customer and driver
 * @param {string} orderId - Order ID
 * @param {Object} customer - Customer info
 * @param {Object} driver - Driver info
 * @returns {Promise<string>} Conversation ID
 */
export const createConversationForOrder = async (orderId, customer, driver) => {
  try {
    // Check if conversation already exists between this customer and driver
    const existingConversationId = await createOrFindConversation(
      customer.userId, 
      driver.driverId, 
      {
        name: customer.userName,
        username: customer.userName,
        email: customer.userEmail
      },
      {
        name: driver.driverName,
        username: driver.driverName,
        email: driver.driverEmail
      },
      orderId
    );

    // No initial message here - the detailed pickup time message will be sent from DeliveryScreen
    // This prevents duplicate messages during order acceptance

    return existingConversationId;
  } catch (error) {
    console.error('Error creating conversation:', error);
    throw error;
  }
};

/**
 * Send a delivery completion message with photo to customer
 * @param {string} orderId - Order ID
 * @param {string} conversationId - Conversation ID
 * @param {string} driverId - Driver ID
 * @param {string} driverName - Driver name
 * @param {string} customerId - Customer ID
 * @param {Object} photoData - Photo data from camera (should include downloadURL from Firebase Storage)
 * @returns {Promise<string>} Message ID
 */
export const sendDeliveryCompletionMessage = async (orderId, conversationId, driverId, driverName, customerId, photoData, flagReason = null) => {
  try {
    // Ensure all values are strings or numbers, no undefined/null
    // Create message based on whether delivery was flagged
    let messageText = '📦 Your order has been delivered! Here is proof of delivery. Please leave a review for your driver in My Packages screen.';
    if (flagReason) {
      const reasonText = flagReason === 'photo and driver' ? 'both the driver and photo location' : `the ${flagReason}`;
      messageText = `📦 Your order has been delivered but flagged because ${reasonText} was too far from the delivery location.\n\nWe will look into this, and in the meantime please let us know if you did not receive your package.`;
    }

    const deliveryMessage = {
      conversationId: String(conversationId),
      senderId: String(driverId),
      senderName: String(driverName || ''),
      message: messageText,
      messageType: 'delivery_completion',
      orderId: String(orderId),
      driverId: String(driverId),
      driverName: String(driverName || ''),
      customerId: String(customerId),
      completedAt: new Date().toISOString(),
      photoDownloadURL: photoData.downloadURL || '',
      photoFilename: photoData.filename || '',
      photoWidth: parseInt(photoData.width) || 0,
      photoHeight: parseInt(photoData.height) || 0,
      photoSize: parseInt(photoData.size) || 0,
      createdAt: new Date().toISOString(),
      readBy: { [String(driverId)]: true },
      flagged: !!flagReason,
      flagReason: flagReason || null
    };

    const messageId = await sendMessage(deliveryMessage);
    
    // Update conversation with delivery completion message
    await updateConversationLastMessage(
      conversationId,
      '📦 Delivery completed with photo',
      driverId
    );

    return messageId;
  } catch (error) {
    console.error('Error sending delivery completion message:', error);
    throw error;
  }
};

/**
 * Send a review request message to customer after delivery
 * @param {string} orderId - Order ID
 * @param {string} conversationId - Conversation ID
 * @param {string} driverId - Driver ID
 * @param {string} driverName - Driver name
 * @param {string} customerId - Customer ID
 * @returns {Promise<string>} Message ID
 */
export const sendReviewRequestMessage = async (orderId, conversationId, driverId, driverName, customerId) => {
  try {
    const reviewRequestMessage = {
      conversationId,
      senderId: driverId,
      senderName: driverName,
      message: `📦 Your delivery has been completed! How was your experience? Please take a moment to rate your driver.`,
      messageType: 'review_request',
      reviewData: {
        orderId,
        driverId,
        driverName,
        customerId,
        status: 'pending' // pending, completed
      },
      createdAt: new Date(),
      readBy: { [driverId]: true }
    };

    const messageId = await sendMessage(reviewRequestMessage);
    
    // Update conversation with this review request
    await updateConversationLastMessage(
      conversationId,
      'Review request sent',
      driverId
    );

    return messageId;
  } catch (error) {
    console.error('Error sending review request:', error);
    throw error;
  }
};

/**
 * Get conversation by order ID
 * @param {string} orderId - Order ID
 * @returns {Promise<string|null>} Conversation ID or null if not found
 */
export const getConversationByOrderId = async (orderId) => {
  try {
    const conversationsRef = collection(db, 'conversations');
    const q = query(conversationsRef, where('orderId', '==', orderId));
    const snapshot = await getDocs(q);
    
    if (!snapshot.empty) {
      return snapshot.docs[0].id;
    }
    
    return null;
  } catch (error) {
    console.error('Error getting conversation by order ID:', error);
    return null;
  }
};

/**
 * Get unread message count for a user in a conversation
 * @param {string} conversationId - Conversation ID
 * @param {string} currentUserId - User ID
 * @returns {Promise<number>} Number of unread messages
 */
export const getUnreadMessageCount = async (conversationId, currentUserId) => {
  try {
    // Get all messages for this conversation
    const messagesRef = collection(db, 'messages');
    const q = query(
      messagesRef,
      where('conversationId', '==', conversationId)
    );
    
    const snapshot = await getDocs(q);
    let unreadCount = 0;
    
    // Count messages that are not read by current user and not sent by current user
    snapshot.forEach((doc) => {
      const message = doc.data();
      const isReadByCurrentUser = message.readBy && message.readBy[currentUserId] === true;
      const isSentByCurrentUser = message.senderId === currentUserId;
      
      if (!isSentByCurrentUser && !isReadByCurrentUser) {
        unreadCount++;
      }
    });
    
    return unreadCount;
  } catch (error) {
    console.error('Error counting unread messages:', error);
    return 0;
  }
};

/**
 * Mark all messages in a conversation as read by a user
 * @param {string} conversationId - Conversation ID
 * @param {string} userId - User ID
 * @returns {Promise<void>}
 */
export const markConversationAsRead = async (conversationId, userId) => {
  try {
    const messagesRef = collection(db, 'messages');
    const q = query(
      messagesRef,
      where('conversationId', '==', conversationId)
    );

    const querySnapshot = await getDocs(q);
    
    const updatePromises = [];
    querySnapshot.forEach((docSnapshot) => {
      const messageData = docSnapshot.data();
      
      // Only mark messages not sent by this user
      if (messageData.senderId !== userId) {
        // If user hasn't read this message yet, mark it as read
        if (!messageData.readBy || messageData.readBy[userId] !== true) {
          updatePromises.push(
            updateDoc(doc(db, 'messages', docSnapshot.id), {
              [`readBy.${userId}`]: true
            })
          );
        }
      }
    });

    await Promise.all(updatePromises);
    console.log(`Marked ${updatePromises.length} messages as read for user ${userId} in conversation ${conversationId}`);
  } catch (error) {
    console.error('Error marking conversation as read:', error);
    throw error;
  }
}; 

/**
 * Set up real-time listener for driver conversations
 * @param {string} driverId - Driver ID
 * @param {Function} onUpdate - Callback when conversations update
 * @returns {Function} Unsubscribe function
 */
export const listenToUserConversations = (driverId, onUpdate) => {
  try {
    const conversationsRef = collection(db, 'conversations');
    
    // Query for conversations where user is the driver
    const driverQuery = query(
      conversationsRef,
      where('driverId', '==', driverId)
    );

    // Set up listener for driver conversations
    const unsubscribe = onSnapshot(driverQuery, async (snapshot) => {
      const conversations = [];
      
      // Process driver conversations
      snapshot.forEach((doc) => {
        conversations.push({
          id: doc.id,
          ...doc.data(),
        });
      });

      // Get unread counts and process conversations
      if (conversations.length > 0) {
        const conversationIds = conversations.map(conv => conv.id);
        const unreadCounts = await getBatchUnreadCounts(conversationIds, driverId);
        
        // Map unread counts to conversations
        const conversationsWithUnread = conversations.map((conversation, index) => ({
          ...conversation,
          unreadCount: unreadCounts[index] || 0
        }));

        // Sort by last message time
        conversationsWithUnread.sort((a, b) => {
          const dateA = a.lastMessageAt?.toDate ? a.lastMessageAt.toDate() : new Date(a.lastMessageAt || 0);
          const dateB = b.lastMessageAt?.toDate ? b.lastMessageAt.toDate() : new Date(b.lastMessageAt || 0);
          return dateB - dateA;
        });

        // Keep only one conversation per unique customer (most recent one)
        const uniqueConversations = [];
        const seenCustomers = new Set();
        
        conversationsWithUnread.forEach((conversation) => {
          const customerId = conversation.customerId;
          
          if (!seenCustomers.has(customerId)) {
            seenCustomers.add(customerId);
            uniqueConversations.push(conversation);
          }
        });

        onUpdate(uniqueConversations);
      } else {
        onUpdate([]);
      }
    }, (error) => {
      console.error('Error in driver listener:', error);
    });

    // Return cleanup function
    return unsubscribe;
  } catch (error) {
    console.error('Error setting up conversation listener:', error);
    throw error;
  }
};



/**
 * Set up real-time listener for conversation messages
 * @param {string} conversationId - Conversation ID
 * @param {Function} onUpdate - Callback when messages update
 * @returns {Function} Unsubscribe function
 */
export const listenToConversationMessages = (conversationId, onUpdate) => {
  try {
    const messagesRef = collection(db, 'messages');
    const q = query(
      messagesRef,
      where('conversationId', '==', conversationId)
      // Removed orderBy to avoid index requirement - will sort on client side
    );

    return onSnapshot(q, (snapshot) => {
      const messages = [];
      snapshot.forEach((doc) => {
        messages.push({
          id: doc.id,
          ...doc.data(),
        });
      });
      
      // Sort messages by creation time (newest first for inverted FlatList)
      const sortedMessages = messages.sort((a, b) => {
        const dateA = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
        const dateB = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
        return dateB - dateA; // Reverse order: newest first
      });
      
      onUpdate(sortedMessages);
    }, (error) => {
      console.error('Error listening to messages:', error);
    });
  } catch (error) {
    console.error('Error setting up message listener:', error);
    throw error;
  }
};

/**
 * Get unread counts for multiple conversations in a single batch query
 * @param {Array<string>} conversationIds - Array of conversation IDs
 * @param {string} currentUserId - User ID
 * @returns {Promise<Array<number>>} Array of unread counts corresponding to conversationIds
 */
export const getBatchUnreadCounts = async (conversationIds, currentUserId) => {
  try {
    if (conversationIds.length === 0) {
      return [];
    }

    const messagesRef = collection(db, 'messages');
    
    // Use 'in' operator to query multiple conversations at once
    const q = query(
      messagesRef,
      where('conversationId', 'in', conversationIds)
    );
    
    const snapshot = await getDocs(q);
    
    // Initialize unread count map
    const unreadCountMap = {};
    conversationIds.forEach(id => {
      unreadCountMap[id] = 0;
    });
    
    // Count unread messages for each conversation
    snapshot.forEach((doc) => {
      const message = doc.data();
      const conversationId = message.conversationId;
      
      // Skip if this conversation wasn't requested
      if (!unreadCountMap.hasOwnProperty(conversationId)) {
        return;
      }
      
      const isReadByCurrentUser = message.readBy && message.readBy[currentUserId] === true;
      const isSentByCurrentUser = message.senderId === currentUserId;
      
      // Count messages that are not read by current user and not sent by current user
      if (!isSentByCurrentUser && !isReadByCurrentUser) {
        unreadCountMap[conversationId]++;
      }
    });
    
    // Return unread counts in the same order as input conversationIds
    return conversationIds.map(id => unreadCountMap[id]);
    
  } catch (error) {
    console.error('Error getting batch unread counts:', error);
    // Return array of zeros as fallback
    return new Array(conversationIds.length).fill(0);
  }
};

/**
 * Efficient unread count using single query with limit
 * @param {string} conversationId - Conversation ID
 * @param {string} currentUserId - User ID
 * @returns {Promise<number>} Number of unread messages
 */
export const getUnreadMessageCountEfficient = async (conversationId, currentUserId) => {
  try {
    const messagesRef = collection(db, 'messages');
    const q = query(
      messagesRef,
      where('conversationId', '==', conversationId),
      limit(100) // Limit to prevent excessive reads
    );
    
    const snapshot = await getDocs(q);
    let unreadCount = 0;
    
    snapshot.forEach((doc) => {
      const message = doc.data();
      const isReadByCurrentUser = message.readBy && message.readBy[currentUserId] === true;
      const isSentByCurrentUser = message.senderId === currentUserId;
      
      // Count messages that are not read by current user and not sent by current user
      if (!isSentByCurrentUser && !isReadByCurrentUser) {
        unreadCount++;
      }
    });
    
    return unreadCount;
  } catch (error) {
    console.error('Error counting unread messages efficiently:', error);
    return 0;
  }
}; 