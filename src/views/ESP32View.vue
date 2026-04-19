<script setup>
/**
 * Visor de streaming JPG desde un ESP32 (p. ej. ESP32-CAM).
 *
 * El ESP32 conecta como cliente WebSocket al servidor en:
 *   wss://host/esp32?room=camara01
 * y va enviando frames JPG en binario. El servidor hace broadcast a todos
 * los clientes de la misma sala, y este componente los pinta en un <img>
 * usando URL.createObjectURL.
 */
import { onBeforeUnmount, ref } from 'vue'
import SectionHeader from '@/components/ui/SectionHeader.vue'
import Button from 'primevue/button'
import Tag from 'primevue/tag'
import InputText from 'primevue/inputtext'
import { signalUrl } from '@/config/webrtc'

const wsStatus = ref('desconectado') // 'desconectado' | 'conectando' | 'conectado'
const connected = ref(false)
const frameCount = ref(0)
const fps = ref(0)
const logs = ref([])

const room = ref(
  new URLSearchParams(window.location.search).get('room') || 'default'
)

const imgRef = ref(null)

let ws = null
let currentUrl = null
let fpsTimer = null
let framesInWindow = 0

function log(msg) {
  const t = new Date().toLocaleTimeString()
  logs.value.unshift(`[${t}] ${msg}`)
  if (logs.value.length > 60) logs.value.pop()
}

function connect() {
  const url = `${signalUrl}?room=${encodeURIComponent(room.value)}`
  wsStatus.value = 'conectando'
  log(`Conectando a ${url}`)

  ws = new WebSocket(url)
  ws.binaryType = 'blob'

  ws.onopen = () => {
    wsStatus.value = 'conectado'
    connected.value = true
    log(`WS conectado (sala: ${room.value})`)
    startFpsTimer()
  }

  ws.onmessage = (event) => {
    if (!(event.data instanceof Blob)) return

    const newUrl = URL.createObjectURL(event.data)
    if (imgRef.value) imgRef.value.src = newUrl

    if (currentUrl) URL.revokeObjectURL(currentUrl)
    currentUrl = newUrl

    frameCount.value += 1
    framesInWindow += 1
  }

  ws.onerror = () => {
    log('WS error')
  }

  ws.onclose = () => {
    wsStatus.value = 'desconectado'
    connected.value = false
    log('WS cerrado')
    stopFpsTimer()
  }
}

function disconnect() {
  if (ws) {
    ws.close()
    ws = null
  }
  stopFpsTimer()
  if (currentUrl) {
    URL.revokeObjectURL(currentUrl)
    currentUrl = null
  }
  if (imgRef.value) imgRef.value.removeAttribute('src')
  frameCount.value = 0
  fps.value = 0
}

function startFpsTimer() {
  framesInWindow = 0
  fpsTimer = setInterval(() => {
    fps.value = framesInWindow
    framesInWindow = 0
  }, 1000)
}

function stopFpsTimer() {
  if (fpsTimer) {
    clearInterval(fpsTimer)
    fpsTimer = null
  }
}

function wsSeverity() {
  if (wsStatus.value === 'conectado') return 'success'
  if (wsStatus.value === 'conectando') return 'warn'
  return 'danger'
}

onBeforeUnmount(disconnect)
</script>

<template>
  <div>
    <SectionHeader
      title="Cámara ESP32"
      subtitle="Streaming JPG por WebSocket"
      icon="pi pi-camera"
    />

    <div class="state-row">
      <Tag :severity="wsSeverity()" :value="`WS: ${wsStatus}`" />
      <Tag v-if="connected" severity="info" :value="`Sala: ${room}`" />
      <Tag v-if="connected" severity="secondary" :value="`Frames: ${frameCount}`" />
      <Tag v-if="connected" severity="success" :value="`${fps} fps`" />
    </div>

    <div v-if="!connected" class="setup">
      <div class="room-field">
        <label for="room-input">Sala</label>
        <InputText
          id="room-input"
          v-model="room"
          placeholder="nombre-de-sala"
        />
        <small>
          El ESP32 debe conectarse al mismo nombre de sala. Puedes
          preseleccionarla con <code>?room=...</code> en la URL.
        </small>
      </div>

      <Button
        label="Conectar"
        icon="pi pi-sign-in"
        @click="connect"
      />
    </div>

    <div v-else class="video-wrapper">
      <div class="video-box">
        <img ref="imgRef" alt="Stream ESP32" />
        <div v-if="frameCount === 0" class="overlay">
          <i class="pi pi-info-circle"></i>
          <p>Esperando frames del ESP32 en la sala "{{ room }}"...</p>
        </div>
      </div>
      <div class="actions">
        <Button
          label="Desconectar"
          icon="pi pi-sign-out"
          severity="secondary"
          @click="disconnect"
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

.setup {
  max-width: 480px;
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

.video-wrapper {
  margin-bottom: 1.25rem;
}

.video-box {
  background: #0f172a;
  border-radius: 12px;
  padding: 0.75rem;
  position: relative;
}

.video-box img {
  width: 100%;
  max-height: 540px;
  aspect-ratio: 4 / 3;
  background: #000;
  border-radius: 8px;
  object-fit: contain;
  display: block;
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
</style>
