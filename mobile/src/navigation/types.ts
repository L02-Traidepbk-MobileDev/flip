import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CheckInLocation } from '../services/api';

export type RootStackParamList = {
    WelcomeStart: undefined;
    SignUp: undefined;
    Login: undefined;
    PhoneSignUp: undefined;
    PhoneLogin: undefined;
    CheckInIntro: undefined;
    HowItWorks: undefined;
    Discovery: undefined;
    LocationVerification: undefined;
    CreateMoment: CheckInLocation;
    Match: undefined;
    Chat: { matchId: string };
    Profile: undefined;
};

export type ScreenProps<Route extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, Route>;
