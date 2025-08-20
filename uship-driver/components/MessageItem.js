import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, Modal } from 'react-native';
import { formatTime } from '../utils/dateUtils';
import { Ionicons } from '@expo/vector-icons';

const MessageItem = ({ 
  message, 
  isMyMessage, 
  currentUser, 
  onAcceptNegotiation, 
  onRejectNegotiation
}) => {
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  
  const isSystemMessage = message.senderId === 'system';
  const isNegotiationMessage = message.messageType === 'negotiation';
  const isNegotiationResponse = message.messageType === 'negotiation_response';
  const isDeliveryCompletionMessage = message.messageType === 'delivery_completion';
  
  // System messages appear in the center
  if (isSystemMessage) {
    return (
      <View style={styles.systemMessageContainer}>
        <View style={styles.systemMessageBubble}>
          <Text style={styles.systemMessageText}>
            {message.message}
          </Text>
          <Text style={styles.systemMessageTime}>
            {formatTime(message.createdAt)}
          </Text>
        </View>
      </View>
    );
  }

  // Negotiation messages need special handling
  if (isNegotiationMessage || isNegotiationResponse) {
    // Only show response buttons for ORIGINAL negotiations (not responses) that are pending and not sent by current user
    const canRespond = !isMyMessage && 
                      message.messageType === 'negotiation' && // Only original negotiations, not responses
                      message.negotiationData && 
                      message.negotiationData.status === 'pending';
    
    return (
      <View style={[
        styles.messageContainer,
        isMyMessage ? styles.myMessageContainer : styles.theirMessageContainer
      ]}>
        <View style={[
          styles.messageBubble,
          styles.negotiationBubble,
          isMyMessage ? styles.myNegotiationBubble : styles.theirNegotiationBubble
        ]}>
          {!isMyMessage && (
            <Text style={styles.senderName}>{message.senderName}</Text>
          )}
          <Text style={[
            styles.messageText,
            isMyMessage ? styles.myMessageText : styles.theirMessageText
          ]}>
            {message.message}
          </Text>
          
          {/* Show response buttons ONLY for pending original negotiations received by current user */}
          {canRespond && (
            <View style={styles.negotiationActions}>
              <TouchableOpacity
                style={styles.acceptNegotiationButton}
                onPress={() => onAcceptNegotiation(message)}
              >
                <Text style={styles.acceptNegotiationButtonText}>✅ Accept</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={styles.rejectNegotiationButton}
                onPress={() => onRejectNegotiation(message)}
              >
                <Text style={styles.rejectNegotiationButtonText}>❌ Reject</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Show status for completed negotiations */}
          {message.negotiationData && message.negotiationData.status !== 'pending' && (
            <View style={styles.negotiationStatus}>
              <Text style={[
                styles.negotiationStatusText,
                {
                  color: message.negotiationData.status === 'accept' ? '#28a745' :
                        message.negotiationData.status === 'reject' ? '#dc3545' : '#434fa8'
                }
              ]}>
                {message.negotiationData.status === 'accept' ? '✅ Accepted' :
                 message.negotiationData.status === 'reject' ? '❌ Rejected' : '💼 Countered'}
              </Text>
            </View>
          )}
          
          <Text style={[
            styles.messageTime,
            isMyMessage ? styles.myMessageTime : styles.myMessageTime
          ]}>
            {formatTime(message.createdAt)}
          </Text>
        </View>
      </View>
    );
  }

  // Delivery completion messages with photos
  if (isDeliveryCompletionMessage) {
    const hasPhoto = message.photoDownloadURL;
    
    return (
      <View style={[
        styles.messageContainer,
        isMyMessage ? styles.myMessageContainer : styles.theirMessageContainer
      ]}>
        <View style={[
          styles.messageBubble,
          styles.deliveryBubble,
          isMyMessage ? styles.myDeliveryBubble : styles.theirDeliveryBubble
        ]}>
          {!isMyMessage && (
            <Text style={styles.senderName}>{message.senderName}</Text>
          )}
          
          <Text style={[
            styles.messageText,
            styles.deliveryMessageText
          ]}>
            {message.message}
          </Text>

          {hasPhoto && (
            <TouchableOpacity 
              style={styles.deliveryPhotoContainer}
              onPress={() => setShowPhotoModal(true)}
            >
              <Image
                source={{ uri: message.photoDownloadURL }}
                style={styles.deliveryPhoto}
                resizeMode="cover"
              />
              <View style={styles.photoOverlay}>
                <Ionicons name="expand-outline" size={20} color="white" />
                <Text style={styles.photoOverlayText}>Tap to view</Text>
              </View>
            </TouchableOpacity>
          )}

          <Text style={[
            styles.messageTime,
            isMyMessage ? styles.myMessageTime : styles.theirMessageTime
          ]}>
            {formatTime(message.createdAt)}
          </Text>
        </View>
      </View>
    );
  }

  // Regular messages
  return (
    <View style={[
      styles.messageContainer,
      isMyMessage ? styles.myMessageContainer : styles.theirMessageContainer
    ]}>
      <View style={[
        styles.messageBubble,
        isMyMessage ? styles.myMessageBubble : styles.theirMessageBubble
      ]}>
        {!isMyMessage && (
          <Text style={styles.senderName}>{message.senderName}</Text>
        )}
        
        <Text style={[
          styles.messageText,
          isMyMessage ? styles.myMessageText : styles.theirMessageText
        ]}>
          {message.message}
        </Text>
        
        <Text style={[
          styles.messageTime,
          isMyMessage ? styles.myMessageTime : styles.theirMessageTime
        ]}>
          {formatTime(message.createdAt)}
        </Text>
      </View>
    </View>
  );
  
  // Regular messages
  return (
    <>
      <View style={[
        styles.messageContainer,
        isMyMessage ? styles.myMessageContainer : styles.theirMessageContainer
      ]}>
        <View style={[
          styles.messageBubble,
          isMyMessage ? styles.myMessageBubble : styles.theirMessageBubble
        ]}>
          {!isMyMessage && (
            <Text style={styles.senderName}>{message.senderName}</Text>
          )}
          <Text style={[
            styles.messageText,
            isMyMessage ? styles.myMessageText : styles.theirMessageText
          ]}>
            {message.message}
          </Text>
          <Text style={[
            styles.messageTime,
            isMyMessage ? styles.myMessageTime : styles.theirMessageTime
          ]}>
            {formatTime(message.createdAt)}
          </Text>
        </View>
      </View>

      {/* Photo Modal for Delivery Completion Messages */}
      {isDeliveryCompletionMessage && message.photoDownloadURL && (
        <Modal
          visible={showPhotoModal}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setShowPhotoModal(false)}
        >
          <View style={styles.photoModalOverlay}>
            <TouchableOpacity 
              style={styles.photoModalCloseButton}
              onPress={() => setShowPhotoModal(false)}
            >
              <Ionicons name="close" size={28} color="white" />
            </TouchableOpacity>
            
            <Image
              source={{ uri: message.photoDownloadURL }}
              style={styles.photoModalImage}
              resizeMode="contain"
            />
            
            <View style={styles.photoModalInfo}>
              <Text style={styles.photoModalTitle}>📦 Delivery Proof</Text>
              <Text style={styles.photoModalSubtitle}>
                Order #{message.orderId?.slice(-6) || 'N/A'}
              </Text>
              <Text style={styles.photoModalTime}>
                {formatTime(message.createdAt)}
              </Text>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
};

const styles = StyleSheet.create({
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
            backgroundColor: '#434fa8',
    borderBottomRightRadius: 4,
  },
  theirMessageBubble: {
    backgroundColor: '#f8f9fa',
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  messageText: {
    fontSize: 16,
    marginBottom: 4,
  },
  myMessageText: {
    color: '#fff',
  },
  theirMessageText: {
    color: '#1f2937',
    fontWeight: '500',
  },
  messageTime: {
    fontSize: 11,
  },
  myMessageTime: {
    color: 'rgba(255,255,255,0.7)',
    textAlign: 'right',
  },
  theirMessageTime: {
    color: '#4b5563',
    fontWeight: '500',
  },
  systemMessageContainer: {
    alignItems: 'center',
    marginBottom: 12,
  },
  systemMessageBubble: {
    backgroundColor: '#f8f9fa',
    padding: 12,
    borderRadius: 18,
    maxWidth: '80%',
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  systemMessageText: {
    fontSize: 16,
    marginBottom: 4,
    color: '#1f2937',
    fontWeight: '500',
  },
  systemMessageTime: {
    fontSize: 11,
    color: '#4b5563',
    fontWeight: '500',
  },
  senderName: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#1f2937',
  },
  negotiationBubble: {
    borderWidth: 2,
    borderColor: '#FFA500',
  },
  myNegotiationBubble: {
            backgroundColor: '#f0f4ff',
            borderColor: '#434fa8',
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
  // Delivery completion message styles
  deliveryBubble: {
    borderWidth: 2,
    borderColor: '#28a745',
  },
  myDeliveryBubble: {
    backgroundColor: '#e8f5e8',
    borderColor: '#28a745',
  },
  theirDeliveryBubble: {
    backgroundColor: '#e8f5e8',
    borderColor: '#28a745',
  },
  deliveryMessageText: {
    color: '#1f2937',
    fontWeight: '600',
  },
  deliveryPhotoContainer: {
    marginTop: 12,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  deliveryPhoto: {
    width: '100%',
    height: 200,
    borderRadius: 12,
  },
  photoOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    padding: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoOverlayText: {
    color: 'white',
    fontSize: 12,
    marginLeft: 4,
  },
  // Photo modal styles
  photoModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoModalCloseButton: {
    position: 'absolute',
    top: 50,
    right: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  photoModalImage: {
    width: '90%',
    height: '70%',
    borderRadius: 12,
  },
  photoModalInfo: {
    position: 'absolute',
    bottom: 50,
    left: 20,
    right: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  photoModalTitle: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  photoModalSubtitle: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 14,
    marginBottom: 4,
  },
  photoModalTime: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 12,
  },
});

export default MessageItem; 