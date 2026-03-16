import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  StatusBar,
  Alert,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const ChangePasswordScreen = ({ navigation, route }) => {
  const { token: routeToken, userId: routeUserId } = route.params || { token: null, userId: 8 };

  const [passwords, setPasswords] = useState({ current: '', new: '', confirm: '' });
  const [secureText, setSecureText] = useState({ current: true, new: true, confirm: true });
  const [isLoading, setIsLoading] = useState(false);

  const handleOnChange = (key, value) => setPasswords({ ...passwords, [key]: value });
  const toggleVisibility = (key) => setSecureText({ ...secureText, [key]: !secureText[key] });

  const validate = () => {
    const { current, new: newPass, confirm } = passwords;

    if (!current.trim()) {
      Alert.alert("Missing Field", "Please enter your current password.");
      return false;
    }

    if (!newPass.trim()) {
      Alert.alert("Missing Field", "Please enter a new password.");
      return false;
    }

    if (!confirm.trim()) {
      Alert.alert("Missing Field", "Please confirm your new password.");
      return false;
    }

    if (newPass === current) {
      Alert.alert("Invalid Password", "New password cannot be the same as your current password.");
      return false;
    }

    if (newPass.length < 8) {
      Alert.alert("Weak Password", "New password must be at least 8 characters long.");
      return false;
    }

    if (newPass.length > 32) {
      Alert.alert("Invalid Password", "New password cannot exceed 32 characters.");
      return false;
    }

    if (!/[A-Z]/.test(newPass)) {
      Alert.alert("Weak Password", "New password must contain at least one uppercase letter (A–Z).");
      return false;
    }

    if (!/[a-z]/.test(newPass)) {
      Alert.alert("Weak Password", "New password must contain at least one lowercase letter (a–z).");
      return false;
    }

    if (!/[0-9]/.test(newPass)) {
      Alert.alert("Weak Password", "New password must contain at least one number (0–9).");
      return false;
    }

    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(newPass)) {
      Alert.alert("Weak Password", "New password must contain at least one special character (e.g. @, #, $, !).");
      return false;
    }

    if (/\s/.test(newPass)) {
      Alert.alert("Invalid Password", "New password cannot contain spaces.");
      return false;
    }

    if (newPass !== confirm) {
      Alert.alert("Password Mismatch", "New password and confirm password do not match.");
      return false;
    }

    return true;
  };

  const handleUpdate = async () => {
    if (!validate()) return;

    setIsLoading(true);
    try {
      let token = routeToken;
      if (!token) token = await AsyncStorage.getItem('userToken');

      const response = await fetch('https://angwfm.vishvin.com/wfms-service/userCreation/changePassword', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'X-Api-Version': '1.0',
          'X-Schema-Id': '1',
          'X-Schema-Name': 'schema',
        },
        body: JSON.stringify({
          userId: routeUserId || 8,
          currentPassword: passwords.current,
          newPassword: passwords.new,
        }),
      });

      const data = await response.json();

      if (response.status === 401) {
        Alert.alert("Session Expired", "Your session has expired. Please login again.");
        return;
      }

      if (response.status === 403) {
        Alert.alert("Access Denied", "You do not have permission to perform this action.");
        return;
      }

      if (response.status === 429) {
        Alert.alert("Too Many Attempts", "Too many requests. Please wait a moment and try again.");
        return;
      }

      if (!response.ok) {
        Alert.alert("Server Error", data.message || `Unexpected error (${response.status}). Please try again.`);
        return;
      }

      if (data.status === true) {
        setPasswords({ current: '', new: '', confirm: '' });
        Alert.alert("Success", data.message || "Password updated successfully!", [
          { text: "OK", onPress: () => navigation.goBack() },
        ]);
      } else {
        // Server returned ok but status false — e.g. wrong current password
        Alert.alert("Failed", data.message || "Could not update password. Please check your current password.");
      }

    } catch (error) {
      if (error.message?.includes('Network request failed') || error.message?.includes('fetch')) {
        Alert.alert("No Connection", "Unable to reach the server. Please check your internet connection and try again.");
      } else {
        Alert.alert("Error", "Something went wrong. Please try again.");
      }
    } finally {
      setIsLoading(false);
    }
  };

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
          editable={!isLoading}
          autoCapitalize="none"
        />
        <TouchableOpacity onPress={() => toggleVisibility(secureKey)} style={styles.eyeIcon}>
          <Icon name={secureText[secureKey] ? "eye-outline" : "eye-off-outline"} size={22} color="#4F75FF" />
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
     <StatusBar barStyle="dark-content" backgroundColor="#fff" translucent={false} />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Icon name="arrow-back" size={24} color="#1F2937" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Security Settings</Text>
      </View>

      <View style={styles.content}>
        <Text style={styles.pageTitle}>Change Password</Text>

        {renderInput("Current Password", "current", "current", "••••••••")}
        {renderInput("New Password", "new", "new", "••••••••")}
        {renderInput("Confirm New Password", "confirm", "confirm", "••••••••")}

        <View style={styles.rulesBox}>
          <Text style={styles.rulesTitle}>Password Requirements</Text>
          <Text style={styles.ruleItem}>• Minimum 8 characters, maximum 32</Text>
          <Text style={styles.ruleItem}>• At least one uppercase letter (A–Z)</Text>
          <Text style={styles.ruleItem}>• At least one lowercase letter (a–z)</Text>
          <Text style={styles.ruleItem}>• At least one number (0–9)</Text>
          <Text style={styles.ruleItem}>• At least one special character (@, #, $, !…)</Text>
          <Text style={styles.ruleItem}>• No spaces allowed</Text>
        </View>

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
  container: { flex: 1, backgroundColor: '#fff',  },
  header: { paddingHorizontal: 20, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  backButton: { padding: 5 },
  headerTitle: { fontSize: 18, fontWeight: '600', color: '#1F2937', marginLeft: 15 },
  content: { flex: 1, paddingHorizontal: 25, paddingTop: 20 },
  pageTitle: { fontSize: 28, fontWeight: '700', color: '#1F2937', marginBottom: 30, textAlign: 'center' },
  inputGroup: { marginBottom: 20 },
  label: { fontSize: 15, fontWeight: '600', color: '#374151', marginBottom: 8, marginLeft: 4 },
  inputContainer: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: '#E5E7EB', borderRadius: 12, paddingHorizontal: 15, height: 55, backgroundColor: '#F9FAFB' },
  input: { flex: 1, fontSize: 16, color: '#1F2937' },
  eyeIcon: { padding: 8 },
  rulesBox: { backgroundColor: '#F0F4FF', borderRadius: 10, padding: 14, marginBottom: 20, borderLeftWidth: 4, borderLeftColor: '#4F75FF' },
  rulesTitle: { fontSize: 13, fontWeight: '700', color: '#374151', marginBottom: 8 },
  ruleItem: { fontSize: 12, color: '#6B7280', marginBottom: 4, lineHeight: 18 },
  updateButton: { backgroundColor: '#4F75FF', paddingVertical: 16, borderRadius: 12, alignItems: 'center', marginTop: 4, elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4 },
  disabledButton: { opacity: 0.6 },
  updateButtonText: { color: '#fff', fontSize: 18, fontWeight: '600' },
});

export default ChangePasswordScreen;
