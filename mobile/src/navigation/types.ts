import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CheckInVenue } from '../screens/check-in/CheckInShared';

export type RootStackParamList = {
    WelcomeStart: undefined;
    SignUp: undefined;
    Login: undefined;
    PhoneSignUp: undefined;
    OtpVerification: {
        phone: string;
        e164Phone: string;
        nickname?: string;
        resendAvailableAt?: string;
    };
    PhoneLogin: undefined;
    CheckInIntro: undefined;
    HowItWorks: undefined;
    CheckInHome: undefined;
    LocationVerification: undefined;
    CheckInConfirm: CheckInVenue;
    CaptureMoment: CheckInVenue;
    CreateMoment: CheckInVenue & {
        photoUri: string;
        mimeType?: string;
        fileName?: string;
    };
    CheckedIn: CheckInVenue & { momentCount?: number };
    Discovery: {
        venueName?: string;
        remainingTime?: string;
        fromLikedNotification?: boolean;
        unavailable?: boolean;
    } | undefined;
    Notifications: undefined;
    Match: { partnerName?: string; matchId?: string; partnerAvatarUrl?: string | null } | undefined;
    ChatList: { removedId?: string; statusNotice?: string } | undefined;
    Chat: { matchId: string; partnerName?: string; initial?: string };
    Profile: undefined;
    MyMoments: { momentId?: string } | undefined;
    EditProfile: undefined;
    PrivacySafety: undefined;
};

export type ScreenProps<Route extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, Route>;
