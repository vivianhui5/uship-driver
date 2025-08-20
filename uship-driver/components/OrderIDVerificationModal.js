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
  orderNumber,
  verificationCode
}) => {
  const [inputCode, setInputCode] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const maxAttempts = 3;

  // Get last 4 digits of verification code for verification
  const lastFourDigits = verificationCode ? verificationCode.slice(-4) : '';
  const fullVerificationCode = verificationCode || '';

  const handleVerification = async () => {
    if (!inputCode.trim()) {
      Alert.alert('Error', 'Please enter the last 4 digits of the verification code.');
      return;
    }

    setIsVerifying(true);
    
    // Simulate a small delay for better UX
    await new Promise(resolve => setTimeout(resolve, 500));

    if (inputCode.trim() === lastFourDigits) {
      // Success - reset state and call success callback
      setInputCode('');
      setAttempts(0);
      setIsVerifying(false);
      onVerificationSuccess();
    } else {
      // Failed verification
      const newAttempts = attempts + 1;
      setAttempts(newAttempts);
      setInputCode('');
      setIsVerifying(false);

      if (newAttempts >= maxAttempts) {
        Alert.alert(
          'Verification Failed',
          'You have exceeded the maximum attempts. Please ensure you have the correct package and verification code. If you continue to have issues, please call BoxRides support.',
          [
            { text: 'OK', onPress: onClose }
          ]
        );
        // Reset attempts when closing
        setAttempts(0);
      } else {
        Alert.alert(
          'Incorrect Verification Code',
          `The verification code you entered does not match. Please verify you have the correct package.\n\nRemaining attempts: ${maxAttempts - newAttempts}\n\nIf you continue to have issues, please call BoxRides support.`,
          [{ text: 'OK' }]
        );
      }
    }
  };

  const handleClose = () => {
    setInputCode('');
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
              <Text style={styles.instructionsTitle}>Verification Code Required</Text>
            </View>
            <Text style={styles.instructionsText}>
              Find the verification code on the package and enter the last 4 digits below.
            </Text>
          </View>

          {/* Order Info */}
          <View style={styles.orderInfoContainer}>
            <View style={styles.orderInfoRow}>
              <Text style={styles.orderInfoLabel}>Order ID:</Text>
              <Text style={styles.orderInfoValue}>{orderId || 'N/A'}</Text>
            </View>
            <View style={styles.orderInfoRow}>
              <Text style={styles.orderInfoLabel}>Full Verification Code (Testing):</Text>
              <Text style={styles.orderInfoValue}>{fullVerificationCode || 'N/A'}</Text>
            </View>
            <View style={styles.orderInfoRow}>
              <Text style={styles.orderInfoLabel}>Enter last 4 digits:</Text>
              <Text style={styles.orderInfoValue}>{lastFourDigits || 'N/A'}</Text>
            </View>
          </View>

                      {/* Input Field */}
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Enter Last 4 Digits</Text>
            <TextInput
              style={styles.textInput}
              value={inputCode}
              onChangeText={setInputCode}
              placeholder="0000"
              placeholderTextColor="#999"
              maxLength={4}
              autoFocus={true}
              keyboardType="numeric"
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
                (!inputCode.trim() || isVerifying) && styles.verifyButtonDisabled
              ]} 
              onPress={handleVerification}
              disabled={!inputCode.trim() || isVerifying}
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
