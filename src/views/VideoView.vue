<script setup>
/**
 * Videollamada WebRTC 1:1 usando un servidor de señalización SIMPLE
 * (broadcast por sala). Compatible con websocketService.js del servidor,
 * que solo reenvía cada mensaje a los demás clientes de la misma sala.
 *
 * Protocolo minimalista:
 *  - Viewer, al conectar, envía {type:'viewer-hello'} (lo reenvía hasta
 *    recibir una oferta).
 *  - Broadcaster, al recibir 'viewer-hello', crea RTCPeerConnection,
 *    añade sus tracks y envía {type:'offer', offer}.
 *  - Viewer, al recibir 'offer', crea su PC, setRemote + createAnswer
 *    y envía {type:'answer', answer}.
 *  - Ambos intercambian {type:'ice', candidate} a medida que ICE los genera.
 *
 * Limitación: una pareja (1 emisor + 1 viewer) por sala. Para parejas
 * simultáneas, cambia ?room=... en la URL.
 */
import { onBeforeUnmount, ref } from 'vue'
import SectionHeader from '@/components/ui/SectionHeader.vue'
import Button from 'primevue/button'
import Tag from 'primevue/tag'
import InputText from 'primevue/inputtext'
import { rtcConfig, signalUrl } from '@/config/webrtc'

// ---- Estado general ----
const role = ref(null) // 'broadcaster' | 'viewer' | null
const wsStatus = ref('desconectado') // 'desconectado' | 'conectando' | 'conectado'
const logs = ref([])

// Sala: ?room=... en la URL o editable en pantalla
const room = ref(
  new URLSearchParams(window.location.search).get('room') || 'default'
)

// ---- Streaming ----
const localStream = ref(null)
const peer = ref(null)
const broadcasting = ref(false)
const hasRemoteTrack = ref(false)

// Refs DOM
const localVideo = ref(null)
const remoteVideo = ref(null)

let ws = null
let helloInterval = null

// ======================================================================
// LOG
// ======================================================================
function log(msg) {
  const t = new Date().toLocaleTimeString()
  logs.value.unshift(`[${t}] ${msg}`)
  if (logs.value.length > 60) logs.value.pop()
}

// ======================================================================
// WEBSOCKET DE SEÑALIZACIÓN
// ======================================================================
function connectSignaling() {
  return new Promise((resolve, reject) => {
    const url = `${signalUrl}?room=${encodeURIComponent(room.value)}`
    wsStatus.value = 'conectando'
    ws = new WebSocket(url)

    ws.onopen = () => {
      wsStatus.value = 'conectado'
      log(`WS conectado (sala: ${room.value})`)
      resolve()
    }

    ws.onmessage = (event) => {
      let msg
      try {
        msg = JSON.parse(event.data)
      } catch {
        return
      }
      handleSignalMessage(msg)
    }

    ws.onerror = () => {
      log('WS error')
      reject(new Error('WS error'))
    }

    ws.onclose = () => {
      wsStatus.value = 'desconectado'
      log('WS cerrado')
    }
  })
}

function sendSignal(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj))
  }
}

// ======================================================================
// MANEJO DE MENSAJES
// ======================================================================
async function handleSignalMessage(msg) {
  switch (msg.type) {
    case 'viewer-hello':
      if (role.value === 'broadcaster' && localStream.value) {
        // Cada viewer-hello arranca una negociación nueva: si había un
        // peer anterior (viewer que se desconectó) lo cerramos para que
        // el viewer que acaba de entrar reciba oferta sin necesidad de
        // que el emisor haga nada.
        if (peer.value) {
          log('Re-hello del viewer → cierro peer anterior y reofer')
          peer.value.close()
          peer.value = null
        } else {
          log('Viewer detectado → envío oferta')
        }
        await createBroadcasterPeer()
      }
      break

    case 'offer':
      if (role.value === 'viewer') {
        log('Oferta recibida')
        stopHelloInterval()
        await handleOffer(msg.offer)
      }
      break

    case 'answer':
      if (role.value === 'broadcaster' && peer.value) {
        try {
          await peer.value.setRemoteDescription(msg.answer)
          log('Answer aplicada')
        } catch (err) {
          log(`Error answer: ${err.message}`)
        }
      }
      break

    case 'ice':
      if (peer.value && msg.candidate) {
        try {
          await peer.value.addIceCandidate(msg.candidate)
        } catch (err) {
          log(`Error ICE: ${err.message}`)
        }
      }
      break
  }
}

