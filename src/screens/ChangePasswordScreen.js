import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  Alert,
  Platform,
  ActivityIndicator, // Import ActivityIndicator for loading state
} from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage'; // Import AsyncStorage

const ChangePasswordScreen = ({ navigation }) => {
  // State for input values
  const [passwords, setPasswords] = useState({
    current: '',
    new: '',
    confirm: '',
  });

  // State for visibility toggles (true = hidden)
  const [secureText, setSecureText] = useState({
    current: true,
    new: true,
    confirm: true,
  });

  // State for loading status
  const [isLoading, setIsLoading] = useState(false);

  // Handle Input Changes
  const handleOnChange = (key, value) => {
    setPasswords({ ...passwords, [key]: value });
  };

  // Handle Visibility Toggles
  const toggleVisibility = (key) => {
    setSecureText({ ...secureText, [key]: !secureText[key] });
  };

  // Handle Update Action with API Integration
  const handleUpdate = async () => {
    const { current, new: newPass, confirm } = passwords;

    // 1. Basic Validation
    if (!current || !newPass || !confirm) {
      Alert.alert("Error", "Please fill in all fields.");
      return;
    }

    if (newPass !== confirm) {
      Alert.alert("Error", "New passwords do not match.");
      return;
    }

    if (newPass.length < 6) { // Optional: Basic length check
       Alert.alert("Error", "New password must be at least 6 characters.");
       return;
    }

    setIsLoading(true);

    try {
      // 2. Retrieve Token
      const token = await AsyncStorage.getItem('userToken');
      
      if (!token) {
        Alert.alert("Session Expired", "Please login again.");
        navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
        return;
      }

      // 3. Make API Call
      // NOTE: If testing on Android Emulator, use 'http://10.0.2.2:5000/...' instead of '127.0.0.1'
      const response = await fetch('http://10.0.2.2:5000/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`, // Passing Bearer Token
        },
        body: JSON.stringify({
          currentPassword: current, // Ensure these keys match your Backend DTO
          newPassword: newPass,
        }),
      });

      const data = await response.json();

      if (response.ok) {
        // Success
        Alert.alert("Success", "Password updated successfully!", [
          { text: "OK", onPress: () => navigation.goBack() }
        ]);
      } else {
        // Server Error (e.g., Wrong current password)
        Alert.alert("Failed", data.message || "Could not update password.");
      }

    } catch (error) {
      console.error("API Error:", error);
      Alert.alert("Error", "Something went wrong. Please try again later.");
    } finally {
      setIsLoading(false);
    }
  };

  // Helper to render input fields
  const renderInput = (label, valueKey, secureKey, placeholder) => (
    <View style={styles.inputGroup}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputContainer}>
        <TextInput
          style={styles.input}
          value={passwords[valueKey]}
          onChangeText={(text) => handleOnChange(valueKey, text)}
          placeholder={placeholder}
          placeholderTextColor="#9CA3AF"
          secureTextEntry={secureText[secureKey]}
          editable={!isLoading} // Disable input while loading
        />
        <TouchableOpacity 
          onPress={() => toggleVisibility(secureKey)} 
          style={styles.eyeIcon}
        >
          <Icon 
            name={secureText[secureKey] ? "eye-outline" : "eye-off-outline"} 
            size={22} 
            color="#4F75FF" 
          />
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />
      
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Icon name="arrow-back" size={24} color="#1F2937" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}></Text> 
      </View>

      <View style={styles.content}>
        <Text style={styles.pageTitle}>Change Password</Text>

        {/* Inputs */}
        {renderInput("Current Password", "current", "current", "")}
        {renderInput("New Password", "new", "new", "")}
        {renderInput("Confirm New Password", "confirm", "confirm", "")}

        {/* Update Button */}
        <TouchableOpacity 
          style={[styles.updateButton, isLoading && styles.disabledButton]} 
          onPress={handleUpdate}
          disabled={isLoading}
        >
          {isLoading ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.updateButtonText}>Update Password</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  content: {
    flex: 1,
    paddingHorizontal: 25,
    paddingTop: 10,
  },
  pageTitle: {
    fontSize: 26,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 30,
    textAlign: 'center',
  },
  inputGroup: {
    marginBottom: 20,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 8,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#4F75FF', 
    borderRadius: 10,
    paddingHorizontal: 15,
    height: 55,
    backgroundColor: '#fff',
  },
  input: {
    flex: 1,
    fontSize: 16,
    color: '#000',
    height: '100%',
  },
  eyeIcon: {
    padding: 5,
  },
  updateButton: {
    backgroundColor: '#4F75FF',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 20,
    shadowColor: "#4F75FF",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 5,
    flexDirection: 'row',     // Ensures text/loader alignment
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.7,
  },
  updateButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
});

export default ChangePasswordScreen;