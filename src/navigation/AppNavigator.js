import React from "react"
import { NavigationContainer } from "@react-navigation/native"
import { createNativeStackNavigator } from "@react-navigation/native-stack"
import AddCandidateScreen from "../screens/AddCandidateScreen"  
import LoginScreen from "../screens/LoginScreen"
import DashboardScreen from "../screens/DashboardScreen"
import UploadedListScreen from "../screens/UploadedListScreen"  
import ProfileScreen from "../screens/ProfileScreen"
import ChangePasswordScreen from "../screens/ChangePasswordScreen"
import ForgotPasswordScreen from "../screens/ForgotPasswordScreen"
import MobilisationScreen from "../screens/MobilisationScreen"
import MarketingScreen from "../screens/MarketingScreen"
import ExecutiveTimelineScreen from "../screens/ExecutiveTimelineScreen"
const Stack = createNativeStackNavigator()

const AppNavigator = () => {
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName="Login"
        screenOptions={{
          headerShown: false,
        }}
      >
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Dashboard" component={DashboardScreen} />
        <Stack.Screen name="AddCandidate" component={AddCandidateScreen} />
        <Stack.Screen name="UploadedList" component={UploadedListScreen} />
        <Stack.Screen name="Profile" component={ProfileScreen} />
        <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
        <Stack.Screen name="Mobilisation" component={MobilisationScreen} />
        <Stack.Screen name="MarketingScreen" component={MarketingScreen} />
        <Stack.Screen name="Executivetimeline" component={ExecutiveTimelineScreen}/>
      </Stack.Navigator>
    </NavigationContainer>
  )
}

export default AppNavigator
