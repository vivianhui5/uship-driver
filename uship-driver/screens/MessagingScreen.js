import React, { useState, useEffect, useRef } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity, 
  TextInput,
  Alert,
  RefreshControl,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  SafeAreaView
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { Ionicons } from '@expo/vector-icons';

// Import new utilities and components
import { formatTime, formatDate, isFutureDate } from '../utils/dateUtils';
import MessageItem from '../components/MessageItem';
import { 
  sendCompleteMessage,
  updateMessageStatus,
  markConversationAsRead,
  listenToUserConversations,
  listenToConversationMessages,
  getConversationMessages
} from '../services/messagingService';
import { 
  getOrdersBetweenUsers, 
  updateOrder,
  resetOrderToUnfulfilled 
} from '../services/orderService';

export default function MessagingScreen({ onUnreadCountChange, route, navigation }) {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [showChatModal, setShowChatModal] = useState(false);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [totalUnreadCount, setTotalUnreadCount] = useState(0);
  // Negotiation response states
  const [selectedNegotiation, setSelectedNegotiation] = useState(null);
  const [responseType, setResponseType] = useState('accept');
  const { currentUser, userProfile } = useAuth();
  
  // Refs for cleanup
  const conversationsUnsubscribe = useRef(null);
  const messagesUnsubscribe = useRef(null);
  const messagesListRef = useRef(null);

  // Set up real-time listeners instead of useEffect polling
  useEffect(() => {
    if (userProfile) {
      console.log('🔍 Setting up conversation listener for user:', userProfile.id);
      
      // Set up real-time conversation listener
      conversationsUnsubscribe.current = listenToUserConversations(
        userProfile.id,
        (updatedConversations) => {
          console.log('📱 Conversations updated via listener:', updatedConversations.length);
          console.log('📱 Conversations data:', updatedConversations);
          
          setConversations(updatedConversations);
          
          // Calculate total unread count
          const unreadCount = updatedConversations.reduce((total, conv) => {
            return total + (conv.unreadCount || 0);
          }, 0);
          setTotalUnreadCount(unreadCount);
          
          // Notify parent component about unread count change
          if (onUnreadCountChange) {
            onUnreadCountChange(unreadCount);
          }
          
          setLoading(false);
        }
      );
    } else {
      console.log('❌ No userProfile available for conversation listener');
    }

    // Cleanup function
    return () => {
      if (conversationsUnsubscribe.current) {
        conversationsUnsubscribe.current();
      }
      if (messagesUnsubscribe.current) {
        messagesUnsubscribe.current();
      }
    };
  }, [userProfile, onUnreadCountChange]);

  // Handle navigation to specific conversation
  useEffect(() => {
    if (route?.params?.conversationId && conversations.length > 0 && !showChatModal) {
      const targetConversation = conversations.find(conv => conv.id === route.params.conversationId);
      if (targetConversation) {
        openChat(targetConversation);
        // Clear the navigation params after opening to prevent auto-opening on future Messages tab access
        if (navigation && navigation.setParams) {
          navigation.setParams({ conversationId: undefined, fromProfile: undefined });
        }
      }
    }
  }, [route?.params?.conversationId, conversations, showChatModal]);



  // With inverted FlatList, no need to manually scroll - newest messages appear at bottom naturally

  const loadConversations = async () => {
    // Fallback to old method for debugging
    try {
      console.log('🔄 Fallback: Loading conversations manually...');
      const { getUserConversations } = await import('../services/messagingService');
      const conversations = await getUserConversations(userProfile.id);
      console.log('🔄 Fallback: Loaded conversations:', conversations.length);
      setConversations(conversations);
      
      // Calculate total unread count
      const unreadCount = conversations.reduce((total, conv) => {
        return total + (conv.unreadCount || 0);
      }, 0);
      setTotalUnreadCount(unreadCount);
      
      // Notify parent component about unread count change
      if (onUnreadCountChange) {
        onUnreadCountChange(unreadCount);
      }
      
      setLoading(false);
    } catch (error) {
      console.error('❌ Fallback: Error loading conversations:', error);
    }
    setRefreshing(false);
  };

  const openChat = async (conversation) => {
    setSelectedConversation(conversation);
    setShowChatModal(true);
    setMessagesLoading(true);
    
    // First, load existing messages for this conversation
    try {
      const existingMessages = await getConversationMessages(conversation.id);
      setMessages(existingMessages);
    } catch (error) {
      console.error('Error loading existing messages:', error);
      setMessages([]);
    }
    
    // Set up real-time message listener for this conversation
    if (messagesUnsubscribe.current) {
      messagesUnsubscribe.current();
      messagesUnsubscribe.current = null;
    }
    
    messagesUnsubscribe.current = listenToConversationMessages(
      conversation.id,
      (updatedMessages) => {
        setMessages(updatedMessages);
        setMessagesLoading(false);
      }
    );
    
    // Mark conversation as read
    try {
      await markConversationAsRead(conversation.id, userProfile.id);
    } catch (error) {
      console.error('Error marking conversation as read:', error);
    }
    
    setMessagesLoading(false);
  };

  const closeChat = () => {
    setShowChatModal(false);
    setSelectedConversation(null);
    setMessages([]);
    setNewMessage('');
    
    // Clean up message listener
    if (messagesUnsubscribe.current) {
      messagesUnsubscribe.current();
      messagesUnsubscribe.current = null;
    }
  };

  // Scroll function no longer needed with inverted FlatList approach



  const sendMessage = async () => {
    if (!newMessage.trim() || !selectedConversation) return;



    try {
      const messageData = {
        conversationId: selectedConversation.id,
        senderId: userProfile.id,
        senderName: userProfile.username,
        message: newMessage.trim(),
      };

      console.log('📤 Message data:', messageData);
      const messageId = await sendCompleteMessage(messageData, selectedConversation.id);
      console.log('📤 Message sent successfully with ID:', messageId);

      setNewMessage('');
      // Messages and conversations are now updated in real-time via listeners

    } catch (error) {
      console.error('Error sending message:', error);
      Alert.alert('Error', 'Failed to send message');
    }
  };

  const handleAcceptNegotiation = (message) => {
    setSelectedNegotiation(message);
    setResponseType('accept');
    submitNegotiationResponse();
  };

  const handleRejectNegotiation = (message) => {
    setSelectedNegotiation(message);
    setResponseType('reject');
    submitNegotiationResponse();
  };

  const submitNegotiationResponse = async () => {
    if (!selectedNegotiation) return;

    try {
      let responseMessage = '';

      if (responseType === 'accept') {
        // Accept the negotiation - update order
        responseMessage = `✅ I accept your offer for Order #${selectedNegotiation.negotiationData.orderId.slice(-6)}!`;
        
        // Update the order with the negotiated terms
        await updateOrder(selectedNegotiation.negotiationData.orderId, {
          pickupAddress: selectedNegotiation.negotiationData.pickupAddress,
          destinationAddress: selectedNegotiation.negotiationData.destinationAddress,
          bidPrice: selectedNegotiation.negotiationData.proposedPrice,
          accepted: 'yes',
          acceptedBy: selectedNegotiation.negotiationData.driverInfo,
          acceptedAt: new Date(),
          status: 'accepted'
        });

      } else if (responseType === 'reject') {
        // Reject the negotiation - make order unfulfilled and available again
        responseMessage = `❌ I reject your offer for Order #${selectedNegotiation.negotiationData.orderId.slice(-6)}. The order is now available for other drivers.`;
        
        // Reset the order to unfulfilled state
        await resetOrderToUnfulfilled(selectedNegotiation.negotiationData.orderId);
      }

      // Send response message
      const messageData = {
        conversationId: selectedConversation.id,
        senderId: userProfile.id,
        senderName: userProfile.username,
        message: responseMessage,
        messageType: 'negotiation_response',
        negotiationData: {
          orderId: selectedNegotiation.negotiationData.orderId,
          originalNegotiation: selectedNegotiation.negotiationData,
          response: responseType,
          status: responseType
        }
      };

      await sendCompleteMessage(messageData, selectedConversation.id);

      // Update the original negotiation message status
      await updateMessageStatus(selectedNegotiation.id, responseType);

      Alert.alert('Success', 'Your response has been sent!');
      
      setSelectedNegotiation(null);
      
      // Messages and conversations are now updated in real-time via listeners

    } catch (error) {
      console.error('Error submitting negotiation response:', error);
      Alert.alert('Error', 'Failed to send response');
    }
  };

  const getOtherParticipant = (conversation) => {
    return conversation.participant1Id === userProfile.id 
      ? {
          id: conversation.participant2Id,
          name: conversation.participant2Name,
          email: conversation.participant2Email
        }
      : {
          id: conversation.participant1Id,
          name: conversation.participant1Name,
          email: conversation.participant1Email
        };
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadConversations();
  };

  const renderConversationItem = ({ item: conversation }) => {
    const otherParticipant = getOtherParticipant(conversation);
    const isLastMessageMine = conversation.lastMessageBy === userProfile.id;
    const hasUnread = conversation.unreadCount > 0;
    
    // Debug logging
    console.log('🔍 Rendering conversation:', {
      id: conversation.id,
      unreadCount: conversation.unreadCount,
      hasUnread,
      participant1Id: conversation.participant1Id,
      participant2Id: conversation.participant2Id
    });
    
    return (
      <TouchableOpacity
        style={[
          styles.conversationCard,
          hasUnread && styles.unreadConversationCard
        ]}
        onPress={() => openChat(conversation)}
      >
        <View style={styles.avatarContainer}>
          <View style={[styles.avatar, hasUnread && styles.unreadAvatar]}>
            <Text style={styles.avatarText}>
              {otherParticipant.name ? otherParticipant.name.charAt(0).toUpperCase() : '?'}
            </Text>
          </View>
          {hasUnread && (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadCount}>
                {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
              </Text>
            </View>
          )}
        </View>
        
        <View style={styles.conversationContent}>
          <View style={styles.conversationHeader}>
            <Text style={[
              styles.participantName,
              hasUnread && styles.unreadParticipantName
            ]}>
              {otherParticipant.name}
            </Text>
            <Text style={styles.timeText}>{formatTime(conversation.lastMessageAt)}</Text>
          </View>
          
          <Text style={[
            styles.lastMessage,
            hasUnread && styles.unreadLastMessage
          ]} numberOfLines={1}>
            {conversation.lastMessage ? 
              `${isLastMessageMine ? 'You: ' : ''}${conversation.lastMessage}` : 
              'No messages yet'
            }
          </Text>
        </View>
        
        <View style={styles.chevronContainer}>
          <Ionicons name="chevron-forward" size={18} color="#ccc" />
        </View>
      </TouchableOpacity>
    );
  };

  const renderMessageItem = ({ item: message }) => {
    const isMyMessage = message.senderId === userProfile.id;
    
    return (
      <MessageItem
        message={message}
        isMyMessage={isMyMessage}
        currentUser={userProfile}
        onAcceptNegotiation={handleAcceptNegotiation}
        onRejectNegotiation={handleRejectNegotiation}
      />
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Loading conversations...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.welcomeSection}>
        <Text style={styles.welcomeTitle}>Messages</Text>
        <View style={styles.welcomeSubtitle}>
          <Text style={styles.messageCount}>
            {totalUnreadCount > 0 
              ? `${totalUnreadCount} unread message${totalUnreadCount !== 1 ? 's' : ''}`
              : 'All caught up! ✨'
            }
          </Text>
        </View>
      </View>
      
      {conversations.length === 0 ? (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconContainer}>
            <Ionicons name="chatbubbles-outline" size={80} color="#d1d5db" />
          </View>
          <Text style={styles.emptyText}>No messages yet</Text>
          <Text style={styles.emptySubtext}>
            Conversations will appear here when you interact with customers or drivers
          </Text>
          <TouchableOpacity style={styles.debugButton} onPress={loadConversations}>
            <Text style={styles.debugButtonText}>Debug: Load Conversations</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(item) => item.id}
          renderItem={renderConversationItem}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Chat Modal */}
      <Modal
        visible={showChatModal}
        animationType="slide"
        onRequestClose={closeChat}
      >
        <KeyboardAvoidingView 
          style={styles.chatContainer}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          {/* Chat Header */}
          <View style={styles.chatHeader}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={closeChat}
            >
              <Ionicons name="arrow-back" size={24} color="#434fa8" />
            </TouchableOpacity>
            <Text style={styles.chatTitle}>
              {selectedConversation ? getOtherParticipant(selectedConversation).name : 'Chat'}
            </Text>
          </View>

          {/* Messages List */}
          {messagesLoading ? (
            <View style={styles.messagesLoadingContainer}>
              <Text style={styles.messagesLoadingText}>Loading messages...</Text>
            </View>
          ) : messages.length === 0 ? (
            <View style={styles.messagesEmptyContainer}>
              <Text style={styles.messagesEmptyText}>No messages yet</Text>
              <Text style={styles.messagesEmptySubtext}>Start the conversation!</Text>
            </View>
          ) : (
            <FlatList
                ref={messagesListRef}
                data={messages}
                keyExtractor={(item) => item.id}
                renderItem={renderMessageItem}
                style={styles.messagesList}
                contentContainerStyle={styles.messagesContent}
                showsVerticalScrollIndicator={false}
                inverted={true}
              />
          )}

          {/* Message Input */}
          <View style={styles.inputContainer}>
            <TextInput
              style={styles.messageInput}
              placeholder="Type a message..."
              value={newMessage}
              onChangeText={setNewMessage}
              multiline={true}
              maxLength={500}
            />
            <TouchableOpacity
              style={[styles.sendButton, !newMessage.trim() && styles.sendButtonDisabled]}
              onPress={sendMessage}
              disabled={!newMessage.trim()}
            >
              <Ionicons name="send" size={20} color={newMessage.trim() ? "#434fa8" : "#ccc"} />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  welcomeSection: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 8,
  },
  welcomeTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 4,
  },
  welcomeSubtitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  messageCount: {
    fontSize: 15,
    color: '#6b7280',
    fontWeight: '500',
  },
  notificationBadge: {
    backgroundColor: '#dc3545',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  badgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  emptyText: {
    fontSize: 20,
    fontWeight: '600',
    color: '#374151',
    textAlign: 'center',
    marginTop: 20,
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 16,
    color: '#6b7280',
    textAlign: 'center',
    lineHeight: 22,
  },
  debugButton: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 20,
  },
  debugButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
  listContainer: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 20,
  },
  conversationCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  unreadConversationCard: {
    backgroundColor: '#fef7ff',
    borderColor: '#e9d5ff',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },
  avatarContainer: {
    marginRight: 16,
    position: 'relative',
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#434fa8',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  unreadAvatar: {
    backgroundColor: '#7c3aed',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 4,
  },
  avatarText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '700',
  },
  conversationContent: {
    flex: 1,
    marginRight: 12,
  },
  conversationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  participantName: {
    fontSize: 17,
    fontWeight: '600',
    color: '#1f2937',
  },
  unreadParticipantName: {
    color: '#7c3aed',
    fontWeight: '700',
  },
  timeText: {
    fontSize: 13,
    color: '#9ca3af',
    fontWeight: '500',
  },
  lastMessage: {
    fontSize: 15,
    color: '#6b7280',
    marginBottom: 6,
    lineHeight: 20,
  },
  unreadLastMessage: {
    color: '#374151',
    fontWeight: '500',
  },
  orderInfoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  orderInfo: {
    fontSize: 13,
    color: '#434fa8',
    fontWeight: '600',
    marginLeft: 6,
  },
  chevronContainer: {
    padding: 8,
  },
  unreadBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#dc3545',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
    borderWidth: 2,
    borderColor: '#fff',
  },
  unreadCount: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  // Chat Modal Styles
  chatContainer: {
    flex: 1,
    backgroundColor: '#fff',
  },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    backgroundColor: '#fff',
    paddingTop: Platform.OS === 'ios' ? 60 : 16,
  },
  backButton: {
    padding: 8,
  },
  chatTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    color: '#333',
  },
  messagesList: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  messagesContent: {
    padding: 16,
  },
  messageContainer: {
    marginBottom: 12,
  },
  myMessageContainer: {
    alignItems: 'flex-end',
  },
  theirMessageContainer: {
    alignItems: 'flex-start',
  },
  messageBubble: {
    maxWidth: '80%',
    padding: 12,
    borderRadius: 18,
  },
  myMessageBubble: {
    backgroundColor: '#007AFF',
    borderBottomRightRadius: 4,
  },
  theirMessageBubble: {
    backgroundColor: '#e9ecef',
    borderBottomLeftRadius: 4,
  },
  messageText: {
    fontSize: 16,
    marginBottom: 4,
  },
  myMessageText: {
    color: '#fff',
  },
  theirMessageText: {
    color: '#333',
  },
  messageTime: {
    fontSize: 11,
  },
  myMessageTime: {
    color: 'rgba(255,255,255,0.7)',
    textAlign: 'right',
  },
  theirMessageTime: {
    color: '#666',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#eee',
    backgroundColor: '#fff',
  },
  messageInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginRight: 8,
    maxHeight: 100,
    fontSize: 16,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    opacity: 0.5,
  },
  systemMessageContainer: {
    alignItems: 'center',
    marginBottom: 12,
  },
  systemMessageBubble: {
    backgroundColor: '#e9ecef',
    padding: 12,
    borderRadius: 18,
    maxWidth: '80%',
  },
  systemMessageText: {
    fontSize: 16,
    marginBottom: 4,
  },
  systemMessageTime: {
    fontSize: 11,
    color: '#666',
  },
  senderName: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#333',
  },
  negotiationBubble: {
    borderWidth: 2,
    borderColor: '#FFA500',
  },
  pickupTimeContainer: {
    flex: 1,
    backgroundColor: '#fff',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    backgroundColor: '#fff',
    paddingTop: Platform.OS === 'ios' ? 60 : 16,
  },
  modalTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    color: '#333',
  },
  headerSpacer: {
    flex: 1,
  },
  modalContent: {
    flex: 1,
    padding: 16,
  },
  responseMessage: {
    fontSize: 16,
    color: '#333',
    padding: 16,
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    marginBottom: 16,
    lineHeight: 22,
  },
  ordersSection: {
    marginBottom: 20,
  },
  ordersSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 12,
    color: '#333',
  },
  selectAllButton: {
    padding: 8,
  },
  selectAllText: {
    fontSize: 14,
    color: '#007AFF',
    fontWeight: 'bold',
  },
  noOrdersContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  noOrdersText: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
  },
  ordersList: {
    marginBottom: 16,
    maxHeight: 300,
  },
  orderSelectionCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 3.84,
    elevation: 5,
  },
  orderCheckbox: {
    marginRight: 12,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#ccc',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxSelected: {
    backgroundColor: '#007AFF',
  },
  orderDetails: {
    flex: 1,
  },
  orderPrice: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
  },
  orderRoute: {
    fontSize: 12,
    color: '#666',
  },
  orderPackage: {
    fontSize: 12,
    color: '#666',
  },
  orderDeadline: {
    fontSize: 12,
    color: '#666',
  },
  existingPickupTime: {
    fontSize: 12,
    color: '#007AFF',
  },
  timeInputSection: {
    marginBottom: 20,
  },
  timeInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 20,
    padding: 12,
    fontSize: 16,
  },
  timeHelperText: {
    fontSize: 12,
    color: '#666',
  },
  scheduleButton: {
    backgroundColor: '#28a745',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 5,
  },
  scheduleButtonDisabled: {
    backgroundColor: '#ccc',
    shadowOpacity: 0,
    elevation: 0,
  },
  scheduleButtonText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  dateTimeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 12,
  },
  dateTimeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    borderWidth: 1,
    borderColor: '#007AFF',
    borderRadius: 8,
    backgroundColor: '#f8f9ff',
    gap: 8,
  },
  dateTimeButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#007AFF',
  },
  negotiationBubble: {
    borderWidth: 2,
    borderColor: '#FFA500',
  },
  myNegotiationBubble: {
    backgroundColor: '#E6F3FF',
    borderColor: '#007AFF',
  },
  theirNegotiationBubble: {
    backgroundColor: '#FFF9E6',
    borderColor: '#FFA500',
  },
  negotiationActions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  acceptNegotiationButton: {
    backgroundColor: '#28a745',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 12,
    flex: 1,
    marginHorizontal: 2,
    alignItems: 'center',
  },
  acceptNegotiationButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  rejectNegotiationButton: {
    backgroundColor: '#dc3545',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 12,
    flex: 1,
    marginHorizontal: 2,
    alignItems: 'center',
  },
  rejectNegotiationButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  negotiationStatus: {
    marginTop: 8,
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#f8f9fa',
    alignItems: 'center',
  },
  negotiationStatusText: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  negotiationResponseContainer: {
    flex: 1,
    backgroundColor: '#fff',
  },
  originalNegotiationSection: {
    marginBottom: 20,
  },
  responseTypeSection: {
    marginBottom: 20,
  },
  responseTypeButton: {
    backgroundColor: '#f8f9fa',
    padding: 16,
    borderRadius: 12,
    flex: 1,
    marginBottom: 8,
  },
  responseTypeButtonSelected: {
    backgroundColor: '#007AFF',
  },
  responseTypeButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },
  responseTypeButtonTextSelected: {
    color: '#fff',
  },
  counterOfferSection: {
    marginBottom: 20,
  },
  addressInputSection: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
  },
  negotiationInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 20,
    padding: 12,
    fontSize: 16,
  },
  suggestionsList: {
    maxHeight: 200,
  },
  suggestionItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  suggestionText: {
    fontSize: 16,
    color: '#333',
  },
  priceInputSection: {
    marginBottom: 16,
  },
  submitNegotiationResponseButton: {
    backgroundColor: '#28a745',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  submitNegotiationResponseButtonText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  bottomPadding: {
    height: 20,
  },
  emptyIconContainer: {
    marginBottom: 10,
  },
  messagesLoadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  messagesLoadingText: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
  },
  messagesEmptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  messagesEmptyText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    textAlign: 'center',
    marginBottom: 8,
  },
  messagesEmptySubtext: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
  },

}); 