import { api } from './api.js';

// Fingerprint / passkey (WebAuthn) helpers using the native
// navigator.credentials API — no external library or CDN needed.

export function isPasskeySupported() {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'PublicKeyCredential' in window &&
    !!navigator.credentials &&
    typeof navigator.credentials.create === 'function' &&
    typeof navigator.credentials.get === 'function'
  );
}

function base64urlToBuffer(value) {
  const base64 = String(value).replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function bufferToBase64url(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function friendlyError(err, action) {
  if (err?.name === 'NotAllowedError') {
    return new Error(
      action === 'login'
        ? 'Fingerprint login was cancelled or no fingerprint is set up on this phone yet. Enable fingerprint in Account first, or log in with your password.'
        : 'Fingerprint setup was cancelled. Please try again and touch the fingerprint sensor.'
    );
  }
  if (err?.name === 'InvalidStateError') {
    return new Error('Fingerprint login is already enabled on this phone for this account.');
  }
  if (err?.name === 'NotSupportedError' || err?.name === 'SecurityError') {
    return new Error('Fingerprint login is not supported on this phone or browser. Please use your password.');
  }
  return err instanceof Error ? err : new Error('Fingerprint failed. Please try again or use your password.');
}

// Enable fingerprint login for the currently signed-in user.
export async function registerPasskey() {
  if (!isPasskeySupported()) {
    throw new Error('Fingerprint login is not supported on this phone or browser.');
  }
  try {
    const options = await api.post('/auth/passkey/register/options', {});
    options.challenge = base64urlToBuffer(options.challenge);
    options.user.id = base64urlToBuffer(options.user.id);
    if (Array.isArray(options.excludeCredentials)) {
      options.excludeCredentials = options.excludeCredentials.map((cred) => ({
        ...cred,
        id: base64urlToBuffer(cred.id)
      }));
    }

    const credential = await navigator.credentials.create({ publicKey: options });
    if (!credential) throw new Error('Fingerprint setup was cancelled. Please try again.');

    const response = {
      id: credential.id,
      rawId: bufferToBase64url(credential.rawId),
      type: credential.type,
      authenticatorAttachment: credential.authenticatorAttachment || undefined,
      clientExtensionResults: credential.getClientExtensionResults?.() || {},
      response: {
        clientDataJSON: bufferToBase64url(credential.response.clientDataJSON),
        attestationObject: bufferToBase64url(credential.response.attestationObject),
        transports: credential.response.getTransports?.() || []
      }
    };
    return api.post('/auth/passkey/register/verify', { response });
  } catch (err) {
    throw friendlyError(err, 'register');
  }
}

// Log in with fingerprint. Email identifies which account's passkeys to offer.
export async function loginWithPasskey(email) {
  if (!isPasskeySupported()) {
    throw new Error('Fingerprint login is not supported on this phone or browser. Please use your password.');
  }
  if (!email) {
    throw new Error('Enter your email address first, then tap Login with Fingerprint.');
  }
  try {
    const options = await api.post('/auth/passkey/login/options', { email });
    options.challenge = base64urlToBuffer(options.challenge);
    if (Array.isArray(options.allowCredentials)) {
      options.allowCredentials = options.allowCredentials.map((cred) => ({
        ...cred,
        id: base64urlToBuffer(cred.id)
      }));
    }

    const credential = await navigator.credentials.get({ publicKey: options });
    if (!credential) throw new Error('Fingerprint login was cancelled. Please try again.');

    const response = {
      id: credential.id,
      rawId: bufferToBase64url(credential.rawId),
      type: credential.type,
      authenticatorAttachment: credential.authenticatorAttachment || undefined,
      clientExtensionResults: credential.getClientExtensionResults?.() || {},
      response: {
        clientDataJSON: bufferToBase64url(credential.response.clientDataJSON),
        authenticatorData: bufferToBase64url(credential.response.authenticatorData),
        signature: bufferToBase64url(credential.response.signature),
        userHandle: credential.response.userHandle
          ? bufferToBase64url(credential.response.userHandle)
          : undefined
      }
    };
    return api.post('/auth/passkey/login/verify', { response });
  } catch (err) {
    throw friendlyError(err, 'login');
  }
}
