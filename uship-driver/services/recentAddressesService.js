import AsyncStorage from '@react-native-async-storage/async-storage';

const RECENT_ADDRESSES_KEY = 'recent_addresses';
const MAX_RECENT_ADDRESSES = 5;

export const RecentAddressesService = {
  // Get recent addresses from storage
  async getRecentAddresses() {
    try {
      const recentAddressesJson = await AsyncStorage.getItem(RECENT_ADDRESSES_KEY);
      if (recentAddressesJson) {
        return JSON.parse(recentAddressesJson);
      }
      return [];
    } catch (error) {
      console.error('Error getting recent addresses:', error);
      return [];
    }
  },

  // Add a new address to recent searches
  async addRecentAddress(addressData) {
    try {
      const recentAddresses = await this.getRecentAddresses();
      
      // Remove if already exists (to avoid duplicates)
      const filteredAddresses = recentAddresses.filter(
        addr => addr.formatted_address !== addressData.formatted_address
      );
      
      // Add new address to the beginning
      const newRecentAddresses = [
        {
          formatted_address: addressData.formatted_address,
          display_name: addressData.display_name,
          lat: addressData.lat,
          lon: addressData.lon,
          timestamp: Date.now(),
        },
        ...filteredAddresses
      ];
      
      // Keep only the last MAX_RECENT_ADDRESSES
      const trimmedAddresses = newRecentAddresses.slice(0, MAX_RECENT_ADDRESSES);
      
      await AsyncStorage.setItem(RECENT_ADDRESSES_KEY, JSON.stringify(trimmedAddresses));
      
      return trimmedAddresses;
    } catch (error) {
      console.error('Error adding recent address:', error);
      return [];
    }
  },

  // Clear all recent addresses
  async clearRecentAddresses() {
    try {
      await AsyncStorage.removeItem(RECENT_ADDRESSES_KEY);
      return true;
    } catch (error) {
      console.error('Error clearing recent addresses:', error);
      return false;
    }
  },

  // Remove a specific address from recent searches
  async removeRecentAddress(addressToRemove) {
    try {
      const recentAddresses = await this.getRecentAddresses();
      const filteredAddresses = recentAddresses.filter(
        addr => addr.formatted_address !== addressToRemove
      );
      
      await AsyncStorage.setItem(RECENT_ADDRESSES_KEY, JSON.stringify(filteredAddresses));
      return filteredAddresses;
    } catch (error) {
      console.error('Error removing recent address:', error);
      return [];
    }
  }
};
