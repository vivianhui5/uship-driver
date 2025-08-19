import React, { useState } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  Modal, 
  TextInput, 
  TouchableOpacity, 
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const OrderIDVerificationModal = ({ 
  visible, 
  onClose, 
  onVerificationSuccess, 
  orderId,
  orderNumber 
}) => {
  const [inputOrderId, setInputOrderId] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const maxAttempts = 3;

  // Get last 3 digits of order ID for verification
  const lastThreeDigits = orderId ? orderId.slice(-3) : '';
  const firstThreeDigits = orderId ? orderId.slice(0, 3) : '';

  const handleVerification = async () => {
    if (!inputOrderId.trim()) {
      Alert.alert('Error', 'Please enter the order ID from the package.');
      return;
    }

    setIsVerifying(true);
    
    // Simulate a small delay for better UX
    await new Promise(resolve => setTimeout(resolve, 500));

    if (inputOrderId.trim().toLowerCase() === lastThreeDigits.toLowerCase()) {
      // Success - reset state and call success callback
      setInputOrderId('');
      setAttempts(0);
      setIsVerifying(false);
      onVerificationSuccess();
    } else {
      // Failed verification
      const newAttempts = attempts + 1;
      setAttempts(newAttempts);
      setInputOrderId('');
      setIsVerifying(false);

      if (newAttempts >= maxAttempts) {
        Alert.alert(
          'Verification Failed',
          'You have exceeded the maximum attempts. Please ensure you have the correct package and order ID. If you continue to have issues, please call BoxRides support.',
          [
            { text: 'OK', onPress: onClose }
          ]
        );
        // Reset attempts when closing
        setAttempts(0);
      } else {
        Alert.alert(
          'Incorrect Order ID',
          `The order ID you entered does not match. Please verify you have the correct package.\n\nRemaining attempts: ${maxAttempts - newAttempts}\n\nIf you continue to have issues, please call BoxRides support.`,
          [{ text: 'OK' }]
        );
      }
    }
  };

  const handleClose = () => {
    setInputOrderId('');
    setAttempts(0);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView 
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <View style={styles.modalContainer}>
          <ScrollView 
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* Header */}
            <View style={styles.header}>
              <Text style={styles.title}>Verify Package Pickup</Text>
              <TouchableOpacity onPress={handleClose} style={styles.closeButton}>
                <Ionicons name="close" size={24} color="#666" />
              </TouchableOpacity>
            </View>

          {/* Instructions */}
          <View style={styles.instructionsContainer}>
            <View style={styles.instructionsHeader}>
              <Ionicons name="information-circle" size={24} color="#434fa8" />
              <Text style={styles.instructionsTitle}>Package Verification Required</Text>
            </View>
            <Text style={styles.instructionsText}>
              Look for the package starting with these 3 characters: {firstThreeDigits}. Then enter the verification code: {lastThreeDigits}.
            </Text>
          </View>

          {/* Order Info */}
          <View style={styles.orderInfoContainer}>
            <View style={styles.orderInfoRow}>
              <Text style={styles.orderInfoLabel}>Order ID:</Text>
              <Text style={styles.orderInfoValue}>{orderId || 'N/A'}</Text>
            </View>
            <View style={styles.orderInfoRow}>
              <Text style={styles.orderInfoLabel}>First 3 characters:</Text>
              <Text style={styles.orderInfoValue}>{firstThreeDigits || 'N/A'}</Text>
            </View>
            <View style={styles.orderInfoRow}>
              <Text style={styles.orderInfoLabel}>Verification code:</Text>
              <Text style={styles.orderInfoValue}>{lastThreeDigits || 'N/A'}</Text>
            </View>
          </View>

                      {/* Input Field */}
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Enter Verification Code</Text>
            <TextInput
              style={styles.textInput}
              value={inputOrderId}
              onChangeText={setInputOrderId}
              placeholder="Enter verification code"
              placeholderTextColor="#999"
              maxLength={6}
              autoFocus={true}
              autoCapitalize="characters"
            />
          </View>

          {/* Attempts Info */}
          {attempts > 0 && (
            <View style={styles.attemptsContainer}>
              <Text style={styles.attemptsText}>
                Attempts: {attempts}/{maxAttempts}
              </Text>
            </View>
          )}

          {/* Action Buttons */}
          <View style={styles.buttonContainer}>
            <TouchableOpacity 
              style={styles.cancelButton} 
              onPress={handleClose}
              disabled={isVerifying}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={[
                styles.verifyButton, 
                (!inputOrderId.trim() || isVerifying) && styles.verifyButtonDisabled
              ]} 
              onPress={handleVerification}
              disabled={!inputOrderId.trim() || isVerifying}
            >
              {isVerifying ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.verifyButtonText}>Verify</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Support Info */}
          <View style={styles.supportContainer}>
            <Ionicons name="help-circle" size={16} color="#666" />
            <Text style={styles.supportText}>
              Having trouble? Call BoxRides support for assistance.
            </Text>
          </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    margin: 20,
    width: '90%',
    maxWidth: 400,
    maxHeight: '80%',
  },
  scrollContent: {
    flexGrow: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
  },
  closeButton: {
    padding: 4,
  },
  instructionsContainer: {
    backgroundColor: '#f8f9ff',
    padding: 20,
    borderRadius: 12,
    marginBottom: 20,
  },
  instructionsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  instructionsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#434fa8',
    marginLeft: 12,
  },
  instructionsText: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
    textAlign: 'left',
  },
  orderInfoContainer: {
    backgroundColor: '#f5f5f5',
    padding: 18,
    borderRadius: 12,
    marginBottom: 24,
  },
  orderInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  orderInfoLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: '#666',
    marginRight: 8,
  },
  orderInfoValue: {
    fontSize: 17,
    fontWeight: '600',
    color: '#333',
  },

  verificationNote: {
    fontSize: 13,
    color: '#666',
    marginTop: 8,
    marginBottom: 16,
    textAlign: 'left',
    lineHeight: 18,
  },
  inputContainer: {
    marginBottom: 24,
  },
  inputLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
    textAlign: 'center',
  },
  textInput: {
    borderWidth: 2,
    borderColor: '#e0e0e0',
    borderRadius: 12,
    padding: 20,
    fontSize: 20,
    textAlign: 'center',
    letterSpacing: 3,
    backgroundColor: '#f9f9f9',
    fontWeight: '600',
  },
  attemptsContainer: {
    alignItems: 'center',
    marginBottom: 20,
  },
  attemptsText: {
    fontSize: 14,
    color: '#ff6b6b',
    fontWeight: '500',
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 24,
  },
  cancelButton: {
    flex: 1,
    padding: 18,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#e0e0e0',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#666',
  },
  verifyButton: {
    flex: 1,
    padding: 18,
    borderRadius: 12,
    backgroundColor: '#434fa8',
    alignItems: 'center',
  },
  verifyButtonDisabled: {
    backgroundColor: '#ccc',
  },
  verifyButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  supportContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  supportText: {
    fontSize: 12,
    color: '#666',
    marginLeft: 8,
    textAlign: 'center',
  },
});

export default OrderIDVerificationModal;
