const baseUrl = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';

export type Session = { token: string; account: string };
export type Venue = { id: string; name: string };
export type CheckInLocation = { locationId: string; latitude: number; longitude: number };
export type Moment = {
    id: string;
    caption: string;
    locationName: string;
    createdAt: number;
    expiresAt: number;
    hidden: boolean;
};
export type Match = { id: string; createdAt: number };
export type Message = { id: string; mine: boolean; text: string; createdAt: number };

export async function api<T>(path: string, token?: string, body?: object): Promise<T> {
    const isForm = body instanceof FormData;
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body && !isForm) headers['Content-Type'] = 'application/json';
    const response = await fetch(baseUrl + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers,
        body: isForm ? body : JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Yêu cầu thất bại.');
    return result as T;
}
