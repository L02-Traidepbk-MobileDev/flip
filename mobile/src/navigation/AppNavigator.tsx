import { useCallback, useEffect, useRef, useState } from 'react';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { WelcomeStartScreen } from '../screens/auth/WelcomeStartScreen';
import { SignUpScreen } from '../screens/auth/SignUpScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { PhoneSignUpScreen } from '../screens/auth/PhoneSignUpScreen';
import { OtpVerificationScreen } from '../screens/auth/OtpVerificationScreen';
import { PhoneLoginScreen } from '../screens/auth/PhoneLoginScreen';
import { ChooseNicknameScreen } from '../screens/auth/ChooseNicknameScreen';
import { CheckInIntroScreen } from '../screens/auth/CheckInIntroScreen';
import { HowItWorksScreen } from '../screens/auth/HowItWorksScreen';
import { CheckInHomeScreen } from '../screens/check-in/CheckInHomeScreen';
import { LocationVerification } from '../screens/check-in/LocationVerification';
import { CheckInConfirmScreen } from '../screens/check-in/CheckInConfirmScreen';
import { CaptureMomentScreen } from '../screens/check-in/CaptureMomentScreen';
import { CreateMomentScreen } from '../screens/check-in/CreateMomentScreen';
import { CheckedInScreen } from '../screens/check-in/CheckedInScreen';
import DiscoveryScreen from '../screens/discovery/DiscoveryScreen';
import { NotificationsScreen } from '../screens/notifications/NotificationsScreen';
import { MatchScreen } from '../screens/matches/MatchScreen';
import { ChatListScreen } from '../screens/chat/ChatListScreen';
import { ChatScreen } from '../screens/chat/ChatScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { MyMomentsScreen } from '../screens/profile/MyMomentsScreen';
import { EditProfileScreen } from '../screens/profile/EditProfileScreen';
import { PrivacySafetyScreen } from '../screens/profile/PrivacySafetyScreen';
import {
  ApiError,
  refreshSessionApi,
  registerAuthRefreshHandler,
  type Session,
} from '../services/api';
import { type ActiveCheckinState, SessionContext } from '../services/session';
import { colors, fonts } from '../theme/tokens';
import type { RootStackParamList } from './types';

export type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const navigationRef = createNavigationContainerRef<RootStackParamList>();

export default function AppNavigator() {
    const [session, setSessionState] = useState<Session | null>(null);
    const [activeCheckin, setActiveCheckin] = useState<ActiveCheckinState | null>(null);
    const refreshTokenRef = useRef<string | undefined>(undefined);

    const setSession = useCallback((next: Session | null) => {
        refreshTokenRef.current = next?.refreshToken;
        setSessionState(next);
        if (!next) {
            setActiveCheckin(null);
        }
    }, []);

    // One refresh at a time: requests that get 401 together share it. A second
    // refresh with the same token would look like a reused (stolen) token to the
    // backend, which then ends the session.
    const refreshInFlightRef = useRef<Promise<string | null> | null>(null);

    useEffect(() => {
        async function refresh(): Promise<string | null> {
            const currentRefresh = refreshTokenRef.current;
            if (!currentRefresh) return null;
            try {
                const next = await refreshSessionApi(currentRefresh);
                // Set now, not on the next render, so a 401 right after uses the new token.
                refreshTokenRef.current = next.refreshToken;
                setSessionState((prev) =>
                    prev
                        ? {
                              ...prev,
                              token: next.accessToken,
                              refreshToken: next.refreshToken,
                          }
                        : null,
                );
                return next.accessToken;
            } catch (error) {
                // The backend rejected the session (expired or revoked): back to login.
                // A network error keeps the session so the user can try again.
                if (error instanceof ApiError && error.status === 401) {
                    refreshTokenRef.current = undefined;
                    setSessionState(null);
                    setActiveCheckin(null);
                    if (navigationRef.isReady()) {
                        navigationRef.reset({ index: 0, routes: [{ name: 'Login' }] });
                    }
                }
                return null;
            }
        }

        registerAuthRefreshHandler(() => {
            refreshInFlightRef.current ??= refresh().finally(() => {
                refreshInFlightRef.current = null;
            });
            return refreshInFlightRef.current;
        });
        return () => registerAuthRefreshHandler(null);
    }, []);

    return (
        <SafeAreaProvider>
            <SessionContext.Provider value={{ session, setSession, activeCheckin, setActiveCheckin }}>
                <NavigationContainer ref={navigationRef}>
                <Stack.Navigator screenOptions={{
                    headerStyle: { backgroundColor: colors.surface },
                    headerTintColor: colors.text,
                    headerTitleStyle: { fontFamily: fonts.semibold },
                    contentStyle: { backgroundColor: colors.background },
                }}>
                    <Stack.Screen name="WelcomeStart" component={WelcomeStartScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="SignUp" component={SignUpScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="PhoneSignUp" component={PhoneSignUpScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="OtpVerification" component={OtpVerificationScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="PhoneLogin" component={PhoneLoginScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="ChooseNickname" component={ChooseNicknameScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="CheckInIntro" component={CheckInIntroScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="HowItWorks" component={HowItWorksScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="CheckInHome" component={CheckInHomeScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="LocationVerification" component={LocationVerification} options={{ headerShown: false }} />
                    <Stack.Screen name="CheckInConfirm" component={CheckInConfirmScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="CaptureMoment" component={CaptureMomentScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="CreateMoment" component={CreateMomentScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="CheckedIn" component={CheckedInScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="Discovery" component={DiscoveryScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="Match" component={MatchScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="ChatList" component={ChatListScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="Chat" component={ChatScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="Profile" component={ProfileScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="MyMoments" component={MyMomentsScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="EditProfile" component={EditProfileScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="PrivacySafety" component={PrivacySafetyScreen} options={{ headerShown: false }} />
                </Stack.Navigator>
                </NavigationContainer>
            </SessionContext.Provider>
        </SafeAreaProvider>
    );
}