// ======================================================================
// PEER CONNECTION
// ======================================================================
function createPeer() {
  const pc = new RTCPeerConnection(rtcConfig)

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      sendSignal({ type: 'ice', candidate: event.candidate })
    }
  }

  pc.onconnectionstatechange = () => {
    log(`Conexión: ${pc.connectionState}`)
    // Si el peer muere (viewer se fue, NAT cortó, error ICE, etc.)
    // limpiamos el estado para aceptar una reconexión.
    if (
      pc === peer.value &&
      (pc.connectionState === 'failed' ||
        pc.connectionState === 'disconnected' ||
        pc.connectionState === 'closed')
    ) {
      peer.value = null
      if (role.value === 'viewer') {
        hasRemoteTrack.value = false
        if (remoteVideo.value) remoteVideo.value.srcObject = null
        // Vuelve a anunciar presencia hasta que llegue nueva oferta
        if (!helloInterval) startHelloInterval()
      }
    }
  }

  pc.oniceconnectionstatechange = () => {
    log(`ICE: ${pc.iceConnectionState}`)
  }

  return pc
}

// ---- Broadcaster: al detectar viewer, crear oferta ----
async function createBroadcasterPeer() {
  const pc = createPeer()
  peer.value = pc
  localStream.value.getTracks().forEach((track) => {
    pc.addTrack(track, localStream.value)
  })

  try {
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    sendSignal({ type: 'offer', offer })
    log('Oferta enviada')
  } catch (err) {
    log(`Error creando oferta: ${err.message}`)
  }
}

// ---- Viewer: al recibir oferta, responder con answer ----
async function handleOffer(offer) {
  const pc = createPeer()
  peer.value = pc

  pc.ontrack = (event) => {
    log('Track remoto recibido')
    hasRemoteTrack.value = true
    if (remoteVideo.value && event.streams[0]) {
      remoteVideo.value.srcObject = event.streams[0]
    }
  }

  try {
    await pc.setRemoteDescription(offer)
    const answer = await pc.createAnswer()
    await pc.setLocalDescription(answer)
    sendSignal({ type: 'answer', answer })
    log('Answer enviada')
  } catch (err) {
    log(`Error procesando oferta: ${err.message}`)
  }
}

// ======================================================================
// HELLO PERIÓDICO (viewer)
// ======================================================================
function startHelloInterval() {
  sendSignal({ type: 'viewer-hello' })
  helloInterval = setInterval(() => {
    if (!peer.value) {
      sendSignal({ type: 'viewer-hello' })
    } else {
      stopHelloInterval()
    }
  }, 2000)
}

function stopHelloInterval() {
  if (helloInterval) {
    clearInterval(helloInterval)
    helloInterval = null
  }
}

// ======================================================================
// ACCIONES DE UI
// ======================================================================
async function startBroadcaster() {
  role.value = 'broadcaster'
  try {
    localStream.value = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true
    })
    if (localVideo.value) localVideo.value.srcObject = localStream.value
    log('Cámara iniciada')

    await connectSignaling()
    broadcasting.value = true
    log('Esperando viewer...')
  } catch (err) {
    log(`Error iniciando emisor: ${err.message}`)
    role.value = null
  }
}

async function startViewer() {
  role.value = 'viewer'
  try {
    await connectSignaling()
    startHelloInterval()
    log('Buscando emisión...')
  } catch (err) {
    log(`Error iniciando viewer: ${err.message}`)
    role.value = null
  }
}

function stop() {
  stopHelloInterval()

  if (peer.value) {
    peer.value.close()
    peer.value = null
  }

  if (localStream.value) {
    localStream.value.getTracks().forEach((t) => t.stop())
    localStream.value = null
  }

  if (localVideo.value) localVideo.value.srcObject = null
  if (remoteVideo.value) remoteVideo.value.srcObject = null

  if (ws) {
    ws.close()
    ws = null
  }

  role.value = null
  broadcasting.value = false
  hasRemoteTrack.value = false
}

function wsSeverity() {
  if (wsStatus.value === 'conectado') return 'success'
  if (wsStatus.value === 'conectando') return 'warn'
  return 'danger'
}

onBeforeUnmount(stop)
</script>

