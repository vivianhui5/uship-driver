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
 * Get all conversations for a user with unread counts
 * @param {string} userId - User ID
 * @returns {Promise<Array>} Array of conversations with unread counts
 */
export const getUserConversations = async (userId) => {
  try {
    const conversationsRef = collection(db, 'conversations');
    
    // CORRECT: Query for conversations where user is participant1
    const q1 = query(conversationsRef, where('participant1Id', '==', userId));
    const snapshot1 = await getDocs(q1);
    
    // CORRECT: Query for conversations where user is participant2  
    const q2 = query(conversationsRef, where('participant2Id', '==', userId));
    const snapshot2 = await getDocs(q2);
    
    // Combine results and remove duplicates
    const conversationMap = new Map();
    
    [snapshot1, snapshot2].forEach(snapshot => {
      snapshot.forEach((doc) => {
        conversationMap.set(doc.id, {
          id: doc.id,
          ...doc.data(),
        });
      });
    });
    
    const userConversations = Array.from(conversationMap.values());

    // OPTIMIZATION: Get all unread counts in a single batch query instead of N+1 queries
    if (userConversations.length === 0) {
      return [];
    }

    const conversationIds = userConversations.map(conv => conv.id);
    const unreadCounts = await getBatchUnreadCounts(conversationIds, userId);
    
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
      const otherUserId = conversation.participant1Id === userId 
        ? conversation.participant2Id 
        : conversation.participant1Id;
      
      if (!seenUsers.has(otherUserId)) {
        seenUsers.add(otherUserId);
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
 * Create or find conversation between two users
 * @param {string} userId1 - First user ID
 * @param {string} userId2 - Second user ID
 * @param {Object} user1Info - First user info
 * @param {Object} user2Info - Second user info
 * @param {string} orderId - Order ID (optional)
 * @returns {Promise<string>} Conversation ID
 */
export const createOrFindConversation = async (userId1, userId2, user1Info, user2Info, orderId = null) => {
  try {
    // Input validation
    if (!userId1 || !userId2) {
      throw new Error(`Missing user IDs: userId1=${userId1}, userId2=${userId2}`);
    }

    // Check if conversation already exists between these two users
    const conversationsRef = collection(db, 'conversations');
    const existingConvoQuery = query(
      conversationsRef,
      where('participant1Id', 'in', [userId1, userId2]),
      where('participant2Id', 'in', [userId1, userId2])
    );
    
    const existingSnapshot = await getDocs(existingConvoQuery);
    
    // Filter to find conversation between these exact two users
    let existingConversation = null;
    existingSnapshot.forEach((doc) => {
      const data = doc.data();
      if ((data.participant1Id === userId1 && data.participant2Id === userId2) ||
          (data.participant1Id === userId2 && data.participant2Id === userId1)) {
        existingConversation = { id: doc.id, ...data };
      }
    });
    
    if (existingConversation) {
      return existingConversation.id;
    }

    // Create new conversation
    const conversationData = {
      ...(orderId && { orderId }),
      participant1Id: userId1,
      participant1Name: user1Info.name || user1Info.username,
      participant1Email: user1Info.email,
      participant2Id: userId2,
      participant2Name: user2Info.name || user2Info.username,
      participant2Email: user2Info.email,
      participants: [userId1, userId2], // Add participants array for Firestore rules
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
    // Check if conversation already exists between these two users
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
 * Set up real-time listener for user conversations
 * @param {string} userId - User ID
 * @param {Function} onUpdate - Callback when conversations update
 * @returns {Function} Unsubscribe function
 */
export const listenToUserConversations = (userId, onUpdate) => {
  try {
    const conversationsRef = collection(db, 'conversations');
    
    // CORRECT: Query for conversations where user is participant1
    const q1 = query(
      conversationsRef,
      where('participant1Id', '==', userId)
    );
    
    // CORRECT: Query for conversations where user is participant2
    const q2 = query(
      conversationsRef,
      where('participant2Id', '==', userId)
    );

    // Set up listener for participant1 conversations
    const unsubscribe1 = onSnapshot(q1, (snapshot1) => {
      const conversations = [];
      
      // Process participant1 conversations
      snapshot1.forEach((doc) => {
        conversations.push({
          id: doc.id,
          ...doc.data(),
        });
      });

      // Set up listener for participant2 conversations
      const unsubscribe2 = onSnapshot(q2, async (snapshot2) => {
        const allConversations = [...conversations];
        
        // Process participant2 conversations
        snapshot2.forEach((doc) => {
          allConversations.push({
            id: doc.id,
            ...doc.data(),
          });
        });

              // OPTIMIZATION: Get all unread counts in a single batch query instead of N+1 queries
        if (allConversations.length > 0) {
          const conversationIds = allConversations.map(conv => conv.id);
          const unreadCounts = await getBatchUnreadCounts(conversationIds, userId);
          
          // Map unread counts to conversations
          const conversationsWithUnread = allConversations.map((conversation, index) => ({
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
            const otherUserId = conversation.participant1Id === userId 
              ? conversation.participant2Id 
              : conversation.participant1Id;
            
            if (!seenUsers.has(otherUserId)) {
              seenUsers.add(otherUserId);
              uniqueConversations.push(conversation);
            }
          });

          onUpdate(uniqueConversations);
        } else {
          onUpdate([]);
        }
      }, (error) => {
        console.error('Error in participant2 listener:', error);
      });

      // Store unsubscribe2 for cleanup
      unsubscribe1.unsubscribe2 = unsubscribe2;
    }, (error) => {
      console.error('Error in participant1 listener:', error);
    });

    // Return combined unsubscribe function
    return () => {
      if (unsubscribe1.unsubscribe2) {
        unsubscribe1.unsubscribe2();
      }
      unsubscribe1();
    };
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