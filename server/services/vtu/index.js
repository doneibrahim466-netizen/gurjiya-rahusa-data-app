import { config } from '../../config.js';
import { vtpassProvider } from './vtpass.js';
import { clubkonnectProvider } from './clubkonnect.js';
import { vtuagentProvider } from './vtuagent.js';

export function getVtuProvider() {
  if (config.vtu.provider === 'vtpass' && vtpassProvider.isConfigured()) {
    return vtpassProvider;
  }
  if (config.vtu.provider === 'clubkonnect' && clubkonnectProvider.isConfigured()) {
    return clubkonnectProvider;
  }
  if (config.vtu.provider === 'vtuagent' && vtuagentProvider.isConfigured()) {
    return vtuagentProvider;
  }
  return null;
}

export function vtuNotConfiguredError() {
  const err = new Error(
    'Live Nigerian VTU provider is not configured on this server yet. Please ask the administrator to configure VTpass, Clubkonnect or VTUAgent API keys in the server environment before fulfilling live purchases. No money was deducted from your wallet.'
  );
  err.statusCode = 503;
  err.code = 'VTU_NOT_CONFIGURED';
  return err;
}
