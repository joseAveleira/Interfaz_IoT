/**
 * Configuración WebRTC: servidores ICE (STUN/TURN).
 *
 * STUN: descubre la IP pública del peer (Google, público y gratuito).
 * TURN: relay si STUN no basta (NAT simétrico / firewall restrictivo).
 *
 * Variables opcionales en .env:
 *   VITE_TURN_URL         → p. ej. turn:aveleira.spaincentral.cloudapp.azure.com:3478
 *   VITE_TURN_USERNAME    → p. ej. servidorIoT
 *   VITE_TURN_PASSWORD    → p. ej. servidorIoT@2026
 *   VITE_SIGNAL_URL       → p. ej. wss://aveleira.spaincentral.cloudapp.azure.com/webrtc
 */
const turnUrl = import.meta.env.VITE_TURN_URL || ''
const turnUsername = import.meta.env.VITE_TURN_USERNAME || ''
const turnPassword = import.meta.env.VITE_TURN_PASSWORD || ''

const iceServers = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
  { urls: 'stun:stun4.l.google.com:19302' }
]

if (turnUrl) {
  iceServers.push({
    urls: turnUrl,
    username: turnUsername,
    credential: turnPassword
  })
}

export const rtcConfig = {
  iceServers,
  iceCandidatePoolSize: 10
}

export const signalUrl =
  import.meta.env.VITE_SIGNAL_URL ||
  'wss://aveleira.spaincentral.cloudapp.azure.com/webrtc'
