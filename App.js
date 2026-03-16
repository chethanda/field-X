import React from "react"
import { StatusBar } from "react-native"
import { SafeAreaProvider } from "react-native-safe-area-context"
import AppNavigator from "./src/navigation/AppNavigator"

const App = () => {
  return (
    <SafeAreaProvider>
      <StatusBar
        barStyle="dark-content"
        backgroundColor="#F5F8FC"
        translucent={false}
      />
      <AppNavigator />
    </SafeAreaProvider>
  )
}

export default App