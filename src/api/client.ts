import { getToken } from "../storage/secureStore";

export const BASE_URL = "https://react.orderup.com.ng";

export const apiRequest = async (endpoint: string, options: any = {}) => {
  const token = await getToken();

  const headers: any = {
    ...(options.isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const { isFormData, ...restOptions } = options;

  const fullUrl = BASE_URL + endpoint;
  
  // ── TEMP DEBUG LOG ──
  console.log('=== API REQUEST ===');
  console.log('URL:', fullUrl);
  console.log('Method:', restOptions.method || 'GET');
  console.log('Headers:', headers);
  console.log('Body:', restOptions.body);

  try {
    const res = await fetch(fullUrl, {
      ...restOptions,
      headers,
    });

    console.log('=== API RESPONSE ===');
    console.log('Status:', res.status);
    console.log('OK:', res.ok);

    const json = await res.json();
    console.log('Body:', JSON.stringify(json));

    if (!res.ok) {
      throw new Error(json?.message || 'Something went wrong. Please try again.');
    }

    return json;

  } catch (error: any) {
    // ── TEMP DEBUG LOG ──
    console.log('=== API ERROR ===');
    console.log('Message:', error.message);
    console.log('Full error:', error);
    throw error;
  }
};