<template>
  <div>
    <SectionHeader
      title="Video (WebRTC)"
      subtitle="Videollamada 1:1 con STUN/TURN y sala"
      icon="pi pi-video"
    />

    <div class="state-row">
      <Tag :severity="wsSeverity()" :value="`Señalización: ${wsStatus}`" />
      <Tag v-if="role" severity="secondary" :value="`Rol: ${role}`" />
      <Tag v-if="role" severity="info" :value="`Sala: ${room}`" />
      <Tag
        v-if="role === 'broadcaster' && broadcasting"
        severity="success"
        value="Emitiendo"
      />
    </div>

    <!-- Selector de rol cuando aún no hay sesión -->
    <div v-if="!role" class="role-setup">
      <div class="room-field">
        <label for="room-input">Sala</label>
        <InputText
          id="room-input"
          v-model="room"
          placeholder="nombre-de-sala"
        />
        <small>
          Emisor y viewer deben usar la misma sala. Puedes preseleccionarla con
          <code>?room=...</code> en la URL.
        </small>
      </div>

      <div class="role-picker">
        <div class="role-card">
          <i class="pi pi-video role-icon"></i>
          <h3>Emitir</h3>
          <p>Publica tu cámara para que otro usuario la pueda ver.</p>
          <Button
            label="Empezar emisión"
            icon="pi pi-send"
            @click="startBroadcaster"
          />
        </div>
        <div class="role-card">
          <i class="pi pi-eye role-icon"></i>
          <h3>Ver emisión</h3>
          <p>Conecta como espectador para ver la emisión actual.</p>
          <Button
            label="Conectar como viewer"
            icon="pi pi-sign-in"
            severity="secondary"
            @click="startViewer"
          />
        </div>
      </div>
    </div>

    <!-- Emisor -->
    <div v-else-if="role === 'broadcaster'" class="video-wrapper">
      <div class="video-box">
        <h3>Tu cámara</h3>
        <video ref="localVideo" autoplay playsinline muted />
      </div>
      <div class="actions">
        <Button
          label="Parar emisión"
          icon="pi pi-stop-circle"
          severity="danger"
          @click="stop"
        />
      </div>
    </div>

    <!-- Receptor -->
    <div v-else class="video-wrapper">
      <div class="video-box">
        <h3>Emisión remota</h3>
        <video ref="remoteVideo" autoplay playsinline />
        <div v-if="!hasRemoteTrack" class="overlay">
          <i class="pi pi-info-circle"></i>
          <p>Esperando que alguien emita en la sala "{{ room }}"...</p>
        </div>
      </div>
      <div class="actions">
        <Button
          label="Desconectar"
          icon="pi pi-sign-out"
          severity="secondary"
          @click="stop"
        />
      </div>
    </div>

    <div class="log-box">
      <h4>Log</h4>
      <ul>
        <li v-for="(line, i) in logs" :key="i">{{ line }}</li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.state-row {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-bottom: 1rem;
}

.role-setup {
  margin-bottom: 1.25rem;
}

.room-field {
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 1rem 1.25rem;
  margin-bottom: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.room-field label {
  font-weight: 600;
  color: #0f172a;
  font-size: 0.9rem;
}

.room-field small {
  color: #64748b;
  font-size: 0.78rem;
}

.room-field code {
  background: #f1f5f9;
  padding: 0.05rem 0.3rem;
  border-radius: 4px;
  font-size: 0.78rem;
}

.role-picker {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
}

.role-card {
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 1.5rem;
  text-align: center;
}

.role-card h3 {
  margin: 0.5rem 0 0.4rem;
  color: #0f172a;
}

.role-card p {
  color: #64748b;
  margin: 0 0 1rem;
  font-size: 0.9rem;
}

.role-icon {
  font-size: 2.25rem;
  color: #2563eb;
}

.video-wrapper {
  margin-bottom: 1.25rem;
}

.video-box {
  background: #0f172a;
  border-radius: 12px;
  padding: 0.75rem;
  color: #e2e8f0;
  position: relative;
}

.video-box h3 {
  margin: 0 0 0.5rem;
  font-size: 0.95rem;
  font-weight: 600;
}

.video-box video {
  width: 100%;
  max-height: 480px;
  aspect-ratio: 16 / 9;
  background: #000;
  border-radius: 8px;
  object-fit: cover;
}

.overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.8);
  border-radius: 12px;
  color: #cbd5e1;
  text-align: center;
  padding: 1rem;
}

.overlay i {
  font-size: 2rem;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 1rem;
}

.log-box {
  background: #0f172a;
  color: #94a3b8;
  border-radius: 10px;
  padding: 0.75rem 1rem;
  max-height: 240px;
  overflow: auto;
}

.log-box h4 {
  margin: 0 0 0.5rem;
  color: #e2e8f0;
  font-size: 0.9rem;
}

.log-box ul {
  list-style: none;
  padding: 0;
  margin: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.78rem;
  line-height: 1.5;
}

@media (max-width: 860px) {
  .role-picker {
    grid-template-columns: 1fr;
  }
}
</style>
